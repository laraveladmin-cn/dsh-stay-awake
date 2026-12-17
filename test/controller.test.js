import assert from 'node:assert/strict'
import test from 'node:test'

import { createController } from '../lib/controller.js'

const CONFIG = {
  enabled: true,
  scope: 'system',
  releaseDelayMs: 1000,
  maxHoldHours: 0,
}

const IDLE = { agents: 0, maintenance: 0, jobs: 0 }
const WORKING = { agents: 1, maintenance: 0, jobs: 0 }

function flush() {
  return new Promise((resolve) => setImmediate(resolve))
}

function createClock() {
  let now = 0
  let seq = 0
  const timers = new Map()
  return {
    now: () => now,
    setTimeout: (fn, ms) => {
      const id = ++seq
      timers.set(id, { fn, at: now + ms })
      return id
    },
    clearTimeout: (id) => {
      timers.delete(id)
    },
    async advance(ms) {
      const target = now + ms
      for (;;) {
        let pickId = null
        let pickAt = Infinity
        for (const [id, timer] of timers) {
          if (timer.at <= target && timer.at < pickAt) {
            pickAt = timer.at
            pickId = id
          }
        }
        if (pickId === null) break
        const timer = timers.get(pickId)
        timers.delete(pickId)
        now = timer.at
        timer.fn()
        await flush()
      }
      now = target
      await flush()
    },
    pending: () => timers.size,
  }
}

function createFakePower() {
  const handles = []
  return {
    handles,
    start(scope) {
      const handle = { launch: { kind: 'fake' }, scope, expected: false }
      handle.exited = new Promise((resolve) => {
        handle.resolve = resolve
      })
      handles.push(handle)
      return handle
    },
    stop(handle) {
      handle.expected = true
      handle.resolve({ code: 0, signal: null })
      return Promise.resolve()
    },
  }
}

function createRig(overrides = {}) {
  const clock = createClock()
  const power = createFakePower()
  const log = { info() {}, warn() {}, error() {} }
  const controller = createController({
    config: { ...CONFIG, ...overrides.config },
    power,
    log,
    now: clock.now,
    setTimer: clock.setTimeout,
    clearTimer: clock.clearTimeout,
    supported: overrides.supported ?? true,
  })
  return { clock, power, controller }
}

test('work starts exactly one assertion', () => {
  const { power, controller } = createRig()
  controller.update(WORKING)
  assert.equal(controller.status().state, 'holding')
  assert.equal(power.handles.length, 1)
  assert.equal(power.handles[0].scope, 'system')
})

test('release waits for the debounce window', async () => {
  const { clock, power, controller } = createRig()
  controller.update(WORKING)
  controller.update(IDLE)
  assert.equal(controller.status().state, 'releasing')

  await clock.advance(999)
  assert.equal(controller.status().state, 'releasing')
  assert.equal(power.handles[0].expected, false)

  await clock.advance(1)
  assert.equal(controller.status().state, 'idle')
  assert.equal(power.handles[0].expected, true)
})

test('work returning inside the window keeps the same assertion', async () => {
  const { clock, power, controller } = createRig()
  controller.update(WORKING)
  controller.update(IDLE)
  await clock.advance(500)
  controller.update(WORKING)
  await clock.advance(10_000)

  assert.equal(controller.status().state, 'holding')
  assert.equal(power.handles.length, 1)
})

test('unexpected exit enters the retry ladder and re-acquires', async () => {
  const { clock, power, controller } = createRig()
  controller.update(WORKING)
  power.handles[0].resolve({ code: 1, signal: null })
  await flush()

  assert.equal(controller.status().state, 'failed')
  assert.equal(controller.status().lastError, 'assertion exited unexpectedly')
  assert.equal(controller.status().lastErrorCode, 'exited')

  await clock.advance(1000)
  assert.equal(controller.status().state, 'holding')
  assert.equal(power.handles.length, 2)
})

test('max hold rebuilds instead of giving up', async () => {
  const { clock, power, controller } = createRig({ config: { maxHoldHours: 1 / 3600 } })
  controller.update(WORKING)
  assert.equal(power.handles.length, 1)

  await clock.advance(1000)
  assert.equal(power.handles.length, 2)
  assert.equal(power.handles[0].expected, true)
  assert.equal(controller.status().state, 'holding')
})

test('a disabled plugin never holds', () => {
  const { power, controller } = createRig({ config: { enabled: false } })
  controller.update(WORKING)
  assert.equal(controller.status().state, 'idle')
  assert.equal(power.handles.length, 0)
})

test('unsupported platform fails without spawning and keeps retrying', async () => {
  const { clock, power, controller } = createRig({ supported: false })
  controller.update(WORKING)
  assert.equal(controller.status().state, 'failed')
  assert.equal(controller.status().lastErrorCode, 'unsupported')
  assert.equal(power.handles.length, 0)

  await clock.advance(1000)
  assert.equal(controller.status().state, 'failed')
  assert.equal(clock.pending(), 1)
})

test('dispose releases the assertion immediately', () => {
  const { power, controller } = createRig()
  controller.update(WORKING)
  controller.dispose()
  assert.equal(power.handles[0].expected, true)
  assert.equal(controller.status().holding, false)
})

test('manual hold keeps the assertion without any source', async () => {
  const { clock, power, controller } = createRig()
  controller.hold(30)
  assert.equal(controller.status().state, 'holding')
  assert.equal(power.handles.length, 1)

  controller.update(IDLE)
  await clock.advance(5000)
  assert.equal(controller.status().state, 'holding')
})

test('disabling releases immediately, bypassing the debounce', () => {
  const { power, controller } = createRig()
  controller.update(WORKING)
  assert.equal(power.handles[0].expected, false)

  controller.configure({ enabled: false })
  assert.equal(power.handles[0].expected, true)
  assert.equal(controller.status().state, 'idle')
  assert.equal(controller.status().enabled, false)
})

test('enabling again re-acquires while work is still present', () => {
  const { power, controller } = createRig({ config: { enabled: false } })
  controller.update(WORKING)
  assert.equal(power.handles.length, 0)

  controller.configure({ enabled: true })
  assert.equal(power.handles.length, 1)
  assert.equal(controller.status().state, 'holding')
})

test('changing the scope rebuilds the assertion (new first, old stopped)', () => {
  const { power, controller } = createRig()
  controller.update(WORKING)
  assert.equal(power.handles.length, 1)

  controller.configure({ scope: 'display' })
  assert.equal(power.handles.length, 2)
  assert.equal(power.handles[0].expected, true)
  assert.equal(power.handles[1].scope, 'display')
  assert.equal(power.handles[1].expected, false)
  assert.equal(controller.status().scope, 'display')
})

test('manual hold is a no-op while the plugin is disabled', () => {
  const { power, controller } = createRig({ config: { enabled: false } })
  controller.hold(30)
  assert.equal(power.handles.length, 0)
  assert.equal(controller.status().manualUntil, null)
})

test('refresh releases an expired manual hold without waiting for activity', async () => {
  const { clock, power, controller } = createRig()
  controller.hold(1) // 1 minute
  assert.equal(power.handles.length, 1)

  await clock.advance(61_000)
  controller.refresh()
  await clock.advance(1000) // release debounce
  assert.equal(controller.status().holding, false)
  assert.equal(power.handles[0].expected, true)
})

test('always hold keeps the assertion without an expiry until cancelled', async () => {
  const { clock, power, controller } = createRig()
  controller.holdForever()
  const held = controller.status()
  assert.equal(held.state, 'holding')
  assert.equal(held.manualForever, true)
  assert.equal(held.manualUntil, null)
  assert.equal(power.handles.length, 1)

  // Ten days later it is still holding; no activity and no timer expired it.
  await clock.advance(10 * 24 * 3_600_000)
  assert.equal(controller.status().state, 'holding')
  assert.equal(controller.status().manualForever, true)
  assert.equal(power.handles.length, 1)

  controller.cancelHold()
  const cancelled = controller.status()
  assert.equal(cancelled.manualForever, false)
  assert.equal(cancelled.state, 'idle')
  assert.equal(cancelled.holding, false)
  assert.equal(power.handles[0].expected, true)
  assert.equal(clock.pending(), 0, 'cancel must not leave a release-debounce timer behind')
})

test('always hold survives the max-hold assertion rebuild', async () => {
  const { clock, power, controller } = createRig({ config: { maxHoldHours: 1 / 3600 } })
  controller.holdForever()
  assert.equal(power.handles.length, 1)

  await clock.advance(3000) // three one-second rebuild windows
  assert.equal(power.handles.length, 4)
  assert.equal(power.handles[0].expected, true)
  assert.equal(controller.status().state, 'holding')
  assert.equal(controller.status().manualForever, true)
  assert.equal(controller.status().manualUntil, null)
})

test('timed and always holds replace each other', async () => {
  const { clock, controller } = createRig()
  controller.holdForever()
  controller.hold(240)
  assert.equal(controller.status().manualForever, false)
  assert.equal(controller.status().manualUntil, 240 * 60_000)

  controller.holdForever()
  assert.equal(controller.status().manualForever, true)
  assert.equal(controller.status().manualUntil, null)

  controller.hold(Infinity)
  assert.equal(controller.status().manualForever, true)
  assert.equal(controller.status().manualUntil, null)

  controller.hold(480)
  assert.equal(controller.status().manualForever, false)
  assert.equal(controller.status().manualUntil, clock.now() + 480 * 60_000)
})

test('always hold is a no-op while the plugin is disabled', async () => {
  const { clock, power, controller } = createRig({ config: { enabled: false } })
  controller.holdForever()
  assert.equal(power.handles.length, 0)
  assert.equal(controller.status().manualForever, false)
  assert.equal(controller.status().manualUntil, null)
  await clock.advance(60_000)
  assert.equal(controller.status().state, 'idle')
})

test('cancelling a timed hold also releases immediately', () => {
  const { clock, power, controller } = createRig()
  controller.hold(480)
  assert.equal(controller.status().state, 'holding')

  controller.cancelHold()
  const cancelled = controller.status()
  assert.equal(cancelled.manualUntil, null)
  assert.equal(cancelled.manualForever, false)
  assert.equal(cancelled.state, 'idle')
  assert.equal(cancelled.holding, false)
  assert.equal(power.handles[0].expected, true)
  assert.equal(clock.pending(), 0)
})

test('cancelling a manual hold keeps holding while work is still active', async () => {
  const { clock, power, controller } = createRig()
  controller.update(WORKING)
  controller.holdForever()
  controller.cancelHold()

  const cancelled = controller.status()
  assert.equal(cancelled.manualForever, false)
  assert.equal(cancelled.manualUntil, null)
  assert.equal(cancelled.state, 'holding')
  assert.equal(cancelled.holding, true)
  assert.equal(power.handles.length, 1)
  assert.equal(power.handles[0].expected, false, 'real work must keep the existing assertion')

  controller.update(IDLE)
  assert.equal(controller.status().state, 'releasing')
  await clock.advance(1000)
  assert.equal(controller.status().state, 'idle')
  assert.equal(power.handles[0].expected, true)
})
