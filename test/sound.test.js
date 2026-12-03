import assert from 'node:assert/strict'
import test from 'node:test'

import { buildSoundCommand, createSound } from '../lib/sound.js'

const log = { warn() {} }

test('macOS success plays Glass without a volume flag at 1', () => {
  const launch = buildSoundCommand({ platform: 'darwin', kind: 'success', config: { soundVolume: 1 } })
  assert.equal(launch.command, '/usr/bin/afplay')
  assert.deepEqual(launch.args, ['/System/Library/Sounds/Glass.aiff'])
})

test('macOS failure plays Basso and honours volume', () => {
  const launch = buildSoundCommand({ platform: 'darwin', kind: 'error', config: { soundVolume: 3 } })
  assert.equal(launch.command, '/usr/bin/afplay')
  assert.deepEqual(launch.args, ['/System/Library/Sounds/Basso.aiff', '-v', '3'])
})

test('custom sound files override the defaults', () => {
  const launch = buildSoundCommand({
    platform: 'darwin',
    kind: 'success',
    config: { soundVolume: 1, successSound: '/tmp/ding.aiff' },
  })
  assert.deepEqual(launch.args, ['/tmp/ding.aiff'])
})

test('windows uses the system sounds, not files', () => {
  const success = buildSoundCommand({ platform: 'win32', kind: 'success', config: {} })
  const failure = buildSoundCommand({ platform: 'win32', kind: 'error', config: {} })
  assert.equal(success.command, 'powershell.exe')
  assert.match(success.args.at(-1), /SystemSounds\]::Asterisk\.Play/)
  assert.match(failure.args.at(-1), /SystemSounds\]::Hand\.Play/)
})

test('linux plays the freedesktop sounds through paplay', () => {
  const launch = buildSoundCommand({ platform: 'linux', kind: 'error', config: { soundVolume: 1 } })
  assert.equal(launch.command, 'paplay')
  assert.deepEqual(launch.args, ['/usr/share/sounds/freedesktop/stereo/dialog-error.oga', '--volume', '65536'])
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
  const sound = createSound({
    platform: 'darwin',
    config: { soundVolume: 1 },
    log,
    spawn: () => {
      throw new Error('ENOENT')
    },
  })
  assert.equal(sound.play('success'), false)
})

test('an unsupported platform never spawns', () => {
  let spawned = 0
  const sound = createSound({
    platform: 'aix',
    config: {},
    log,
    spawn: () => {
      spawned += 1
      return { on() {}, unref() {} }
    },
  })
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

test('macOS question cue uses Ping so it cannot be confused with done or failed', () => {
  const launch = buildSoundCommand({ platform: 'darwin', kind: 'question', config: { soundVolume: 1 } })
  assert.equal(launch.command, '/usr/bin/afplay')
  assert.deepEqual(launch.args, ['/System/Library/Sounds/Ping.aiff'])
})

test('a custom question sound overrides the default', () => {
  const launch = buildSoundCommand({ platform: 'darwin', kind: 'question', config: { questionSound: '/tmp/ding.aiff' } })
  assert.deepEqual(launch.args, ['/tmp/ding.aiff'])
})

test('windows and linux map the question cue', () => {
  const win = buildSoundCommand({ platform: 'win32', kind: 'question', config: {} })
  assert.match(win.args.at(-1), /SystemSounds\]::Question\.Play/)
  const linux = buildSoundCommand({ platform: 'linux', kind: 'question', config: {} })
  assert.deepEqual(linux.args.slice(0, 1), ['/usr/share/sounds/freedesktop/stereo/message.oga'])
})
