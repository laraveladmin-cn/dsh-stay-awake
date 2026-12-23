import assert from 'node:assert/strict'
import { test } from 'node:test'

import { start } from '../index.js'

/**
 * Per-session completion cues (`soundPerSession`).
 *
 * The default mode still rings once when the whole work segment drains. With
 * the switch on, each ordinary session is decided on its own: its own agent,
 * owned background jobs and subagent tree must be idle, and a goal only sounds
 * when its durable phase leaves `active` — not on every goal round and not on
 * a transient driver disarm while the goal is still active.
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

function createJobs() {
  const items = new Map()
  let listener = null
  const jobs = {
    events: {
      subscribe(_filter, callback) {
        listener = callback
        return () => { if (listener === callback) listener = null }
      },
    },
    list(owner) {
      const all = [...items.values()]
      return owner === undefined ? all : all.filter((job) => job.owner === owner)
    },
    emit(event) {
      if (event.type === 'settled' || event.type === 'removed') items.delete(event.job.id)
      else items.set(event.job.id, event.job)
      listener?.(event)
    },
    register(job) {
      const view = { status: 'running', ...job }
      jobs.emit({ type: 'registered', job: view })
      return view
    },
    settle(id, status = 'completed') {
      const previous = items.get(id)
      if (previous === undefined) throw new Error(`unknown job ${id}`)
      jobs.emit({ type: 'settled', job: { ...previous, status } })
    },
  }
  return jobs
}

function createRig(overrides = {}, { agents: extraAgents = [] } = {}) {
  const clock = createClock()
  const sound = { calls: [], play(kind) { sound.calls.push(kind); return true } }
  const jobs = createJobs()
  const agents = [
    { id: 's1', status: 'idle', session: { id: 's1' } },
    { id: 's2', status: 'idle', session: { id: 's2' } },
    ...extraAgents,
  ]
  const goalViews = new Map()
  const goals = {
    get(agent) { return goalViews.get(agent.id) },
    resume() {},
  }
  const sessionController = {
    async state({ sessionId }) {
      return { cursor: 0, active: true, running: true, queue: null, pendingInput: [] }
    },
  }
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
    agents: {
      list: () => agents,
      get: (id) => agents.find((agent) => agent.id === id),
      turnBoundaryOf() { throw new Error('unused; status is present') },
    },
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
      questionPollMs: 3_600_000,
      soundMinSeconds: 0,
      ...overrides,
    },
    {
      power: { start: () => ({ launch: { kind: 'fake' }, exited: new Promise(() => {}) }), stop: () => Promise.resolve() },
      sound,
      statePath: false,
      now: clock.now,
      setTimer: clock.setTimeout,
      clearTimer: clock.clearTimeout,
    },
  )

  const agent = (id) => {
    const found = agents.find((entry) => entry.id === id)
    if (found === undefined) throw new Error(`unknown agent ${id}`)
    return found
  }
  const emitSession = (id, event) => {
    const found = agent(id)
    ctx.emit('session/event', found.session, event)
  }
  const setStatus = (id, status) => {
    const found = agent(id)
    found.status = status
    ctx.emit('agent/status', { agent: found, status })
  }
  const begin = (id, { user = true, turn = 1, running = true } = {}) => {
    if (user) emitSession(id, { type: 'user/message', data: {} })
    emitSession(id, { type: 'turn/start', data: { turn } })
    if (running) setStatus(id, 'running')
  }
  const end = (id, { kind = 'completed', turn = 1, idle = true } = {}) => {
    emitSession(id, { type: 'turn/end', data: { turn, reason: { kind } } })
    if (idle) setStatus(id, 'idle')
  }
  const beginGoal = (id) => {
    goalViews.set(id, { phase: 'active', activation: 'armed' })
    emitSession(id, { type: 'goal/change', data: { goal: { phase: 'active' } } })
    ctx.emit('goal/activation-changed', { sessionId: id, goal: { id: 'g1', revision: 1, activation: 'armed' } })
  }
  const finishGoal = (id, phase = 'complete') => {
    const view = goalViews.get(id) ?? { activation: 'disarmed' }
    goalViews.set(id, { ...view, phase, activation: 'disarmed' })
    emitSession(id, { type: 'goal/change', data: { goal: { phase } } })
    ctx.emit('goal/activation-changed', { sessionId: id, goal: { id: 'g1', revision: 2, activation: 'disarmed' } })
  }
  const disarmGoal = (id) => {
    const view = goalViews.get(id)
    if (view !== undefined) view.activation = 'disarmed'
    ctx.emit('goal/activation-changed', { sessionId: id, goal: { id: 'g1', revision: 2, activation: 'disarmed' } })
  }
  return {
    clock, sound, jobs, agents, goalViews, ctx,
    agent, emitSession, setStatus, begin, end, beginGoal, finishGoal, disarmGoal,
  }
}

test('default: two concurrent sessions still ring once when all work ends', async () => {
  const rig = createRig()
  rig.begin('s1')
  rig.begin('s2')
  rig.end('s1')
  assert.deepEqual(rig.sound.calls, [], 'nothing rings while the other session is still running')
  rig.end('s2')
  assert.deepEqual(rig.sound.calls, ['success'])
  await rig.clock.advance(2_000)
  assert.deepEqual(rig.sound.calls, ['success'], 'no duplicate fallback ring at the end')
})

test('soundPerSession: each session rings when its own task finishes', async () => {
  const rig = createRig({ soundPerSession: true })
  rig.begin('s1')
  rig.begin('s2')
  rig.end('s1')
  assert.deepEqual(rig.sound.calls, ['success'], 'the finished session does not wait for the other one')
  rig.end('s2')
  assert.deepEqual(rig.sound.calls, ['success', 'success'], 'the last session gets exactly one cue too')
  await rig.clock.advance(2_000)
  assert.deepEqual(rig.sound.calls, ['success', 'success'], 'legacy fallback must not double-ring')
})

test('soundPerSession: the failure cue belongs to the session that failed', async () => {
  const rig = createRig({ soundPerSession: true })
  rig.begin('s1')
  rig.begin('s2')
  rig.end('s1', { kind: 'error' })
  assert.deepEqual(rig.sound.calls, ['error'])
  rig.end('s2', { kind: 'completed' })
  assert.deepEqual(rig.sound.calls, ['error', 'success'])
})

test('soundPerSession: a silent ending produces no cue and does not block the next session', async () => {
  const rig = createRig({ soundPerSession: true })
  rig.begin('s1')
  rig.begin('s2')
  rig.end('s1', { kind: 'aborted' })
  assert.deepEqual(rig.sound.calls, [])
  rig.end('s2')
  assert.deepEqual(rig.sound.calls, ['success'])
})

test('soundPerSession: a goal stays silent through every round and rings once when it truly ends', async () => {
  const rig = createRig({ soundPerSession: true })
  rig.begin('s2')
  rig.beginGoal('s1')
  for (let turn = 1; turn <= 3; turn += 1) {
    rig.begin('s1', { user: false, turn })
    rig.end('s1', { turn })
    assert.deepEqual(rig.sound.calls, [], `goal round ${turn} must stay silent`)
  }
  rig.finishGoal('s1')
  assert.deepEqual(rig.sound.calls, ['success'], 'the completed goal gets its cue while s2 still runs')
  rig.end('s2')
  assert.deepEqual(rig.sound.calls, ['success', 'success'])
})

test('soundPerSession: a driver disarm while the goal is still active is not a finished goal', async () => {
  const rig = createRig({ soundPerSession: true })
  rig.begin('s2')
  rig.beginGoal('s1')
  rig.begin('s1', { user: false, turn: 1 })
  rig.end('s1', { turn: 1 })
  rig.disarmGoal('s1')
  assert.deepEqual(rig.sound.calls, [], 'the durable goal is still active')
  // Auto-resume arms it again; another round and the real completion must ring once.
  rig.begin('s1', { user: false, turn: 2 })
  rig.end('s1', { turn: 2 })
  assert.deepEqual(rig.sound.calls, [])
  rig.finishGoal('s1')
  assert.deepEqual(rig.sound.calls, ['success'])
  rig.end('s2')
  assert.deepEqual(rig.sound.calls, ['success', 'success'])
})

test('soundPerSession: an owned background job delays only that session\'s cue', async () => {
  const rig = createRig({ soundPerSession: true })
  rig.begin('s1')
  rig.begin('s2')
  rig.jobs.register({ id: 'j1', owner: 's1', status: 'running' })
  rig.end('s1')
  assert.deepEqual(rig.sound.calls, [], 'the session still owns a running job')
  rig.jobs.settle('j1')
  assert.deepEqual(rig.sound.calls, ['success'], 'the owning session rings when its job settles')
  rig.end('s2')
  assert.deepEqual(rig.sound.calls, ['success', 'success'])
})

test('soundPerSession: subagents do not ring on their own and keep their parent task open', async () => {
  const child = { id: 'c1', status: 'idle', session: { id: 'c1', header: { parentSession: 's1' } } }
  const rig = createRig({ soundPerSession: true }, { agents: [child] })
  rig.begin('s1')
  rig.begin('s2')
  rig.ctx.emit('agent/created', { agent: child })
  rig.begin('c1', { user: false, turn: 1 })
  rig.end('s1')
  assert.deepEqual(rig.sound.calls, [], 'the parent is still waiting on its subagent tree')
  rig.end('c1', { kind: 'error', turn: 1 })
  assert.deepEqual(rig.sound.calls, ['success'], 'the child error is not a top-level cue and does not poison the parent')
  rig.end('s2')
  assert.deepEqual(rig.sound.calls, ['success', 'success'])
})

test('soundPerSession: soundMinSeconds uses the session task duration, not the whole segment', async () => {
  const rig = createRig({ soundPerSession: true, soundMinSeconds: 20 })
  rig.begin('s1')
  rig.begin('s2')
  await rig.clock.advance(5_000)
  rig.end('s1')
  assert.deepEqual(rig.sound.calls, [], 's1 finished in 5s, below the threshold')
  await rig.clock.advance(20_000)
  rig.end('s2')
  assert.deepEqual(rig.sound.calls, ['success'], 's2 ran for 25s and rings despite the shared segment being longer')
})

test('soundPerSession: soundOnError false still uses the success cue for an error', async () => {
  const rig = createRig({ soundPerSession: true, soundOnError: false })
  rig.begin('s1')
  rig.begin('s2')
  rig.end('s1', { kind: 'error' })
  rig.end('s2', { kind: 'error' })
  assert.deepEqual(rig.sound.calls, ['success', 'success'])
})

test('soundPerSession: the master sound and enabled switches still gate every session cue', async () => {
  for (const overrides of [{ sound: false }, { enabled: false }]) {
    const rig = createRig({ soundPerSession: true, ...overrides })
    rig.begin('s1')
    rig.begin('s2')
    rig.end('s1')
    rig.end('s2')
    assert.deepEqual(rig.sound.calls, [], JSON.stringify(overrides))
  }
})
