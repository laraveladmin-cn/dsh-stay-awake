import assert from 'node:assert/strict'
import { test } from 'node:test'

import { start } from '../index.js'

/**
 * Reproduction for the reported loop of completion chimes while a goal ran.
 *
 * The realistic rig: the host owns a live goal service. The plugin asks it
 * whether the session's goal is active (`isGoalActive`), and it also receives
 * the session's `goal/change` events. Whether `goal/activation-changed` is
 * ever emitted is an implementation detail of the host — the plugin must not
 * depend on it to know a goal is running.
 */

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

function createGoalRig({ emitActivationChanged = false } = {}) {
  const clock = createClock()
  const sound = { calls: [], play(kind) { sound.calls.push(kind); return true } }
  const agents = [{ id: 's1', status: 'idle', session: { id: 's1' } }]
  const jobs = { events: { subscribe: () => () => {} }, list: () => [], emit: () => {} }
  const pending = new Map()
  const sessionController = {
    pending,
    async state({ sessionId }) {
      return { cursor: 0, active: true, running: true, queue: null, pendingInput: pending.get(sessionId) ?? [] }
    },
  }
  // The host's goal service: this session has an active goal.
  const goalView = { phase: 'active' }
  const goals = { get: () => goalView, resume: () => {} }
  const handlers = new Map()
  const disposers = []
  const ctx = {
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
    agents: { list: () => agents, turnBoundaryOf() { throw new Error('unused') } },
    emit(name, ...args) {
      for (const handler of handlers.get(name) ?? []) handler(...args)
    },
    dispose() {
      for (const dispose of disposers.reverse()) {
        try { dispose() } catch { /* best effort */ }
      }
    },
  }
  start(
    ctx,
    {
      releaseDelayMs: 1000,
      reconcileSeconds: 0,
      includeBackgroundJobs: true,
      includeMaintenance: true,
      soundMinSeconds: 0,
      questionPollMs: 250,
    },
    { power: { start: () => ({ launch: { kind: 'fake' }, exited: new Promise(() => {}) }), stop: () => Promise.resolve() }, sound, statePath: false, now: clock.now, setTimer: clock.setTimeout, clearTimer: clock.clearTimeout },
  )
  if (emitActivationChanged) {
    ctx.emit('goal/activation-changed', { sessionId: 's1', goal: { id: 'g1', revision: 1, activation: 'armed' } })
  }
  return { clock, agents, ctx, sound }
}

/** One autonomous goal round: the agent runs a turn and goes idle again. */
function runGoalRound(rig, turn) {
  const session = { id: 's1' }
  rig.agents[0].status = 'running'
  rig.ctx.emit('agent/status', { agent: rig.agents[0], status: 'running' })
  rig.ctx.emit('session/event', session, { type: 'turn/end', data: { turn, reason: { kind: 'completed' } } })
  rig.agents[0].status = 'idle'
  rig.ctx.emit('agent/status', { agent: rig.agents[0], status: 'idle' })
}

function runFourRounds(rig) {
  for (let turn = 1; turn <= 4; turn += 1) {
    rig.ctx.emit('session/event', { id: 's1' }, { type: 'turn/start', data: { turn } })
    runGoalRound(rig, turn)
  }
}

test('a goal driven by the goal service keeps all of its rounds silent', async () => {
  // No `goal/activation-changed` is emitted here: the goal service reports the
  // active goal, and the session reports `goal/change`.
  const rig = createGoalRig()
  for (let turn = 1; turn <= 4; turn += 1) {
    rig.ctx.emit('session/event', { id: 's1' }, { type: 'goal/change', data: { goal: { phase: 'active' } } })
    rig.ctx.emit('session/event', { id: 's1' }, { type: 'turn/start', data: { turn } })
    runGoalRound(rig, turn)
  }
  await rig.clock.advance(2_000)
  assert.deepEqual(rig.sound.calls, [], 'a running goal must not ring on every round')
})

test('sanity: the same rounds are silent when goal/activation-changed is emitted', async () => {
  // This is what the existing tests exercise. It passes, which is exactly why
  // the loop was not caught: the gate only knows about this event.
  const rig = createGoalRig({ emitActivationChanged: true })
  runFourRounds(rig)
  await rig.clock.advance(2_000)
  assert.deepEqual(rig.sound.calls, [])
})

test('a finished goal must not silence every later turn in the session', async () => {
  // Regression: `goalActiveSessions` was a latch. `isGoalActive` consulted the
  // set BEFORE the live goal service, and the disarm branch cleared only
  // `goalSessions` — so a session that once ran a goal stayed "goal running"
  // forever. Every later completion cue was swallowed and the plugin simply
  // looked mute, with no error anywhere.
  const rig = createGoalRig({ emitActivationChanged: true })

  // 1) The goal runs — its rounds stay silent (intended).
  for (let turn = 1; turn <= 2; turn += 1) {
    rig.ctx.emit('session/event', { id: 's1' }, { type: 'goal/change', data: { goal: { phase: 'active' } } })
    rig.ctx.emit('session/event', { id: 's1' }, { type: 'turn/start', data: { turn } })
    runGoalRound(rig, turn)
  }
  await rig.clock.advance(2_000)
  assert.deepEqual(rig.sound.calls, [], 'goal rounds stay silent')

  // 2) The goal finishes and the traffic control disarms.
  rig.ctx.emit('session/event', { id: 's1' }, { type: 'goal/change', data: { goal: { phase: 'complete' } } })
  rig.ctx.emit('goal/activation-changed', { sessionId: 's1', goal: { id: 'g1', revision: 2, activation: 'disarmed' } })
  await rig.clock.advance(2_000)
  const afterGoal = rig.sound.calls.length

  // 3) An ordinary user turn in the SAME session must ring again.
  rig.agents[0].status = 'running'
  rig.ctx.emit('agent/status', { agent: rig.agents[0], status: 'running' })
  rig.ctx.emit('session/event', { id: 's1' }, { type: 'user/message', data: { text: 'next task' } })
  rig.ctx.emit('session/event', { id: 's1' }, { type: 'turn/end', data: { turn: 3, reason: { kind: 'completed' } } })
  rig.agents[0].status = 'idle'
  rig.ctx.emit('agent/status', { agent: rig.agents[0], status: 'idle' })
  await rig.clock.advance(2_000)

  assert.ok(rig.sound.calls.length > afterGoal, 'an ordinary turn after a finished goal must ring')
  assert.equal(rig.sound.calls.at(-1), 'success')
})

test('a goal that is still active after a disarm stays silent', async () => {
  // The other direction: a network-driven disarm leaves the durable goal active.
  // Dropping the cache must not start ringing mid-goal — the live service is
  // re-asked and still reports `active`.
  const rig = createGoalRig({ emitActivationChanged: true })
  rig.ctx.emit('session/event', { id: 's1' }, { type: 'goal/change', data: { goal: { phase: 'active' } } })
  rig.ctx.emit('session/event', { id: 's1' }, { type: 'turn/start', data: { turn: 1 } })
  runGoalRound(rig, 1)
  await rig.clock.advance(2_000)
  const before = rig.sound.calls.length

  // Disarm the driver; the goal service still says active. The disarm itself is
  // allowed to ring ONCE (`goalJustFinished`), but the rounds after that must go
  // quiet again — the goal never finished, only its driver hiccuped.
  rig.ctx.emit('goal/activation-changed', { sessionId: 's1', goal: { id: 'g1', revision: 2, activation: 'disarmed' } })
  await rig.clock.advance(2_000)
  rig.ctx.emit('session/event', { id: 's1' }, { type: 'turn/start', data: { turn: 2 } })
  runGoalRound(rig, 2)
  await rig.clock.advance(2_000)
  const afterDisarm = rig.sound.calls.length
  assert.ok(afterDisarm - before <= 1, 'the disarm may ring at most once')

  // A later round in the still-active goal is silent again.
  rig.ctx.emit('session/event', { id: 's1' }, { type: 'turn/start', data: { turn: 3 } })
  runGoalRound(rig, 3)
  await rig.clock.advance(2_000)
  assert.equal(rig.sound.calls.length, afterDisarm, 'a still-active goal keeps later rounds silent')
})
