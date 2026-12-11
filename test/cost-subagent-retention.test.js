import assert from 'node:assert/strict'
import test from 'node:test'

import { start } from '../index.js'

function fakePower() {
  return {
    start: () => ({ launch: { kind: 'fake' }, exited: Promise.resolve(), expected: false }),
    stop: () => Promise.resolve(),
  }
}

function fakeCtx({ agents, register }) {
  const handlers = new Map()
  return {
    on(name, handler) {
      if (!handlers.has(name)) handlers.set(name, [])
      handlers.get(name).push(handler)
      return () => {}
    },
    effect(factory) {
      const dispose = factory()
      return typeof dispose === 'function' ? dispose : undefined
    },
    get(name) {
      if (name === 'sessionProjections') return { register }
      return undefined
    },
    inject() {},
    agents: {
      list: () => agents,
      get: (id) => agents.find((agent) => agent.id === id),
      turnBoundaryOf() { throw new Error('not used') },
    },
    emit(name, ...args) {
      for (const handler of handlers.get(name) ?? []) handler(...args)
    },
  }
}

function childFacts() {
  return {
    turns: [{
      turn: 1,
      attempts: [{
        at: Date.parse('2026-12-07T00:10:00+08:00'),
        provider: 'deepseek',
        model: 'deepseek-flash',
        kind: 'message',
        tokens: { miss: 1_000_000, hit: 0, write: 0, out: 0, reasoning: 0 },
      }],
    }],
    maintenance: [],
  }
}

test('a team child cost does not vanish when its agent is disposed', async () => {
  const parent = { id: 's1', header: {} }
  const child = { id: 'child-1', header: { parentSession: 's1' } }
  const agents = [
    { id: 's1', status: 'idle', session: parent },
    { id: 'child-1', status: 'running', session: child },
  ]
  let live = true
  let projection = null
  const handle = {
    stateOf(session) {
      if (session?.id === child.id && live) return childFacts()
      throw new Error('child projection gone')
    },
    dispose() {},
  }
  const ctx = fakeCtx({ agents, register: (definition) => { projection = definition; return Promise.resolve(handle) } })
  start(ctx, { cost: { enabled: true } }, {
    power: fakePower(),
    sound: { play: () => true },
    statePath: false,
    now: () => 0,
    catalogLoader: async () => ({ ok: false }),
    setTimer: () => 0,
    clearTimer: () => {},
    autoRefresh: false,
  })
  await Promise.resolve()
  await Promise.resolve()

  const state = projection.init({ id: parent.id }, 0)
  const first = projection.wire.view(state)
  assert.ok(first.totals.cost.cny > 0, 'the live team child cost is included')
  const before = first.totals.cost.cny

  live = false
  agents.splice(1, 1)
  ctx.emit('agent/disposed', { agent: { id: child.id, session: child } })

  const after = projection.wire.view(state)
  assert.equal(after.totals.cost.cny, before, 'the settled child cost is retained after disposal')
})
