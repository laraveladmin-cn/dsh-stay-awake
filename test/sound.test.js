import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { FADE_PLAYER_SCRIPT } from '../lib/cue-player-darwin.js'
import { amplifyDarwinCue, amplifyWav, buildSoundCommand, clearCustomSound, createSound, createSoundAdmin, cueFileFor, findWavData, MAX_SOUND_BYTES, playLimitMs, restoreCustomSound, saveCustomSound, soundStatus } from '../lib/sound.js'

const log = { warn() {} }

/** Minimal 16-bit mono WAV; `filler > 0` inserts an afconvert-style chunk before data. */
function wav(samples, filler = 0) {
  const data = Buffer.alloc(samples.length * 2)
  samples.forEach((value, index) => data.writeInt16LE(value, index * 2))
  const fmt = Buffer.alloc(24)
  fmt.write('fmt ', 0, 'ascii')
  fmt.writeUInt32LE(16, 4)
  fmt.writeUInt16LE(1, 8)
  fmt.writeUInt16LE(1, 10)
  fmt.writeUInt32LE(22_050, 12)
  fmt.writeUInt32LE(44_100, 16)
  fmt.writeUInt16LE(2, 20)
  fmt.writeUInt16LE(16, 22)
  const chunks = [fmt]
  if (filler > 0) {
    const pad = Buffer.alloc(8 + filler, 0x7f)
    pad.write('FLLR', 0, 'ascii')
    pad.writeUInt32LE(filler, 4)
    chunks.push(pad)
  }
  const dataChunk = Buffer.alloc(8)
  dataChunk.write('data', 0, 'ascii')
  dataChunk.writeUInt32LE(data.length, 4)
  const body = Buffer.concat([...chunks, dataChunk, data])
  const header = Buffer.alloc(12)
  header.write('RIFF', 0, 'ascii')
  header.writeUInt32LE(body.length + 4, 4)
  header.write('WAVE', 8, 'ascii')
  return Buffer.concat([header, body])
}

const peakOf = (buffer) => {
  const data = findWavData(buffer)
  if (data === null) return 0
  let peak = 0
  for (let i = data.offset; i + 1 < data.offset + data.length; i += 2) peak = Math.max(peak, Math.abs(buffer.readInt16LE(i)))
  return peak
}

test('macOS keeps the familiar cues and only applies gain when configured', () => {
  const success = buildSoundCommand({ platform: 'darwin', kind: 'success', config: { soundVolume: 1 } })
  assert.deepEqual(success, { command: '/usr/bin/afplay', args: ['/System/Library/Sounds/Glass.aiff'] })
  assert.deepEqual(
    buildSoundCommand({ platform: 'darwin', kind: 'error', config: { soundVolume: 3 } }).args,
    ['/System/Library/Sounds/Basso.aiff', '-v', '3'],
  )
  assert.deepEqual(
    buildSoundCommand({ platform: 'darwin', kind: 'question', config: {} }).args,
    ['/System/Library/Sounds/Ping.aiff'],
  )
})

test('custom sound files override the built-in cues untouched', () => {
  const launch = buildSoundCommand({ platform: 'darwin', kind: 'success', config: { soundVolume: 1, successSound: '/tmp/ding.aiff' } })
  assert.deepEqual(launch.args, ['/tmp/ding.aiff'])
})

test('windows uses the system sounds by default and files only when customised', () => {
  const success = buildSoundCommand({ platform: 'win32', kind: 'success', config: {} })
  const failure = buildSoundCommand({ platform: 'win32', kind: 'error', config: {} })
  assert.equal(success.command, 'powershell.exe')
  assert.match(success.args.at(-1), /SystemSounds\]::Asterisk\.Play/)
  assert.match(failure.args.at(-1), /SystemSounds\]::Hand\.Play/)
  const custom = buildSoundCommand({ platform: 'win32', kind: 'success', config: { successSound: 'C:\\sounds\\ding.wav' } })
  assert.match(custom.args.at(-1), /System\.Media\.SoundPlayer/)
})

test('linux keeps the freedesktop cues at the mixer maximum', () => {
  const launch = buildSoundCommand({ platform: 'linux', kind: 'error', config: { soundVolume: 1 } })
  assert.equal(launch.command, 'paplay')
  assert.deepEqual(launch.args, ['/usr/share/sounds/freedesktop/stereo/dialog-error.oga', '--volume', '65536'])
  const question = buildSoundCommand({ platform: 'linux', kind: 'question', config: {} })
  assert.deepEqual(question.args.slice(0, 1), ['/usr/share/sounds/freedesktop/stereo/message.oga'])
})

test('unsupported platforms return no command', () => {
  assert.equal(buildSoundCommand({ platform: 'aix', kind: 'success', config: {} }), null)
})

test('amplifyWav scales only the data chunk and clips at full scale', () => {
  // afconvert puts a FLLR filler chunk before the samples: scaling from byte 44
  // corrupted it and players refused the file, which is exactly the silence bug.
  const source = wav([1000, -2000, 30_000], 100)
  const data = findWavData(source)
  assert.equal(data.offset, 12 + 24 + 8 + 100 + 8)
  assert.deepEqual([...amplifyWav(source, 1)], [...source], 'gain 1 is a byte-identical copy')
  const doubled = amplifyWav(source, 2)
  assert.equal(doubled.readInt16LE(data.offset), 2000)
  assert.equal(doubled.readInt16LE(data.offset + 2), -4000)
  assert.equal(doubled.readInt16LE(data.offset + 4), 32_767, 'samples above full scale clip')
  assert.deepEqual([...doubled.subarray(0, data.offset)], [...source.subarray(0, data.offset)], 'header and filler chunk untouched')
  assert.equal(doubled.toString('ascii', data.offset - 8, data.offset - 4), 'data')
  assert.equal(amplifyWav(source, 0.5).readInt16LE(data.offset), 500)
  assert.equal(amplifyWav(Buffer.alloc(10), 2).length, 10, 'non-WAV input passes through')
})

test('amplifyDarwinCue peak-normalises a cached copy of the system sound', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-cue-test-'))
  const cache = join(dir, 'cache')
  const source = join(dir, 'Glass.aiff')
  writeFileSync(source, 'fake-aiff')
  const quiet = wav([1000, -3000, 2000], 100) // filler chunk like afconvert, peak -20.8 dBFS
  let runs = 0
  const exec = (_command, args) => {
    runs += 1
    writeFileSync(args.at(-1), quiet)
  }
  const first = amplifyDarwinCue(source, 1, { exec, dir: cache })
  assert.ok(first !== null)
  assert.equal(runs, 1)
  const cached = readFileSync(first)
  assert.ok(peakOf(cached) > 30_000, `normalised peak ${peakOf(cached)} should approach full scale`)
  const src = findWavData(quiet).offset
  const dst = findWavData(cached).offset
  assert.ok(Math.abs(cached.readInt16LE(dst) / cached.readInt16LE(dst + 2) - quiet.readInt16LE(src) / quiet.readInt16LE(src + 2)) < 0.01, 'waveform shape preserved (rounding aside)')
  const second = amplifyDarwinCue(source, 1, { exec, dir: cache })
  assert.equal(second, first)
  assert.equal(runs, 1, 'the second call reuses the cache')
  assert.equal(readFileSync(first).toString('ascii', 36, 40), 'FLLR', 'filler chunk survives the gain')
  const leftovers = readdirSync(cache).filter((name) => name.endsWith('.tmp.wav'))
  assert.deepEqual(leftovers, [], 'temporary conversion files are cleaned up')
})

test('a corrupt conversion falls back to no normalisation', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-cue-test-'))
  const source = join(dir, 'Glass.aiff')
  writeFileSync(source, 'fake-aiff')
  const exec = (_command, args) => writeFileSync(args.at(-1), 'not a wav at all')
  assert.equal(amplifyDarwinCue(source, 1, { exec, dir: join(dir, 'cache') }), null)
})

test('a missing system sound falls back to no normalisation', () => {
  assert.equal(amplifyDarwinCue('/nonexistent/Glass.aiff', 1, { exec: () => {} }), null)
})

test('play throttles concurrent triggers and records the kind', () => {
  let now = 0
  const calls = []
  const sound = createSound({
    platform: 'win32',
    config: { soundVolume: 1 },
    log,
    now: () => now,
    spawn: (command, args) => {
      calls.push([command, args[0]])
      return { on() {}, unref() {} }
    },
  })
  assert.equal(sound.play('success'), true)
  assert.equal(sound.play('success'), false, 'second trigger inside the window is dropped')
  now = 2_000
  assert.equal(sound.play('error'), true)
  assert.equal(calls.length, 2)
})

test('a spawn failure is silent and returns false', () => {
  const sound = createSound({ platform: 'darwin', config: { soundVolume: 1 }, log, spawn: () => { throw new Error('ENOENT') } })
  assert.equal(sound.play('success'), false)
})

test('an unsupported platform never spawns', () => {
  let spawned = 0
  const sound = createSound({ platform: 'aix', config: {}, log, spawn: () => { spawned += 1; return { on() {}, unref() {} } } })
  assert.equal(sound.play('success'), false)
  assert.equal(spawned, 0)
})

test('a forced play bypasses the throttle for the manual test button', () => {
  let now = 0
  const calls = []
  const sound = createSound({
    platform: 'win32',
    config: { soundVolume: 1 },
    log,
    now: () => now,
    spawn: (command) => {
      calls.push(command)
      return { on() {}, unref() {} }
    },
  })
  assert.equal(sound.play('success'), true)
  assert.equal(sound.play('success'), false, 'still throttled without force')
  assert.equal(sound.play('success', { force: true }), true, 'force skips the throttle')
  assert.equal(calls.length, 2)
})


test('the admin keeps one cue at a time and stops the previous one', () => {
  const killed = []
  let now = 1_000
  const admin = createSoundAdmin({
    platform: 'win32',
    config: {},
    log,
    now: () => now,
    spawn: () => ({ on() {}, unref() {}, kill: () => killed.push('kill') }),
  })
  assert.equal(admin.play('success'), true)
  assert.equal(admin.status().playing.kind, 'success')
  now += 5_000
  assert.equal(admin.play('error'), true, 'a new cue replaces the previous one')
  assert.equal(killed.length, 1, 'the previous player was stopped')
  assert.equal(admin.status().playing.kind, 'error')
  assert.equal(admin.stop(), true)
  assert.equal(admin.status().playing, null)
  assert.equal(admin.stop(), false, 'stopping when idle is a no-op')
})

test('the admin throttles non-forced cues but the test button bypasses it', () => {
  let now = 0
  const admin = createSoundAdmin({
    platform: 'win32', config: {}, log, now: () => now,
    spawn: () => ({ on() {}, unref() {}, kill() {} }),
  })
  assert.equal(admin.play('success'), true)
  assert.equal(admin.play('success'), false, 'throttled inside one second')
  assert.equal(admin.play('success', { force: true }), true)
})

test('the test button pauses and resumes the same cue', () => {
  let now = 0
  const signals = []
  const child = { on() {}, unref() {}, kill: (signal) => signals.push(signal) }
  const admin = createSoundAdmin({
    platform: 'linux', config: {}, log, now: () => now, spawn: () => child,
  })
  assert.equal(admin.toggle('success'), 'played')
  assert.equal(admin.status().playing.paused, false)
  assert.equal(admin.toggle('success'), 'paused')
  assert.equal(admin.status().playing.paused, true)
  assert.ok(signals.includes('SIGSTOP'))
  assert.equal(admin.toggle('success'), 'resumed')
  assert.equal(admin.status().playing.paused, false)
  assert.ok(signals.includes('SIGCONT'))
  assert.equal(admin.toggle('error'), 'played', 'another cue replaces the paused one')
})

test('custom cue storage validates kind, extension and size', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-cue-store-'))
  const wavBytes = wav([1000], 0)
  const ok = saveCustomSound({ platform: 'linux', kind: 'success', name: 'ding.WAV', data: wavBytes, dir })
  assert.equal(ok.ok, true)
  assert.equal(readFileSync(ok.path).length, wavBytes.length)
  assert.equal(clearCustomSound({ kind: 'success', dir }), true)
  assert.deepEqual(readdirSync(dir).sort(), ['success.last.name', 'success.last.wav'])
  assert.equal(saveCustomSound({ platform: 'linux', kind: 'nope', name: 'a.wav', data: wavBytes, dir }).code, 'kind')
  assert.equal(saveCustomSound({ platform: 'linux', kind: 'success', name: 'a.txt', data: wavBytes, dir }).code, 'ext')
  assert.equal(saveCustomSound({ platform: 'linux', kind: 'success', name: 'a.wav', data: Buffer.alloc(MAX_SOUND_BYTES + 1), dir }).code, 'size')
  assert.equal(saveCustomSound({ platform: 'linux', kind: 'success', name: 'a.wav', data: Buffer.alloc(0), dir }).code, 'empty')
})

test('ogg/flac uploads are converted to wav on macOS', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-cue-convert-'))
  let converted = null
  const exec = (command, args) => {
    converted = args.at(-1)
    writeFileSync(converted, wav([2000], 0))
  }
  const result = saveCustomSound({ platform: 'darwin', kind: 'question', name: 'ask.ogg', data: Buffer.from('ogg-bytes'), dir, exec })
  assert.equal(result.ok, true)
  assert.ok(result.path.endsWith('.wav'))
  assert.ok(converted.endsWith('.wav'))
  assert.equal(readFileSync(result.path).length, wav([2000], 0).length)
  assert.deepEqual(readdirSync(dir).sort(), ['question.name', 'question.wav'])
})


test('cue playback is unlimited by default and capped only when configured', () => {
  assert.equal(playLimitMs({}), 0)
  assert.equal(playLimitMs({ soundMaxSeconds: 0 }), 0)
  assert.equal(playLimitMs({ soundMaxSeconds: 120 }), 120_000)
  assert.equal(playLimitMs({ soundMaxSeconds: 10_000 }), 3_600_000, 'clamped to one hour')
  const unlimited = createSoundAdmin({ platform: 'win32', config: {}, log, spawn: () => ({ on() {}, unref() {}, kill() {} }) })
  assert.equal(unlimited.status().maxPlayMs, 0)
  const capped = createSoundAdmin({ platform: 'win32', config: { soundMaxSeconds: 30 }, log, now: () => 0, spawn: () => ({ on() {}, unref() {}, kill() {} }) })
  assert.equal(capped.status().maxPlayMs, 30_000)
  assert.equal(capped.play('success'), true)
})


test('the original file name is shown and survives reset/restore', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-cue-name-'))
  const wavBytes = wav([1000], 0)
  const saved = saveCustomSound({ platform: 'linux', kind: 'success', name: '我的提示音.wav', data: wavBytes, dir })
  assert.equal(saved.ok, true)
  const config = { successSound: saved.path, errorSound: '', questionSound: '' }
  const status = soundStatus({ platform: 'linux', config, active: null, dir })
  assert.equal(status.sources.success.name, '我的提示音.wav', 'the popover shows the user file name')
  assert.equal(status.sources.success.custom, true)

  assert.equal(clearCustomSound({ kind: 'success', dir, path: saved.path }), true)
  const afterReset = soundStatus({ platform: 'linux', config: { ...config, successSound: '' }, active: null, dir })
  assert.equal(afterReset.sources.success.previous, '我的提示音.wav', 'the previous name is remembered')

  const restored = restoreCustomSound({ kind: 'success', dir })
  assert.equal(restored.ok, true)
  const afterRestore = soundStatus({ platform: 'linux', config: { ...config, successSound: restored.path }, active: null, dir })
  assert.equal(afterRestore.sources.success.name, '我的提示音.wav', 'restoring keeps the display name')
})

test('cueFileFor exposes a custom cue with a browser MIME type', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-cue-file-'))
  const file = join(dir, 'ding.WAV')
  writeFileSync(file, wav([1000], 0))
  try {
    const cue = cueFileFor({ platform: 'linux', kind: 'success', config: { successSound: file } })
    assert.equal(cue.path, file)
    assert.equal(cue.mime, 'audio/wav')
    assert.equal(cueFileFor({ platform: 'win32', kind: 'success', config: {} }), null)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('macOS stops a playing cue by asking the fade player, never by a hard kill', () => {
  const spawned = []
  const admin = createSoundAdmin({
    platform: 'darwin',
    config: {},
    log,
    now: () => 0,
    spawn: (command, args) => {
      const child = {
        command,
        args,
        killed: [],
        handlers: {},
        on(event, fn) { this.handlers[event] = fn },
        unref() {},
        kill(signal) { this.killed.push(signal) },
      }
      spawned.push(child)
      return child
    },
  })
  assert.equal(admin.play('success'), true)
  assert.equal(spawned.length, 1)
  assert.equal(spawned[0].command, '/usr/bin/osascript')
  assert.deepEqual(spawned[0].args.slice(0, 2), ['-l', 'JavaScript'])
  const stopFile = spawned[0].args[5]
  assert.ok(stopFile.endsWith('.flag'))
  assert.equal(existsSync(stopFile), false)
  assert.equal(admin.stop(), true)
  assert.equal(existsSync(stopFile), true, 'the player fades out on the flag file')
  assert.deepEqual(spawned[0].killed, [], 'SIGTERM would cut the waveform mid-sample')
  rmSync(stopFile, { force: true })
})

test('a fade player that cannot start falls back to afplay', () => {
  const spawned = []
  const admin = createSoundAdmin({
    platform: 'darwin',
    config: {},
    log,
    now: () => 0,
    spawn: (command, args) => {
      const child = { command, args, handlers: {}, on(event, fn) { this.handlers[event] = fn }, unref() {}, kill() {} }
      spawned.push(child)
      return child
    },
  })
  assert.equal(admin.play('success'), true)
  assert.equal(spawned[0].command, '/usr/bin/osascript')
  spawned[0].handlers.exit(1)
  assert.equal(spawned.length, 2, 'the cue is not lost when NSSound refuses to play')
  assert.equal(spawned[1].command, '/usr/bin/afplay')
  assert.equal(admin.stop(), true)
})

test('a stale fade-player flag file is rewritten when the bundled script changes', async () => {
  const { FADE_PLAYER_SCRIPT, fadePlayerScript } = await import('../lib/cue-player-darwin.js')
  const dir = mkdtempSync(join(tmpdir(), 'dsh-fade-script-'))
  const path = fadePlayerScript(dir)
  assert.equal(readFileSync(path, 'utf8'), FADE_PLAYER_SCRIPT)
  writeFileSync(path, '// stale')
  assert.equal(fadePlayerScript(dir), path)
  assert.equal(readFileSync(path, 'utf8'), FADE_PLAYER_SCRIPT)
  rmSync(dir, { recursive: true, force: true })
})

test('the fade player pumps the run loop so NSSound can actually deliver audio', () => {
  assert.ok(FADE_PLAYER_SCRIPT.includes('NSRunLoop.currentRunLoop.runUntilDate'))
  assert.ok(!FADE_PLAYER_SCRIPT.includes('NSThread.sleep'), 'a plain sleep starves the AudioQueue callbacks')
})
