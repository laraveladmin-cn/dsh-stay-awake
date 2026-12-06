import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { buildSoundCommand, createSound } from '../lib/sound.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SOUNDS = join(ROOT, 'assets', 'sounds')
const log = { warn() {} }

test('the bundled cues are valid peak-normalised WAV files', () => {
  for (const name of ['success', 'error', 'question']) {
    const path = join(SOUNDS, `${name}.wav`)
    assert.ok(existsSync(path), `${name}.wav must ship with the plugin`)
    const bytes = readFileSync(path)
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF')
    assert.equal(bytes.toString('ascii', 8, 12), 'WAVE')
    // 22050 Hz, 16-bit mono: 44-byte header plus 2 bytes per sample.
    assert.ok(bytes.length > 15_000, `${name}.wav should hold a short real cue`)
    const samples = (bytes.length - 44) / 2
    assert.ok(samples / 22_050 > 0.3 && samples / 22_050 < 1.0, `${name}.wav duration`)
    let peak = 0
    for (let i = 44; i + 1 < bytes.length; i += 2) peak = Math.max(peak, Math.abs(bytes.readInt16LE(i)))
    assert.ok(peak > 0.8 * 32_767, `${name}.wav must be normalised near full scale, peak ${peak}`)
  }
})

test('macOS plays the bundled cue at full scale without a gain flag', () => {
  const launch = buildSoundCommand({ platform: 'darwin', kind: 'success', config: { soundVolume: 1 } })
  assert.equal(launch.command, '/usr/bin/afplay')
  assert.deepEqual(launch.args, [join(SOUNDS, 'success.wav')])
})

test('macOS honours an explicit gain and custom files', () => {
  const loud = buildSoundCommand({ platform: 'darwin', kind: 'error', config: { soundVolume: 2 } })
  assert.deepEqual(loud.args, [join(SOUNDS, 'error.wav'), '-v', '2'])
  const custom = buildSoundCommand({ platform: 'darwin', kind: 'success', config: { soundVolume: 1, successSound: '/tmp/ding.aiff' } })
  assert.deepEqual(custom.args, ['/tmp/ding.aiff'])
  const question = buildSoundCommand({ platform: 'darwin', kind: 'question', config: { soundVolume: 1, questionSound: '/tmp/ask.aiff' } })
  assert.deepEqual(question.args, ['/tmp/ask.aiff'])
})

test('windows plays the WAV through SoundPlayer at full volume', () => {
  const success = buildSoundCommand({ platform: 'win32', kind: 'success', config: { soundVolume: 1 } })
  assert.equal(success.command, 'powershell.exe')
  assert.match(success.args.at(-1), /System\.Media\.SoundPlayer/)
  assert.ok(success.args.at(-1).includes(join(SOUNDS, 'success.wav')))
  const question = buildSoundCommand({ platform: 'win32', kind: 'question', config: {} })
  assert.ok(question.args.at(-1).includes(join(SOUNDS, 'question.wav')))
})

test('windows uses MediaPlayer only when a non-default gain is configured', () => {
  const quiet = buildSoundCommand({ platform: 'win32', kind: 'error', config: { soundVolume: 0.5 } })
  assert.match(quiet.args.at(-1), /System\.Windows\.Media\.MediaPlayer/)
  assert.match(quiet.args.at(-1), /\.Volume = 0\.50/)
  const loud = buildSoundCommand({ platform: 'win32', kind: 'error', config: { soundVolume: 3 } })
  assert.match(loud.args.at(-1), /\.Volume = 3\.00/)
})

test('linux plays the bundled cues through paplay at the mixer maximum', () => {
  const full = buildSoundCommand({ platform: 'linux', kind: 'error', config: { soundVolume: 1 } })
  assert.equal(full.command, 'paplay')
  assert.deepEqual(full.args, [join(SOUNDS, 'error.wav'), '--volume', '65536'])
  const over = buildSoundCommand({ platform: 'linux', kind: 'success', config: { soundVolume: 3 } })
  assert.deepEqual(over.args, [join(SOUNDS, 'success.wav'), '--volume', '65536'], 'paplay is capped at 65536')
})

test('unsupported platforms return no command', () => {
  assert.equal(buildSoundCommand({ platform: 'aix', kind: 'success', config: {} }), null)
})

test('play throttles concurrent triggers and records the kind', () => {
  let now = 0
  const calls = []
  const sound = createSound({
    platform: 'darwin',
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
    platform: 'darwin',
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
