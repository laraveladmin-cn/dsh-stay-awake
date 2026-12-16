/**
 * Host-side completion sound.
 *
 * Plays on the machine that runs the DSH host, so the alert still arrives when
 * the window is minimised or behind other apps (a browser-side player would be
 * subject to autoplay policies and background throttling).
 *
 * Every failure path is silent: a missing player, a missing audio file or a
 * muted system must never affect the plugin's actual job.
 */

import { spawn as nodeSpawn, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

import { hostTimezone, isHolidayKnown, resolveSchedulePhase } from './sound-schedule.js'
import { COUNTRY_CODES } from './countries.js'
import { fadePlayerLaunch, fadePlayerScript, makeStopFile } from './cue-player-darwin.js'

const CACHE_DIR = join(tmpdir(), 'dsh-stay-awake-cues')

const MAC_SUCCESS = '/System/Library/Sounds/Glass.aiff'
const MAC_ERROR = '/System/Library/Sounds/Basso.aiff'
// A third voice for "the agent needs an answer": recognisably not "done" and
// not "failed", so a question never gets mistaken for the end of the work.
const MAC_QUESTION = '/System/Library/Sounds/Ping.aiff'
const LINUX_SUCCESS = '/usr/share/sounds/freedesktop/stereo/complete.oga'
const LINUX_ERROR = '/usr/share/sounds/freedesktop/stereo/dialog-error.oga'
const LINUX_QUESTION = '/usr/share/sounds/freedesktop/stereo/message.oga'

/**
 * @param {object} options
 * @param {string} options.platform
 * @param {'success'|'error'|'question'} [options.kind]
 * @param {object} [options.config]
 * @param {boolean} [options.builtin] force the platform cue (work hours)
 * @returns {{ command: string, args: string[] } | null}
 */
export function buildSoundCommand({ platform, kind = 'success', config = {}, builtin = false }) {
  const isError = kind === 'error'
  const isQuestion = kind === 'question'
  const volume = Number(config.soundVolume)
  // The original cue sources stay: the user wanted the same timbres, only
  // louder, and macOS gains loudness by peak-normalising a cached copy of the
  // very same system sound (see amplifyDarwinCue).
  const configured = isError ? config.errorSound : isQuestion ? config.questionSound : config.successSound
  const hasCustom = builtin !== true && typeof configured === 'string' && configured !== ''

  if (platform === 'darwin') {
    const file = hasCustom
      ? configured
      : isError
        ? MAC_ERROR
        : isQuestion
          ? MAC_QUESTION
          : MAC_SUCCESS
    const args = [file]
    if (Number.isFinite(volume) && volume > 0 && volume !== 1) args.push('-v', String(volume))
    return { command: '/usr/bin/afplay', args }
  }

  if (platform === 'win32') {
    const file = hasCustom
      ? configured
      : isError ? 'Hand' : isQuestion ? 'Question' : 'Asterisk'
    if (hasCustom) {
      const quoted = file.replaceAll("'", "''")
      return {
        command: 'powershell.exe',
        args: ['-NoProfile', '-NonInteractive', '-Command', `(New-Object System.Media.SoundPlayer '${quoted}').PlaySync()`],
      }
    }
    return {
      command: 'powershell.exe',
      args: ['-NoProfile', '-NonInteractive', '-Command', `[System.Media.SystemSounds]::${file}.Play()`],
    }
  }

  if (platform === 'linux') {
    const file = hasCustom
      ? configured
      : isError
        ? LINUX_ERROR
        : isQuestion
          ? LINUX_QUESTION
          : LINUX_SUCCESS
    const args = [file]
    // paplay's scale is 0..65536; 65536 is the maximum the mixer allows.
    if (Number.isFinite(volume) && volume > 0) args.push('--volume', String(Math.min(65536, Math.round(volume * 65536))))
    return { command: 'paplay', args }
  }

  return null
}

/**
 * @param {object} options
 * @param {string} options.platform
 * @param {object} options.config normalized config (`soundVolume`, custom files)
 * @param {{ warn: (message: string) => void }} options.log
 */
export function createSound({ platform, config, log, spawn = nodeSpawn, now = Date.now, throttleMs = 1_000 }) {
  // `null` (not 0) so the very first trigger is never mistaken for a repeat.
  let lastPlayedAt = null

  /**
   * @param {'success'|'error'} kind
   * @param {{ force?: boolean }} [options] `force` skips the throttle — for the
   *   manual test button, where the click is the user asking for a sound.
   */
  function play(kind = 'success', options = {}) {
    const timestamp = now()
    if (options.force !== true && lastPlayedAt !== null && timestamp - lastPlayedAt < throttleMs) return false

    const launch = buildSoundCommand({ platform, kind, config })
    if (launch === null) return false

    // macOS: keep the familiar system cue but play a peak-normalised copy of
    // it, so the timbre is unchanged while the level reaches full scale. A
    // custom sound file is played untouched.
    if (platform === 'darwin' && [MAC_SUCCESS, MAC_ERROR, MAC_QUESTION].includes(launch.args[0])) {
      const normalized = amplifyDarwinCue(launch.args[0], Number(config.soundVolume))
      if (normalized !== null) launch.args = [normalized]
    }

    try {
      const child = spawn(launch.command, launch.args, {
        stdio: 'ignore',
        windowsHide: true,
        detached: true,
      })
      child.on?.('error', (error) => log.warn(`stay-awake: sound failed: ${describe(error)}`))
      child.unref?.()
      lastPlayedAt = timestamp
      return true
    } catch (error) {
      log.warn(`stay-awake: sound failed: ${describe(error)}`)
      return false
    }
  }

  return { play }
}

function describe(error) {
  if (error instanceof Error) return error.message
  return String(error)
}


/**
 * Locate the `data` chunk inside a RIFF/WAVE buffer. `afconvert` inserts a
 * `FLLR` filler chunk before the samples, so samples do NOT start at byte 44
 * and scaling from a fixed offset corrupts the file.
 *
 * @param {Buffer} wav
 * @returns {{ offset: number, length: number } | null}
 */
export function findWavData(wav) {
  if (!Buffer.isBuffer(wav) || wav.length < 44) return null
  if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') return null
  let offset = 12
  while (offset + 8 <= wav.length) {
    const id = wav.toString('ascii', offset, offset + 4)
    const size = wav.readUInt32LE(offset + 4)
    const body = offset + 8
    if (id === 'data') return { offset: body, length: Math.min(size, wav.length - body) }
    offset = body + size + (size % 2)
  }
  return null
}

/**
 * Scale 16-bit PCM samples by `gain`, clipping at full scale. Only the `data`
 * chunk is touched, so filler/metadata chunks stay byte-identical and players
 * keep accepting the file. Pure so the behaviour is testable.
 *
 * @param {Buffer} wav
 * @param {number} gain linear multiplier (>1 makes the cue louder)
 * @returns {Buffer}
 */
export function amplifyWav(wav, gain) {
  const data = findWavData(wav)
  if (data === null) return wav
  const out = Buffer.from(wav)
  const level = Number(gain)
  if (!Number.isFinite(level) || level === 1) return out
  const end = data.offset + data.length
  for (let i = data.offset; i + 1 < end; i += 2) {
    const sample = Math.round(out.readInt16LE(i) * level)
    out.writeInt16LE(Math.max(-32768, Math.min(32767, sample)), i)
  }
  return out
}

/** Peak of the PCM payload, 0 when the buffer has no readable data chunk. */
function wavPeak(wav) {
  const data = findWavData(wav)
  if (data === null) return 0
  let peak = 0
  const end = data.offset + data.length
  for (let i = data.offset; i + 1 < end; i += 2) peak = Math.max(peak, Math.abs(wav.readInt16LE(i)))
  return peak
}

const CACHE_SCHEMA = 'v2' // bump when the processing below changes shape

/**
 * macOS only: copy a system cue into WAV once and peak-normalise it, so the
 * familiar Glass/Basso/Ping timbre plays near full scale instead of its
 * roughly -14.5 dBFS level. The result is cached by source mtime and volume.
 *
 * A corrupted or unconvertible result returns null, and the caller falls back
 * to playing the untouched system file (quiet but never silent).
 *
 * @param {string} source absolute path of the system sound
 * @param {number} volume normalized `soundVolume` (1 = as loud as possible)
 * @param {{ exec?: Function, dir?: string }} [options] injection points for tests
 * @returns {string | null} cache path, or null when the conversion fails
 */
export function amplifyDarwinCue(source, volume, { exec = execFileSync, dir = CACHE_DIR } = {}) {
  try {
    if (!existsSync(source)) return null
    const target = Number.isFinite(volume) && volume > 0 ? Math.min(1, volume) * 0.95 : 0.95
    const stamp = Math.round(statSync(source).mtimeMs)
    mkdirSync(dir, { recursive: true })
    const base = basename(source).replace(/\.[^.]+$/, '')
    const name = `${base}-${stamp}-${Math.round(target * 100)}-${CACHE_SCHEMA}.wav`
    const cached = join(dir, name)
    if (existsSync(cached)) {
      const hit = readFileSync(cached)
      return wavPeak(hit) > 0 ? cached : null
    }
    const tmp = join(dir, `${name}.${process.pid}.tmp.wav`)
    try {
      exec('/usr/bin/afconvert', ['-f', 'WAVE', '-d', 'LEI16@22050', '-c', '1', source, tmp], { timeout: 5_000, stdio: 'ignore' })
      const wav = readFileSync(tmp)
      const peak = wavPeak(wav)
      if (peak <= 0) return null
      const scaled = amplifyWav(wav, (target * 32767) / peak)
      if (wavPeak(scaled) <= 0) return null
      writeFileSync(cached, scaled)
      return cached
    } finally {
      try { rmSync(tmp, { force: true }) } catch { /* ignore */ }
    }
  } catch {
    return null
  }
}


/** Playback limit in ms: `soundMaxSeconds` (0 = play to the end). */
export function playLimitMs(config) {
  const seconds = Number(config?.soundMaxSeconds)
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(3600, seconds) * 1_000 : 0
}
/** Largest custom cue accepted from the popover. */
export const MAX_SOUND_BYTES = 5 * 1024 * 1024
export const ALLOWED_SOUND_EXT = Object.freeze(['.wav', '.mp3', '.m4a', '.ogg', '.aiff', '.aif', '.flac'])

const DEFAULT_FILES = Object.freeze({
  success: { darwin: MAC_SUCCESS, win32: null, linux: LINUX_SUCCESS },
  error: { darwin: MAC_ERROR, win32: null, linux: LINUX_ERROR },
  question: { darwin: MAC_QUESTION, win32: null, linux: LINUX_QUESTION },
})
const WINDOWS_SYSTEM = Object.freeze({ success: 'Asterisk', error: 'Hand', question: 'Question' })

/** The file/system sound a kind plays when no custom cue is set. */
export function defaultCueFor(platform, kind) {
  if (platform === 'win32') return { system: WINDOWS_SYSTEM[kind] }
  return { file: (DEFAULT_FILES[kind] ?? DEFAULT_FILES.success)[platform] ?? null }
}

/** Human-readable name of the cue, shown in the popover. */
export function cueName(file) {
  if (typeof file !== 'string' || file === '') return ''
  return basename(file).replace(/\.[^.]+$/, '')
}

const CUE_MIME = Object.freeze({
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.aiff': 'audio/aiff',
  '.aif': 'audio/aiff',
  '.flac': 'audio/flac',
})

/**
 * Browser-playable cue file for the panel's preview player, or null when the
 * platform uses a system sound that has no file (Windows).
 * @returns {{ path: string, mime: string } | null}
 */
export function cueFileFor({ platform, kind = 'success', config = {}, builtin = false }) {
  const cue = cueFor(platform, kind, config, builtin)
  if (typeof cue.file !== 'string' || cue.file === '') return null
  let file = cue.file
  if (platform === 'darwin' && [MAC_SUCCESS, MAC_ERROR, MAC_QUESTION].includes(file)) {
    const normalized = amplifyDarwinCue(file, Number(config.soundVolume))
    if (normalized !== null) file = normalized
  }
  const ext = file.slice(file.lastIndexOf('.')).toLowerCase()
  return { path: file, mime: CUE_MIME[ext] ?? 'application/octet-stream' }
}

function cueFor(platform, kind, config, builtin = false) {
  const configured = kind === 'error' ? config.errorSound : kind === 'question' ? config.questionSound : config.successSound
  if (builtin !== true && typeof configured === 'string' && configured !== '') return { file: configured, custom: true }
  return { ...defaultCueFor(platform, kind), custom: false }
}

const isCurrentAudio = (entry, kind) => entry.startsWith(`${kind}.`) && !entry.startsWith(`${kind}.last.`) && entry !== `${kind}.name`
const isLastAudio = (entry, kind) => entry.startsWith(`${kind}.last.`) && !entry.endsWith('.name')

function sanitizeName(name) {
  const base = String(name ?? '').split(/[\\/]/).pop() ?? ''
  const trimmed = base.trim().slice(0, 120)
  return trimmed === '' ? null : trimmed
}

function writeName(dir, prefix, kind, name) {
  const safe = sanitizeName(name)
  try {
    if (safe === null) rmSync(join(dir, `${kind}.${prefix}name`), { force: true })
    else writeFileSync(join(dir, `${kind}.${prefix}name`), safe, 'utf8')
  } catch {
    // the display name is cosmetic
  }
}

function readName(dir, prefix, kind) {
  try {
    const text = readFileSync(join(dir, `${kind}.${prefix}name`), 'utf8').trim()
    return text === '' ? null : text
  } catch {
    return null
  }
}

/** The most recent custom file kept aside for one-click undo (`<kind>.last.<ext>`). */
export function previousCue(dir, kind) {
  if (typeof dir !== 'string' || dir === '') return null
  try {
    const name = readdirSync(dir).find((entry) => isLastAudio(entry, kind))
    if (name === undefined) return null
    return { path: join(dir, name), name: readName(dir, 'last.', kind) ?? cueName(name) }
  } catch {
    return null
  }
}

/** Move the current custom file aside so "restore last" can bring it back. */
function keepPrevious(dir, kind, current) {
  try {
    const last = readdirSync(dir).find((entry) => isLastAudio(entry, kind))
    if (last !== undefined) rmSync(join(dir, last), { force: true })
    if (typeof current === 'string' && existsSync(current)) {
      const ext = current.match(/\.[a-z0-9]+$/i)?.[0] ?? '.wav'
      writeFileSync(join(dir, `${kind}.last${ext}`), readFileSync(current))
      const display = readName(dir, '', kind)
      writeName(dir, 'last.', kind, display)
    }
  } catch {
    // A missing history copy only costs the undo button.
  }
}

/** Snapshot the popover needs: current source per kind plus what is playing. */
export function soundStatus({ platform, config, active, dir = null, schedule = null }) {
  const phase = schedule !== null && schedule !== undefined ? schedule.phase : 'off'
  const sources = {}
  for (const kind of ['success', 'error', 'question']) {
    const builtinCue = cueFor(platform, kind, config, true)
    const customCue = cueFor(platform, kind, config, false)
    const previous = previousCue(dir, kind)
    const stored = customCue.custom ? readName(dir, '', kind) : null
    const builtinName = cueName(builtinCue.file ?? builtinCue.system)
    const customName = customCue.custom ? (stored ?? cueName(customCue.file)) : builtinName
    sources[kind] = {
      custom: customCue.custom,
      name: customName,
      builtin: builtinName,
      // Which cue the host would play right now; the panel labels both and
      // marks the current one instead of hiding the other period's file.
      effective: phase === 'work' ? 'builtin' : (customCue.custom ? 'custom' : 'builtin'),
      previous: previous?.name ?? null,
    }
  }
  return {
    playing: active === null ? null : { kind: active.kind, name: active.name, custom: active.custom, startedAt: active.startedAt, paused: active.paused === true },
    maxPlayMs: playLimitMs(config),
    customAllowed: true,
    sources,
    schedule,
    countries: COUNTRY_CODES,
  }
}

/**
 * Store an uploaded cue under the plugin-data `sounds/` directory.
 *
 * @param {{ platform: string, kind: string, name: string, data: Buffer, dir: string, exec?: Function }} options
 * @returns {{ ok: true, path: string } | { ok: false, code: string }}
 */
export function saveCustomSound({ platform, kind, name, data, dir, exec = execFileSync }) {
  if (!['success', 'error', 'question'].includes(kind)) return { ok: false, code: 'kind' }
  if (!Buffer.isBuffer(data) || data.length === 0) return { ok: false, code: 'empty' }
  if (data.length > MAX_SOUND_BYTES) return { ok: false, code: 'size' }
  const ext = (String(name ?? '').match(/\.[a-z0-9]+$/i)?.[0] ?? '').toLowerCase()
  if (!ALLOWED_SOUND_EXT.includes(ext)) return { ok: false, code: 'ext' }
  try {
    mkdirSync(dir, { recursive: true })
    const current = readdirSync(dir).find((entry) => isCurrentAudio(entry, kind))
    keepPrevious(dir, kind, current === undefined ? null : join(dir, current))
    for (const entry of readdirSync(dir)) {
      if (entry.startsWith(`${kind}.`) && !entry.startsWith(`${kind}.last.`)) rmSync(join(dir, entry), { force: true })
    }
    let target = join(dir, `${kind}${ext}`)
    writeFileSync(target, data)
    writeName(dir, '', kind, name)
    // macOS afplay reads wav/aiff/mp3/m4a but not ogg/flac: convert those once.
    if (platform === 'darwin' && ['.ogg', '.flac'].includes(ext)) {
      const converted = join(dir, `${kind}.wav`)
      exec('/usr/bin/afconvert', ['-f', 'WAVE', '-d', 'LEI16@44100', target, converted], { timeout: 10_000, stdio: 'ignore' })
      rmSync(target, { force: true })
      target = converted
    }
    return { ok: true, path: target }
  } catch {
    return { ok: false, code: 'write' }
  }
}

/** Remove the stored copy of a custom cue (files the user picked elsewhere are left alone). */
export function clearCustomSound({ kind, dir, path }) {
  if (!['success', 'error', 'question'].includes(kind)) return false
  try {
    const current = readdirSync(dir).find((entry) => isCurrentAudio(entry, kind))
    if (current !== undefined) keepPrevious(dir, kind, join(dir, current))
    if (typeof path !== 'string' || path.startsWith(dir)) {
      for (const entry of readdirSync(dir)) {
        if (entry.startsWith(`${kind}.`) && !entry.startsWith(`${kind}.last.`)) rmSync(join(dir, entry), { force: true })
      }
    }
    return true
  } catch {
    return false
  }
}

/**
 * Bring the previous custom cue back after "reset to default".
 *
 * @param {{ kind: string, dir: string }} options
 * @returns {{ ok: true, path: string } | { ok: false, code: string }}
 */
export function restoreCustomSound({ kind, dir }) {
  if (!['success', 'error', 'question'].includes(kind)) return { ok: false, code: 'kind' }
  try {
    const last = readdirSync(dir).find((entry) => isLastAudio(entry, kind))
    if (last === undefined) return { ok: false, code: 'nolast' }
    const ext = last.match(/\.[a-z0-9]+$/i)?.[0] ?? '.wav'
    const target = join(dir, `${kind}${ext}`)
    for (const entry of readdirSync(dir)) {
      if (entry.startsWith(`${kind}.`) && !entry.startsWith(`${kind}.last.`)) rmSync(join(dir, entry), { force: true })
    }
    writeFileSync(target, readFileSync(join(dir, last)))
    rmSync(join(dir, last), { force: true })
    const display = readName(dir, 'last.', kind)
    writeName(dir, '', kind, display)
    rmSync(join(dir, `${kind}.last.name`), { force: true })
    return { ok: true, path: target }
  } catch {
    return { ok: false, code: 'restore' }
  }
}

/**
 * Report what the plugin is allowed to play and stop it on demand.
 *
 * @param {{ platform: string, config: object, log: object, spawn?: Function, now?: () => number }} options
 */
export function createSoundAdmin({ platform, config, log, spawn = nodeSpawn, now = Date.now, throttleMs = 1_000, dir = null, calendar = null, holidays = null, timezone = hostTimezone }) {
  let active = null // { kind, name, custom, startedAt, child, timer }
  let lastPlayedAt = null

  /** The schedule as the panel sees it: preference fields plus the live phase. */
  function scheduleStatus() {
    const schedule = config.soundSchedule
    if (schedule === null || schedule === undefined || typeof schedule !== 'object') return null
    const hostZone = typeof timezone === 'function' ? timezone() : timezone
    const liveCalendar = typeof calendar === 'function' ? calendar() : calendar
    const liveHolidays = typeof holidays === 'function' ? holidays() : holidays
    const country = schedule.country ?? 'CN'
    // Fetch the selected country's holidays in the background when the legal
    // rule needs them; `ensure` is throttled and deduplicated by the service.
    if (schedule.enabled === true && (schedule.rule === 'legal' || schedule.rule === 'china') && country !== 'CN') {
      liveHolidays?.ensure?.(country)
    }
    const resolved = resolveSchedulePhase(schedule, now(), {
      calendar: liveCalendar,
      holidays: liveHolidays,
      timezone: hostZone,
    })
    return {
      enabled: schedule.enabled === true,
      start: schedule.start,
      end: schedule.end,
      rule: schedule.rule === 'china' ? 'legal' : schedule.rule,
      country,
      days: Array.isArray(schedule.days) ? [...schedule.days] : [],
      timezone: schedule.timezone ?? null,
      effectiveTimezone: resolved.timezone,
      hostTimezone: hostZone ?? resolved.timezone,
      phase: resolved.phase,
      holidayKnown: isHolidayKnown(schedule, resolved.date, { calendar: liveCalendar, holidays: liveHolidays }),
    }
  }

  function clearTimer() {
    if (active?.timer !== null && active?.timer !== undefined) {
      try { globalThis.clearTimeout(active.timer) } catch { /* ignore */ }
    }
  }

  function stop(quiet = false) {
    if (active === null) return false
    const current = active
    current.stopped = true
    active = null
    clearTimer()
    try {
      if (current.stopFile !== null && current.stopFile !== undefined) {
        // The fade player watches this file: it ramps the volume to zero and
        // exits on its own, so no kill can cut the waveform mid-sample.
        writeFileSync(current.stopFile, '')
        const fallback = globalThis.setTimeout(() => {
          try { current.child.kill?.('SIGTERM') } catch { /* ignore */ }
        }, 2_000)
        if (typeof fallback?.unref === 'function') fallback.unref()
      } else {
        if (current.paused === true) current.child.kill?.('SIGCONT')
        current.child.kill?.('SIGTERM')
      }
    } catch (error) {
      if (!quiet) log.warn(`stay-awake: could not stop the sound: ${describe(error)}`)
    }
    return true
  }

  function play(kind = 'success', options = {}) {
    const timestamp = now()
    if (options.force !== true && lastPlayedAt !== null && timestamp - lastPlayedAt < throttleMs) return false
    stop(true)
    const builtin = options.builtin === undefined ? scheduleStatus()?.phase === 'work' : options.builtin === true
    const launch = buildSoundCommand({ platform, kind, config, builtin })
    if (launch === null) return false
    let volume = 1
    if (launch.args[1] === '-v') {
      const parsed = Number(launch.args[2])
      if (Number.isFinite(parsed) && parsed > 0) volume = parsed
    }
    // macOS: normalise the system cue only; custom files play untouched.
    if (platform === 'darwin' && [MAC_SUCCESS, MAC_ERROR, MAC_QUESTION].includes(launch.args[0])) {
      const normalized = amplifyDarwinCue(launch.args[0], Number(config.soundVolume))
      if (normalized !== null) {
        launch.args = [normalized]
        volume = 1 // the gain is baked into the normalised copy
      }
    }
    const cue = cueFor(platform, kind, config, builtin)
    const limit = playLimitMs(config)
    const script = platform === 'darwin' ? fadePlayerScript() : null
    try {
      const start = (useFade) => {
        let command = launch.command
        let args = launch.args
        let stopFile = null
        if (useFade) {
          stopFile = makeStopFile()
          const fade = fadePlayerLaunch({ file: launch.args[0], volume, maxMs: limit, stopFile, script })
          command = fade.command
          args = fade.args
        }
        const child = spawn(command, args, { stdio: 'ignore', windowsHide: true, detached: true })
        const entry = {
          kind, name: cueName(cue.file ?? cue.system), custom: cue.custom, startedAt: now(), child,
          timer: null, limitMs: limit, paused: false, pausedAt: 0, remainingMs: 0, stopFile, stopped: false,
        }
        child.on?.('error', (error) => log.warn(`stay-awake: sound failed: ${describe(error)}`))
        child.on?.('exit', (code) => {
          if (active !== entry) return
          clearTimer()
          active = null
          // The fade player could not start (no audio session, unsupported
          // file, ...): fall back to afplay so the cue is not lost.
          if (useFade && entry.stopped !== true && code !== 0) start(false)
        })
        child.unref?.()
        if (limit > 0) {
          const timer = globalThis.setTimeout(() => { if (active === entry) stop(true) }, limit)
          if (typeof timer?.unref === 'function') timer.unref()
          entry.timer = timer
        }
        active = entry
        lastPlayedAt = timestamp
      }
      start(script !== null)
      return true
    } catch (error) {
      log.warn(`stay-awake: sound failed: ${describe(error)}`)
      return false
    }
  }

  /**
   * Pause the running player without losing its position (POSIX SIGSTOP).
   * Windows has no equivalent for the SoundPlayer path, so it reports false.
   */
  function pause() {
    if (active === null || active.paused === true) return false
    if (platform === 'win32') return false
    // The fade player cannot be frozen: its volume ramp lives in the same
    // process, and SIGSTOP would repeat the CoreAudio buffer.
    if (active.stopFile !== null && active.stopFile !== undefined) return false
    try {
      active.child.kill?.('SIGSTOP')
    } catch (error) {
      log.warn(`stay-awake: could not pause the sound: ${describe(error)}`)
      return false
    }
    active.paused = true
    active.pausedAt = now()
    if (active.timer !== null && active.timer !== undefined) {
      try { globalThis.clearTimeout(active.timer) } catch { /* ignore */ }
      active.timer = null
    }
    active.remainingMs = active.limitMs > 0 ? Math.max(0, active.limitMs - (active.pausedAt - active.startedAt)) : 0
    return true
  }

  function resume() {
    if (active === null || active.paused !== true) return false
    if (platform === 'win32') return false
    try {
      active.child.kill?.('SIGCONT')
    } catch (error) {
      log.warn(`stay-awake: could not resume the sound: ${describe(error)}`)
      return false
    }
    active.paused = false
    active.startedAt = now()
    active.pausedAt = 0
    if (active.limitMs > 0 && active.remainingMs > 0) {
      const remaining = active.remainingMs
      const current = active
      active.timer = globalThis.setTimeout(() => { if (active === current) stop(true) }, remaining)
      if (typeof active.timer?.unref === 'function') active.timer.unref()
    }
    active.remainingMs = 0
    return true
  }

  /**
   * The panel's test button: same cue toggles pause/resume, another cue starts.
   * @returns {'played'|'paused'|'resumed'|'unavailable'}
   */
  function toggle(kind = 'success') {
    if (active !== null && active.kind === kind) {
      if (active.paused === true) return resume() ? 'resumed' : 'unavailable'
      return pause() ? 'paused' : 'unavailable'
    }
    return play(kind, { force: true }) ? 'played' : 'unavailable'
  }

  return {
    play,
    pause,
    resume,
    toggle,
    cue: (kind, options = {}) => {
      const builtin = options.builtin === undefined ? scheduleStatus()?.phase === 'work' : options.builtin === true
      return cueFileFor({ platform, kind, config, builtin })
    },
    stop: () => stop(false),
    status: () => soundStatus({ platform, config, active, dir, schedule: scheduleStatus() }),
    setConfig: (next) => { config = next },
  }
}
