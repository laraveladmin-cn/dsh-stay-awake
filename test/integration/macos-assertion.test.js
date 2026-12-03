/**
 * macOS integration tests — they use the real `caffeinate` binary and the real
 * kernel assertion ledger, so they are skipped on other platforms.
 *
 * What this proves that unit tests cannot:
 *   1. the generated command actually creates a kernel power assertion;
 *   2. releasing really removes it;
 *   3. a SIGKILLed host releases it on its own (`-w <pid>` crash safety).
 */

import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'

import { createController } from '../../lib/controller.js'
import { createPower } from '../../lib/power.js'

const run = promisify(execFile)
const HERE = dirname(fileURLToPath(import.meta.url))
const FIXTURE = join(HERE, 'fixture-holder.mjs')
const MACOS = process.platform === 'darwin'

const CONFIG = {
  enabled: true,
  scope: 'system',
  releaseDelayMs: 800,
  maxHoldHours: 0,
  caffeinatePath: '/usr/bin/caffeinate',
}

const log = { info() {}, warn() {}, error() {} }

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/** True when the kernel ledger mentions an assertion owned by `pid`. */
async function hasKernelAssertion(pid) {
  try {
    const { stdout } = await run('pmset', ['-g', 'assertions'])
    return stdout.includes(`asserting on behalf of Process ID ${pid}`) ||
      stdout.includes(`Created for PID: ${pid}`)
  } catch {
    return false
  }
}

test('the generated command creates and releases a real power assertion', { skip: !MACOS }, async () => {
  const power = createPower({ platform: 'darwin', config: CONFIG, log })
  const controller = createController({ config: CONFIG, power, log })

  controller.update({ agents: 1, maintenance: 0, jobs: 0 })
  assert.equal(controller.status().holding, true)
  await sleep(300)

  const { stdout } = await run('pgrep', ['-fl', `caffeinate -i -w ${process.pid}`])
  assert.match(stdout, new RegExp(`caffeinate -i -w ${process.pid}`))
  assert.equal(await hasKernelAssertion(process.pid), true)

  controller.update({ agents: 0, maintenance: 0, jobs: 0 })
  assert.equal(controller.status().state, 'releasing')
  await sleep(1_600)

  assert.equal(controller.status().holding, false)
  let leftover = ''
  try {
    leftover = (await run('pgrep', ['-fl', `caffeinate -i -w ${process.pid}`])).stdout
  } catch {
    // pgrep exits non-zero when nothing matches, which is the expected result.
  }
  assert.equal(leftover.trim(), '')
  assert.equal(await hasKernelAssertion(process.pid), false)

  controller.dispose()
})

test('SIGKILLing the host releases the assertion through -w', { skip: !MACOS }, async () => {
  const { spawn } = await import('node:child_process')
  const child = spawn(process.execPath, [FIXTURE], {
    stdio: ['ignore', 'pipe', 'ignore'],
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  })

  const first = await new Promise((resolve, reject) => {
    let buffer = ''
    const timer = setTimeout(() => reject(new Error('fixture did not report in time')), 10_000)
    child.stdout.on('data', (chunk) => {
      buffer += String(chunk)
      const line = buffer.split('\n')[0]
      if (line.length === 0) return
      clearTimeout(timer)
      resolve(JSON.parse(line))
    })
  })

  assert.ok(first.assertionPid !== null, 'fixture spawned an assertion')
  assert.equal(await hasKernelAssertion(first.hostPid), true)

  child.kill('SIGKILL')
  await sleep(2_000)

  assert.equal(alive(first.hostPid), false)
  assert.equal(alive(first.assertionPid), false, 'caffeinate exits with the watched process')
  assert.equal(await hasKernelAssertion(first.hostPid), false)
})
