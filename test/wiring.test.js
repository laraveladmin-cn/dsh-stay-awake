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

function createFakeSessionController() {
  const pending = new Map()
  const prompts = []
  return {
    pending,
    prompts,
    async prompt(request, signal) {
      prompts.push({ request, signal })
      return { accepted: true }
    },
    async state({ sessionId }, signal) {
      if (signal === undefined) throw new TypeError('state requires an AbortSignal')
      return {
        cursor: 0,
        active: true,
        running: true,
        queue: null,
        pendingInput: pending.get(sessionId) ?? [],
      }
    },
  }
}

function createFakeContext({ agents, jobs, sessionController, goals }) {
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
      if (name === 'jobs') return jobs
      if (name === 'sessionController') return sessionController
      if (name === 'goals') return goals
      return undefined
    },
    inject() {},
    agents: {
      list: () => agents,
      get: (id) => agents.find((agent) => agent.id === id),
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

function createRig(overrides = {}, deps = {}, extras = {}) {
  const clock = createClock()
  const power = createFakePower()
  const jobs = createFakeJobs()
  const sessionController = createFakeSessionController()
  const sound = { calls: [], play(kind) { sound.calls.push(kind); return true } }
  const agents = [{ id: 's1', status: 'idle', session: { id: 's1' } }]
  const ctx = createFakeContext({ agents, jobs, sessionController, ...extras })
  start(
    ctx,
    {
      releaseDelayMs: 1000,
      reconcileSeconds: 0,
      includeBackgroundJobs: true,
      includeMaintenance: true,
      soundMinSeconds: 0,
      questionPollMs: 250,
      ...overrides,
    },
    { power, sound, statePath: false, now: clock.now, setTimer: clock.setTimeout, clearTimer: clock.clearTimeout, ...deps },
  )
  return { clock, power, jobs, agents, ctx, sound, sessionController }
}

test('a failed background-job turn is continued after reconnect with a non-empty prompt', async () => {
  const { clock, ctx, sessionController } = createRig(
    { autoResume: true },
    { autoResumeProbe: async () => true, autoResumePollMs: 5 },
  )
  const session = { id: 's1', header: {} }
  ctx.emit('session/event', session, { type: 'turn/start', seq: 1, data: { turn: 1 } })
  ctx.emit('session/event', session, {
    type: 'user/message',
    seq: 2,
    surfaceOp: 'append',
    data: {
      source: { kind: 'tool-jobs', form: 'notice', summary: 'bash finished' },
      content: [{ type: 'text', text: 'background job bash-1 finished' }],
    },
  })
  ctx.emit('session/event', session, { type: 'assistant/attempt', seq: 3, data: { turn: 1, step: 1, stream: [] } })
  ctx.emit('session/event', session, {
    type: 'turn/end',
    seq: 4,
    data: { turn: 1, reason: { kind: 'error', error: { code: 'TRANSPORT', message: 'connection lost' } } },
  })
  await clock.advance(15_000)
  for (let i = 0; i < 100 && sessionController.prompts.length === 0; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  assert.equal(sessionController.prompts.length, 1)
  const { request, signal } = sessionController.prompts[0]
  assert.equal(request.sessionId, 's1')
  assert.equal(request.mode, 'queue')
  assert.ok(typeof request.requestId === 'string' && request.requestId.length > 0)
  assert.ok(Array.isArray(request.content) && request.content.length > 0, 'the continuation prompt must be non-empty')
  assert.ok(request.content.some(block => block.type === 'text' && block.text.length > 0))
  assert.ok(signal instanceof AbortSignal)
  ctx.dispose()
})

test('a failed goal round is re-armed with the exact GoalRef after reconnecting', async () => {
  const goal = { id: 'g1', revision: 7, phase: 'active', activation: 'disarmed' }
  const resumptions = []
  const goals = {
    get: () => goal,
    resume(agent, ref) {
      // DSH 0.3 reads ref.id inside expectCurrent: a missing ref is a TypeError.
      if (ref === undefined || ref === null || ref.id !== 'g1' || ref.revision !== 7) {
        throw new TypeError("Cannot read properties of undefined (reading 'id')")
      }
      resumptions.push({ agent, ref })
      goal.activation = 'armed'
      return goal
    },
  }
  const { clock, ctx, sessionController } = createRig(
    { autoResume: true },
    { autoResumeProbe: async () => true, autoResumePollMs: 5 },
    { goals },
  )
  const session = { id: 's1', header: {} }
  ctx.emit('session/event', session, { type: 'turn/start', seq: 1, data: { turn: 1 } })
  ctx.emit('session/event', session, { type: 'assistant/attempt', seq: 2, data: { turn: 1, step: 1, stream: [] } })
  ctx.emit('session/event', session, {
    type: 'turn/end',
    seq: 3,
    data: { turn: 1, reason: { kind: 'error', error: { code: 'TRANSPORT', message: 'connection lost' } } },
  })
  await clock.advance(15_000)
  for (let i = 0; i < 100 && resumptions.length === 0; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  assert.equal(resumptions.length, 1, 'the goal must be re-armed, not abandoned')
  assert.deepEqual(resumptions[0].ref, { id: 'g1', revision: 7 }, 'resume must carry the current GoalRef')
  assert.equal(sessionController.prompts.length, 0, 'a disarmed goal is re-armed, not nudged with a prompt')
  ctx.dispose()
})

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

test('internal endings without a failure row stay silent', () => {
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
    assert.deepEqual(sound.calls, [], JSON.stringify(reason))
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

test('a missed activity edge still rings from the turn duration', async () => {
  const { clock, ctx, sound } = createRig({ soundMinSeconds: 0 })
  const session = { id: 's1' }
  ctx.emit('session/event', session, { type: 'user/message', data: {} })
  ctx.emit('session/event', session, { type: 'turn/start', data: { turn: 1 } })
  await clock.advance(5_000)
  ctx.emit('session/event', session, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })
  assert.deepEqual(sound.calls, [], 'the activity edge is what normally rings')
  await clock.advance(1_600)
  assert.deepEqual(sound.calls, ['success'])
})

test('the fallback uses the turn duration for soundMinSeconds', async () => {
  const { clock, ctx, sound } = createRig({ soundMinSeconds: 20 })
  const session = { id: 's1' }
  ctx.emit('session/event', session, { type: 'user/message', data: {} })
  ctx.emit('session/event', session, { type: 'turn/start', data: { turn: 1 } })
  await clock.advance(5_000)
  ctx.emit('session/event', session, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })
  await clock.advance(1_600)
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

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

test('a pending question or approval rings the distinct question cue once', async () => {
  const { sound, sessionController } = createRig()
  sessionController.pending.set('s1', ['question'])
  await wait(350)
  assert.deepEqual(sound.calls, ['question'])

  sessionController.pending.delete('s1')
  await wait(350)
  sessionController.pending.set('s1', ['approval'])
  await wait(350)
  assert.deepEqual(sound.calls, ['question', 'question'], 'the approval waits too')
})

test('a pending input in a subagent session rings as well', async () => {
  const { agents, sound, sessionController, ctx } = createRig()
  agents.push({ id: 's2', status: 'idle', session: { id: 's2' }, header: { parentSession: 's1' } })
  sessionController.pending.set('s2', ['question'])
  await wait(350)
  assert.deepEqual(sound.calls, ['question'])
  assert.ok(ctx)
})

test('the question cue repeats while input is still pending and stops when it clears', async () => {
  const { sound, sessionController } = createRig({ questionRepeatSeconds: 0.02 })
  sessionController.pending.set('s1', ['question'])
  await wait(420)
  const whilePending = sound.calls.length
  assert.ok(whilePending >= 3, `expected repeated cues while pending, got ${whilePending}`)
  sessionController.pending.delete('s1')
  await wait(320)
  const afterClear = sound.calls.length
  await wait(320)
  assert.equal(sound.calls.length, afterClear, 'the reminder stops once the state clears')
})

test('a goal keeps its stage completions silent', () => {
  const { agents, ctx, sound } = createRig()
  const session = { id: 's1' }
  ctx.emit('goal/activation-changed', { sessionId: 's1', goal: { id: 'g1', revision: 1, activation: 'armed' } })
  ctx.emit('session/event', session, { type: 'user/message', data: {} })
  agents[0].status = 'running'
  ctx.emit('agent/status', { agent: agents[0], status: 'running' })
  ctx.emit('session/event', session, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })
  agents[0].status = 'idle'
  ctx.emit('agent/status', { agent: agents[0], status: 'idle' })
  assert.deepEqual(sound.calls, [], 'an armed goal is not a finished task')
})

test('a disarmed goal rings once when its work ends', () => {
  const { agents, ctx, sound } = createRig()
  const session = { id: 's1' }
  ctx.emit('goal/activation-changed', { sessionId: 's1', goal: { id: 'g1', revision: 1, activation: 'armed' } })
  agents[0].status = 'running'
  ctx.emit('agent/status', { agent: agents[0], status: 'running' })
  ctx.emit('goal/activation-changed', { sessionId: 's1' })
  ctx.emit('session/event', session, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })
  agents[0].status = 'idle'
  ctx.emit('agent/status', { agent: agents[0], status: 'idle' })
  assert.deepEqual(sound.calls, ['success'], 'goal finished is heard exactly once')
})

test('a question raised mid-goal still rings', async () => {
  const { ctx, sound, sessionController } = createRig()
  ctx.emit('goal/activation-changed', { sessionId: 's1', goal: { id: 'g1', revision: 1, activation: 'armed' } })
  sessionController.pending.set('s1', ['question'])
  await wait(350)
  assert.deepEqual(sound.calls, ['question'])
})

test('a manually stopped turn ends the segment silently', () => {
  const { agents, ctx, sound } = createRig()
  const session = { id: 's1' }
  ctx.emit('session/event', session, { type: 'user/message', data: {} })
  agents[0].status = 'running'
  ctx.emit('agent/status', { agent: agents[0], status: 'running' })
  ctx.emit('session/event', session, { type: 'turn/end', data: { turn: 1, reason: { kind: 'aborted', reason: { kind: 'user' } } } })
  agents[0].status = 'idle'
  ctx.emit('agent/status', { agent: agents[0], status: 'idle' })
  assert.deepEqual(sound.calls, [], 'you stopped it, so nothing to announce')
})

test('the question cue follows the sound switch', async () => {
  const { sound, sessionController } = createRig({ sound: false })
  sessionController.pending.set('s1', ['question'])
  await wait(350)
  assert.deepEqual(sound.calls, [])
})
