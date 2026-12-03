import assert from 'node:assert/strict'
import test from 'node:test'

import { backendName, buildLaunch, verifyCommand } from '../lib/platform.js'

const PID = 4242

test('macOS system scope blocks idle sleep only', () => {
  const launch = buildLaunch({ platform: 'darwin', scope: 'system', hostPid: PID })
  assert.equal(launch.kind, 'caffeinate')
  assert.deepEqual(launch.args, ['-i', '-w', String(PID)])
  assert.equal(launch.args.includes('-d'), false)
  // -u would declare the user active and can wake the display.
  assert.equal(launch.args.includes('-u'), false)
  assert.equal(launch.stdin, false)
})

test('macOS display scope adds -d but still no -u', () => {
  const launch = buildLaunch({ platform: 'darwin', scope: 'display', hostPid: PID })
  assert.deepEqual(launch.args, ['-d', '-i', '-w', String(PID)])
  assert.equal(launch.args.includes('-u'), false)
})

test('macOS honors a caffeinate path override', () => {
  const launch = buildLaunch({
    platform: 'darwin',
    scope: 'system',
    hostPid: PID,
    caffeinatePath: '/opt/homebrew/bin/caffeinate',
  })
  assert.equal(launch.command, '/opt/homebrew/bin/caffeinate')
})

test('windows system scope uses ES_CONTINUOUS | ES_SYSTEM_REQUIRED', () => {
  const launch = buildLaunch({ platform: 'win32', scope: 'system', hostPid: PID })
  assert.equal(launch.kind, 'setthreadexecutionstate')
  assert.equal(launch.command, 'powershell.exe')
  assert.equal(launch.stdin, true)
  const script = launch.args.at(-1)
  assert.match(script, /SetThreadExecutionState\(2147483649\)/)
  assert.match(script, /Console\]::In\.ReadLine/)
  // Reset on exit so the thread's assertion cannot outlive the holder.
  assert.match(script, /SetThreadExecutionState\(2147483648\)/)
})

test('windows display scope adds ES_DISPLAY_REQUIRED', () => {
  const launch = buildLaunch({ platform: 'win32', scope: 'display', hostPid: PID })
  assert.match(launch.args.at(-1), /SetThreadExecutionState\(2147483651\)/)
})

test('linux system scope inhibits sleep only', () => {
  const launch = buildLaunch({ platform: 'linux', scope: 'system', hostPid: PID })
  assert.equal(launch.kind, 'systemd-inhibit')
  assert.ok(launch.args.includes('--what=sleep'))
  assert.equal(launch.args.includes('--what=idle:sleep'), false)
  assert.match(launch.args.at(-1), new RegExp(`kill -0 ${PID}`))
})

test('linux display scope also inhibits idle', () => {
  const launch = buildLaunch({ platform: 'linux', scope: 'display', hostPid: PID })
  assert.ok(launch.args.includes('--what=idle:sleep'))
})

test('unsupported platforms and invalid pids have no backend', () => {
  assert.equal(buildLaunch({ platform: 'aix', scope: 'system', hostPid: PID }), null)
  assert.equal(buildLaunch({ platform: 'darwin', scope: 'system', hostPid: 0 }), null)
  assert.equal(backendName('aix'), null)
  assert.equal(verifyCommand('aix'), null)
})

test('verification commands match the documented platform checks', () => {
  assert.equal(verifyCommand('darwin'), 'pmset -g assertions')
  assert.equal(verifyCommand('win32'), 'powercfg /requests')
  assert.equal(verifyCommand('linux'), 'systemd-inhibit --list')
})
