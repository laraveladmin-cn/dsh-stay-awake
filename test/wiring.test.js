/**
 * Wiring tests for index.js: a fake Cordis context drives the real plugin
 * activation (event subscriptions, reconciliation, controller) with a fake
 * power backend and a deterministic clock.
 *
 * These cover the two data paths that pure unit tests cannot reach:
 * background jobs keeping the assertion after the agent idles (AC-2 logic) and
 * the manual-compaction bracket (AC-3 logic).
 */

import assert from 'node:assert/strict'
import test from 'node:test'

import { start } from '../index.js'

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
    clearTimeout: (id) => timers.delete(id),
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

function createFakeJobs() {
  let views = []
  const subscribers = []
  return {
    events: {
      subscribe(_filter, listener) {
        subscribers.push(listener)
        return () => {}
      },
    },
    list() {
      return views
    },
    set(next) {
      views = next
    },
    emit(event) {
      for (const listener of subscribers) listener(event)
    },
  }
}

function createFakeContext({ agents, jobs }) {
  const handlers = new Map()
  const disposers = []
  return {
    on(name, handler) {
      if (!handlers.has(name)) handlers.set(name, [])
      handlers.get(name).push(handler)
      return () => {}
    },
    effect(factory) {
      const dispose = factory()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
    get(name) {
      return name === 'jobs' ? jobs : undefined
    },
    inject() {},
    agents: {
      list: () => agents,
      turnBoundaryOf() {
        throw new Error('turnBoundaryOf is not used when status is present')
      },
    },
    emit(name, ...args) {
      for (const handler of handlers.get(name) ?? []) handler(...args)
    },
    dispose() {
      for (const dispose of disposers.reverse()) {
        try {
          dispose()
        } catch {
          // best effort
        }
      }
    },
  }
}

function createRig(overrides = {}) {
  const clock = createClock()
  const power = createFakePower()
  const jobs = createFakeJobs()
  const sound = { calls: [], play(kind) { sound.calls.push(kind); return true } }
  const agents = [{ id: 's1', status: 'idle' }]
  const ctx = createFakeContext({ agents, jobs })
  start(
    ctx,
    {
      releaseDelayMs: 1000,
      reconcileSeconds: 0,
      includeBackgroundJobs: true,
      includeMaintenance: true,
      soundMinSeconds: 0,
      ...overrides,
    },
    { power, sound, statePath: false, now: clock.now, setTimer: clock.setTimeout, clearTimer: clock.clearTimeout },
  )
  return { clock, power, jobs, agents, ctx, sound }
}

test('a running agent acquires one assertion', () => {
  const { power, agents, ctx } = createRig()
  agents[0].status = 'running'
  ctx.emit('agent/status', { agent: agents[0], status: 'running' })
  assert.equal(power.handles.length, 1)
})

test('a background job keeps the assertion after the agent idles', async () => {
  const { clock, power, jobs, agents, ctx } = createRig()
  agents[0].status = 'running'
  ctx.emit('agent/status', { agent: agents[0], status: 'running' })

  agents[0].status = 'idle'
  ctx.emit('agent/status', { agent: agents[0], status: 'idle' })
  jobs.set([{ id: 'j1', status: 'running' }])
  jobs.emit({ type: 'registered', job: { id: 'j1', status: 'running' } })

  await clock.advance(10_000)
  assert.equal(power.handles.length, 1)
  assert.equal(power.handles[0].expected, false)
})

test('job settlement releases after the debounce window', async () => {
  const { clock, power, jobs } = createRig()
  jobs.set([{ id: 'j1', status: 'running' }])
  jobs.emit({ type: 'registered', job: { id: 'j1', status: 'running' } })
  assert.equal(power.handles.length, 1)

  jobs.set([])
  jobs.emit({ type: 'settled', job: { id: 'j1', status: 'completed' } })
  await clock.advance(1000)
  assert.equal(power.handles[0].expected, true)
})

test('a maintenance bracket holds while the agent reports idle', async () => {
  const { clock, power, ctx } = createRig()
  const session = { id: 's1' }

  ctx.emit('session/event', session, { type: 'compaction/start', data: { compactionId: 'c1', turn: null } })
  assert.equal(power.handles.length, 1)

  await clock.advance(5000)
  assert.equal(power.handles[0].expected, false)

  ctx.emit('session/event', session, { type: 'compaction/end', data: { compactionId: 'c1' } })
  await clock.advance(1000)
  assert.equal(power.handles[0].expected, true)
})

test('a disposed agent drops its source', async () => {
  const { clock, power, agents, ctx } = createRig()
  agents[0].status = 'running'
  ctx.emit('agent/status', { agent: agents[0], status: 'running' })
  ctx.emit('agent/disposed', { agent: agents[0] })
  await clock.advance(1000)
  assert.equal(power.handles[0].expected, true)
})

test('reconcile adopts an agent that was already running at load', () => {
  const clock = createClock()
  const power = createFakePower()
  const jobs = createFakeJobs()
  const agents = [{ id: 's-running', status: 'running' }]
  const ctx = createFakeContext({ agents, jobs })
  start(
    ctx,
    { releaseDelayMs: 0, reconcileSeconds: 0 },
    { power, statePath: false, now: clock.now, setTimer: clock.setTimeout, clearTimer: clock.clearTimeout },
  )
  assert.equal(power.handles.length, 1)
})

test('a disabled plugin never acquires', () => {
  const clock = createClock()
  const power = createFakePower()
  const jobs = createFakeJobs()
  const agents = [{ id: 's1', status: 'running' }]
  const ctx = createFakeContext({ agents, jobs })
  start(
    ctx,
    { enabled: false, reconcileSeconds: 0 },
    { power, statePath: false, now: clock.now, setTimer: clock.setTimeout, clearTimer: clock.clearTimeout },
  )
  assert.equal(power.handles.length, 0)
})

test('rapid start/stop flapping never creates a second assertion', async () => {
  const { clock, power, agents, ctx } = createRig()
  for (let i = 0; i < 20; i += 1) {
    agents[0].status = 'running'
    ctx.emit('agent/status', { agent: agents[0], status: 'running' })
    agents[0].status = 'idle'
    ctx.emit('agent/status', { agent: agents[0], status: 'idle' })
    await clock.advance(10)
  }
  assert.equal(power.handles.length, 1)

  await clock.advance(2000)
  assert.equal(power.handles[0].expected, true)
})

test('an unsupported platform degrades to a no-op instead of crashing', () => {
  const clock = createClock()
  const power = createFakePower()
  const jobs = createFakeJobs()
  const agents = [{ id: 's1', status: 'running' }]
  const ctx = createFakeContext({ agents, jobs })
  start(
    ctx,
    { reconcileSeconds: 0, releaseDelayMs: 0 },
    { power, platform: 'aix', statePath: false, now: clock.now, setTimer: clock.setTimeout, clearTimer: clock.clearTimeout },
  )
  // No backend on this platform: nothing is acquired, nothing throws.
  assert.equal(power.handles.length, 0)
})

test('a user-initiated work segment rings exactly once', () => {
  const { agents, ctx, sound } = createRig()
  const session = { id: 's1' }
  ctx.emit('session/event', session, { type: 'user/message', data: {} })
  agents[0].status = 'running'
  ctx.emit('agent/status', { agent: agents[0], status: 'running' })
  agents[0].status = 'idle'
  ctx.emit('agent/status', { agent: agents[0], status: 'idle' })
  assert.deepEqual(sound.calls, ['success'])
})

test('an autonomous segment stays silent', () => {
  const { agents, ctx, sound } = createRig()
  agents[0].status = 'running'
  ctx.emit('agent/status', { agent: agents[0], status: 'running' })
  agents[0].status = 'idle'
  ctx.emit('agent/status', { agent: agents[0], status: 'idle' })
  assert.deepEqual(sound.calls, [])
})

test('a failed turn rings the error sound', () => {
  const { agents, ctx, sound } = createRig()
  const session = { id: 's1' }
  ctx.emit('session/event', session, { type: 'user/message', data: {} })
  agents[0].status = 'running'
  ctx.emit('agent/status', { agent: agents[0], status: 'running' })
  ctx.emit('session/event', session, { type: 'turn/end', data: { turn: 1, reason: { kind: 'error', error: {} } } })
  agents[0].status = 'idle'
  ctx.emit('agent/status', { agent: agents[0], status: 'idle' })
  assert.deepEqual(sound.calls, ['error'])
})

test('a subagent failure never turns a successful parent into a failure cue', () => {
  const { agents, ctx, sound } = createRig()
  const main = { id: 's1' }
  const child = { id: 's2', header: { parentSession: 's1' } }
  ctx.emit('session/event', main, { type: 'user/message', data: {} })
  agents[0].status = 'running'
  ctx.emit('agent/status', { agent: agents[0], status: 'running' })
  // The parent finished its turn and drained its child: a routine child abort.
  ctx.emit('session/event', child, { type: 'user/message', data: {} })
  ctx.emit('session/event', child, { type: 'turn/end', data: { turn: 1, reason: { kind: 'aborted', reason: { kind: 'parent' } } } })
  ctx.emit('session/event', main, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })
  agents[0].status = 'idle'
  ctx.emit('agent/status', { agent: agents[0], status: 'idle' })
  assert.deepEqual(sound.calls, ['success'])
})

test('internal endings without a failure row do not ring the failure cue', () => {
  for (const reason of [
    { kind: 'blocked' },
    { kind: 'aborted', reason: { kind: 'user' } },
    { kind: 'interrupted' },
    { kind: 'max-tokens' },
    { kind: 'forked' },
  ]) {
    const { agents, ctx, sound } = createRig()
    const session = { id: 's1' }
    ctx.emit('session/event', session, { type: 'user/message', data: {} })
    agents[0].status = 'running'
    ctx.emit('agent/status', { agent: agents[0], status: 'running' })
    ctx.emit('session/event', session, { type: 'turn/end', data: { turn: 1, reason } })
    agents[0].status = 'idle'
    ctx.emit('agent/status', { agent: agents[0], status: 'idle' })
    assert.deepEqual(sound.calls, ['success'], JSON.stringify(reason))
  }
})

test('the last ordinary turn decides the cue', () => {
  {
    const { agents, ctx, sound } = createRig()
    const session = { id: 's1' }
    ctx.emit('session/event', session, { type: 'user/message', data: {} })
    agents[0].status = 'running'
    ctx.emit('agent/status', { agent: agents[0], status: 'running' })
    ctx.emit('session/event', session, { type: 'turn/end', data: { turn: 1, reason: { kind: 'error', error: { code: 'TRANSPORT' } } } })
    ctx.emit('session/event', session, { type: 'turn/end', data: { turn: 2, reason: { kind: 'completed' } } })
    agents[0].status = 'idle'
    ctx.emit('agent/status', { agent: agents[0], status: 'idle' })
    assert.deepEqual(sound.calls, ['success'], 'a retried success replaces the earlier failure')
  }
  {
    const { agents, ctx, sound } = createRig()
    const session = { id: 's1' }
    ctx.emit('session/event', session, { type: 'user/message', data: {} })
    agents[0].status = 'running'
    ctx.emit('agent/status', { agent: agents[0], status: 'running' })
    ctx.emit('session/event', session, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })
    ctx.emit('session/event', session, { type: 'turn/end', data: { turn: 2, reason: { kind: 'error', error: {} } } })
    agents[0].status = 'idle'
    ctx.emit('agent/status', { agent: agents[0], status: 'idle' })
    assert.deepEqual(sound.calls, ['error'], 'a failure after the last success is the cue')
  }
})

test('a subagent prompt is not a user task', () => {
  const { agents, ctx, sound } = createRig()
  const child = { id: 's2', header: { parentSession: 's1' } }
  ctx.emit('session/event', child, { type: 'user/message', data: {} })
  agents[0].status = 'running'
  ctx.emit('agent/status', { agent: agents[0], status: 'running' })
  agents[0].status = 'idle'
  ctx.emit('agent/status', { agent: agents[0], status: 'idle' })
  assert.deepEqual(sound.calls, [], 'soundOnlyUserTasks ignores subagent prompts')
})

test('a disabled sound switch stays silent', () => {
  const { agents, ctx, sound } = createRig({ sound: false })
  const session = { id: 's1' }
  ctx.emit('session/event', session, { type: 'user/message', data: {} })
  agents[0].status = 'running'
  ctx.emit('agent/status', { agent: agents[0], status: 'running' })
  agents[0].status = 'idle'
  ctx.emit('agent/status', { agent: agents[0], status: 'idle' })
  assert.deepEqual(sound.calls, [])
})

test('a segment shorter than soundMinSeconds stays silent', async () => {
  const { clock, agents, ctx, sound } = createRig({ soundMinSeconds: 20 })
  const session = { id: 's1' }
  ctx.emit('session/event', session, { type: 'user/message', data: {} })
  agents[0].status = 'running'
  ctx.emit('agent/status', { agent: agents[0], status: 'running' })
  await clock.advance(5_000)
  agents[0].status = 'idle'
  ctx.emit('agent/status', { agent: agents[0], status: 'idle' })
  assert.deepEqual(sound.calls, [])
})

test('a question or approval request rings the distinct question cue once', () => {
  const { ctx, sound } = createRig()
  let answered = 0
  const next = () => {
    answered += 1
    return Promise.resolve('answered')
  }
  ctx.emit('user-questions/request', { questions: [] }, next)
  ctx.emit('approval/request', { tool: 'bash' }, next)
  assert.deepEqual(sound.calls, ['question', 'question'])
  assert.equal(answered, 2, 'the waterfall must continue untouched')
})

test('the question cue repeats until the question is answered', async () => {
  const { ctx, sound } = createRig({ questionRepeatSeconds: 0.02 })
  let release
  const pending = new Promise((resolve) => {
    release = resolve
  })
  ctx.emit('user-questions/request', {}, () => pending)
  await new Promise((resolve) => setTimeout(resolve, 90))
  const whilePending = sound.calls.length
  assert.ok(whilePending >= 3, `expected repeated cues while unanswered, got ${whilePending}`)
  release('answered')
  await new Promise((resolve) => setTimeout(resolve, 40))
  const afterAnswer = sound.calls.length
  await new Promise((resolve) => setTimeout(resolve, 80))
  assert.equal(sound.calls.length, afterAnswer, 'the reminder stops once answered')
})

test('the question cue follows the sound switch and never breaks the waterfall', () => {
  const { ctx, sound } = createRig({ sound: false })
  let answered = 0
  const next = () => {
    answered += 1
  }
  ctx.emit('user-questions/request', {}, next)
  assert.deepEqual(sound.calls, [])
  assert.equal(answered, 1)
})
