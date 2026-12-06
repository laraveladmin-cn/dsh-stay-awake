import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { amplifyDarwinCue, amplifyWav, buildSoundCommand, createSound } from '../lib/sound.js'

const log = { warn() {} }

/** Minimal 16-bit mono WAV around the given samples. */
function wav(samples) {
  const data = Buffer.alloc(samples.length * 2)
  samples.forEach((value, index) => data.writeInt16LE(value, index * 2))
  const header = Buffer.alloc(44)
  header.write('RIFF', 0, 'ascii')
  header.writeUInt32LE(36 + data.length, 4)
  header.write('WAVE', 8, 'ascii')
  header.write('fmt ', 12, 'ascii')
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(22_050, 24)
  header.writeUInt32LE(44_100, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36, 'ascii')
  header.writeUInt32LE(data.length, 40)
  return Buffer.concat([header, data])
}

const peakOf = (buffer) => {
  let peak = 0
  for (let i = 44; i + 1 < buffer.length; i += 2) peak = Math.max(peak, Math.abs(buffer.readInt16LE(i)))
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

test('amplifyWav scales 16-bit samples and clips at full scale', () => {
  const source = wav([1000, -2000, 30_000])
  assert.deepEqual([...amplifyWav(source, 1).subarray(44)], [...source.subarray(44)])
  const doubled = amplifyWav(source, 2)
  assert.equal(doubled.readInt16LE(44), 2000)
  assert.equal(doubled.readInt16LE(46), -4000)
  assert.equal(doubled.readInt16LE(48), 32_767, 'samples above full scale clip')
  const halved = amplifyWav(source, 0.5)
  assert.equal(halved.readInt16LE(44), 500)
  assert.equal(amplifyWav(Buffer.alloc(10), 2).length, 10, 'non-WAV input passes through')
})

test('amplifyDarwinCue peak-normalises a cached copy of the system sound', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-cue-test-'))
  const source = join(dir, 'Glass.aiff')
  writeFileSync(source, 'fake-aiff')
  const quiet = wav([1000, -3000, 2000]) // peak -20.8 dBFS
  let runs = 0
  const exec = (_command, args) => {
    runs += 1
    writeFileSync(args.at(-1), quiet)
  }
  const first = amplifyDarwinCue(source, 1, { exec })
  assert.ok(first !== null)
  assert.equal(runs, 1)
  const cached = readFileSync(first)
  assert.ok(peakOf(cached) > 30_000, `normalised peak ${peakOf(cached)} should approach full scale`)
  const ratio = (i) => cached.readInt16LE(i) / cached.readInt16LE(46)
  assert.ok(Math.abs(ratio(44) - quiet.readInt16LE(44) / quiet.readInt16LE(46)) < 0.01, 'waveform shape is preserved (rounding aside)')
  const second = amplifyDarwinCue(source, 1, { exec })
  assert.equal(second, first)
  assert.equal(runs, 1, 'the second call reuses the cache')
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
