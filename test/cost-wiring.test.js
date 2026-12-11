import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

import { start } from '../index.js'

function flush() {
  return new Promise((resolve) => setImmediate(resolve))
}

function fakeContext() {
  const registrations = new Map()
  const handlers = new Map()
  const effects = []
  const projectionService = {
    register(definition) {
      registrations.set(definition.key, definition)
      return Promise.resolve({
        stateOf: () => definition.init({ id: 's1' }, 0),
        readerFor: () => () => definition.init({ id: 's1' }, 0),
        dispose: async () => {},
      })
    },
  }
  const ctx = {
    on(name, handler) {
      if (!handlers.has(name)) handlers.set(name, [])
      handlers.get(name).push(handler)
      return () => {}
    },
    effect(factory) {
      const dispose = factory()
      if (typeof dispose === 'function') effects.push(dispose)
      return dispose
    },
    get(name) {
      if (name === 'sessionProjections') return projectionService
      if (name === 'sessionController') {
        return {
          async state() { return { pendingInput: [] } },
          async prompt() { return { ok: true } },
          refresh() {},
        }
      }
      return undefined
    },
    agents: {
      list: () => [{ id: 's1', status: 'idle', session: { id: 's1', header: {} } }],
      get: () => undefined,
      turnBoundaryOf() { return { openTurnStartSeq: null } },
    },
    inject() {},
    emit(name, ...args) { for (const handler of handlers.get(name) ?? []) handler(...args) },
    dispose() { for (const dispose of effects.reverse()) { try { dispose() } catch {} } },
  }
  return { ctx, registrations, handlers }
}

test('cost projection registers with the host projection registry', async () => {
  const { ctx, registrations } = fakeContext()
  start(ctx, { releaseDelayMs: 0, reconcileSeconds: 0, includeBackgroundJobs: false, sound: false }, {
    statePath: false,
    platform: 'darwin',
    now: () => Date.parse('2026-01-05T00:00:00Z'),
    autoRefresh: false,
    catalogLoader: async () => ({ ok: false }),
    power: { start: () => ({ launch: {}, exited: new Promise(() => {}) }), stop: async () => {} },
    sound: { play: () => true, status: () => null },
  })
  await flush()
  const definition = registrations.get('stayAwakeCost')
  assert.ok(definition)
  let state = definition.init({ id: 's1' }, 0)
  state = definition.apply(state, { type: 'step/start', seq: 0, time: Date.parse('2026-01-05T09:30:00+08:00'), data: { turn: 1, step: 1 } })
  state = definition.apply(state, { type: 'request/header', seq: 1, time: Date.parse('2026-01-05T09:30:00+08:00'), data: { header: { config: { provider: 'deepseek', model: 'deepseek-flash' } } } })
  state = definition.apply(state, { type: 'assistant/message', seq: 2, time: Date.parse('2026-01-05T09:31:00+08:00'), data: { turn: 1, step: 1, usage: { inputTokens: 1_000_000, outputTokens: 0 }, message: { id: 'message-wire', source: { provider: 'deepseek', model: 'deepseek-flash' } } } })
  state = definition.apply(state, { type: 'turn/end', seq: 3, time: Date.parse('2026-01-05T09:32:00+08:00'), data: { turn: 1, reason: { kind: 'completed' } } })
  const view = definition.wire.view(state)
  assert.equal(view.turns[0].cost.cny, 2)
  assert.equal(view.turns[0].messageId, 'message-wire')
  assert.equal(view.meta.subagentCoverage, 'full') // no subagents in this fixture
})

test('auto refresh checks the interval instead of hitting the network on every start', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsc-refresh-gate-'))
  const statePath = join(dir, 'state.json')
  const now = Date.parse('2026-12-07T00:00:00Z')
  const cache = (fetchedAt) => JSON.stringify({
    format: 1,
    fetchedAt,
    snapshots: [],
    fx: [{ date: '2026-12-04', usdPerCny: 0.14991, source: 'ecb' }],
  })
  try {
    let calls = 0
    const fakeFetch = async () => {
      calls += 1
      return new Response('not found', { status: 404 })
    }
    const boot = (overrides = {}) => {
      const { ctx } = fakeContext()
      start(ctx, { releaseDelayMs: 0, reconcileSeconds: 0, includeBackgroundJobs: false, sound: false, ...overrides }, {
        statePath,
        platform: 'darwin',
        now: () => now,
        autoRefresh: true,
        catalogLoader: async () => ({ ok: false }),
        fetch: fakeFetch,
        power: { start: () => ({ launch: {}, exited: new Promise(() => {}) }), stop: async () => {} },
        sound: { play: () => true, status: () => null },
      })
      return ctx
    }

    // A cache refreshed a moment ago must not trigger any public-source request.
    writeFileSync(join(dir, 'pricing-cache.json'), cache(now), 'utf8')
    let ctx = boot()
    await flush()
    assert.equal(calls, 0)
    ctx.dispose()

    // An older cache is due, so activation starts a refresh (the fake fetch
    // answers 404 and the service keeps the previous/built-in values).
    writeFileSync(join(dir, 'pricing-cache.json'), cache(now - 25 * 60 * 60 * 1000), 'utf8')
    ctx = boot()
    await flush()
    assert.ok(calls > 0)
    ctx.dispose()

    // Pausing the plugin (master switch) also pauses public-source updates.
    const before = calls
    ctx = boot({ enabled: false })
    await flush()
    assert.equal(calls, before)
    ctx.dispose()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('start loads the DSH catalog once and prices routes the public tables miss', async () => {
  const { ctx, registrations } = fakeContext()
  let calls = 0
  let options = null
  start(ctx, { releaseDelayMs: 0, reconcileSeconds: 0, includeBackgroundJobs: false, sound: false }, {
    statePath: false,
    platform: 'darwin',
    now: () => Date.parse('2026-01-05T00:00:00Z'),
    autoRefresh: false,
    power: { start: () => ({ launch: {}, exited: new Promise(() => {}) }), stop: async () => {} },
    sound: { play: () => true, status: () => null },
    catalogLoader: async (input) => {
      calls += 1
      options = input
      return {
        ok: true,
        version: 'fixture-1',
        providers: 1,
        models: 1,
        rules: [{
          match: { provider: 'huggingface', model: ['provider/model'] },
          currency: 'USD',
          unitSize: 1_000_000,
          prices: { inputMiss: 1, inputHit: 0, cacheWrite: 0, output: 2 },
          tiers: [],
          multiplier: 1,
          perRequest: 0,
          source: 'dsh-catalog',
        }],
        source: 'fixture',
      }
    },
  })
  await flush()
  assert.equal(calls, 1)
  assert.equal(options.path, 'auto')
  const definition = registrations.get('stayAwakeCost')
  assert.ok(definition)
  let state = definition.init({ id: 's1' }, 0)
  state = definition.apply(state, { type: 'turn/start', seq: 0, time: Date.parse('2026-01-05T09:30:00+08:00'), data: { turn: 1 } })
  state = definition.apply(state, { type: 'step/start', seq: 1, time: Date.parse('2026-01-05T09:30:00+08:00'), data: { turn: 1, step: 1 } })
  state = definition.apply(state, { type: 'request/header', seq: 2, time: Date.parse('2026-01-05T09:30:00+08:00'), data: { header: { config: { provider: 'huggingface', model: 'provider/model' } } } })
  state = definition.apply(state, { type: 'assistant/message', seq: 3, time: Date.parse('2026-01-05T09:31:00+08:00'), data: { turn: 1, step: 1, usage: { inputTokens: 1_000_000, outputTokens: 0 }, message: { id: 'm1', source: { provider: 'huggingface', model: 'provider/model' } } } })
  state = definition.apply(state, { type: 'turn/end', seq: 4, time: Date.parse('2026-01-05T09:32:00+08:00'), data: { turn: 1, reason: { kind: 'completed' } } })
  const view = definition.wire.view(state)
  assert.equal(view.totals.requests, 1)
  assert.equal(view.totals.unpriced.requests, 0)
  assert.equal(view.totals.cost.usd, 1)
  assert.deepEqual(Object.keys(view.totals.byModel), ['huggingface/provider/model'])
})
