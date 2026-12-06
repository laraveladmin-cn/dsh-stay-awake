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
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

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
 * @returns {{ command: string, args: string[] } | null}
 */
export function buildSoundCommand({ platform, kind = 'success', config = {} }) {
  const isError = kind === 'error'
  const isQuestion = kind === 'question'
  const volume = Number(config.soundVolume)
  // The original cue sources stay: the user wanted the same timbres, only
  // louder, and macOS gains loudness by peak-normalising a cached copy of the
  // very same system sound (see amplifyDarwinCue).
  const configured = isError ? config.errorSound : isQuestion ? config.questionSound : config.successSound
  const hasCustom = typeof configured === 'string' && configured !== ''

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
