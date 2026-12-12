import assert from 'node:assert/strict'
import test from 'node:test'

import { createStatusHandler } from '../lib/server.js'

function createHandler(overrides = {}) {
  const changes = []
  const handler = createStatusHandler({
    controller: { refresh() {}, status: () => ({ enabled: true, state: 'idle', holding: false, scope: 'system', sources: {} }) },
    activity: { counts: () => ({ agents: 0, maintenance: 0, jobs: 0 }) },
    sound: { play: () => true },
    config: { scope: 'system', releaseDelayMs: 30_000, maxHoldHours: 8, sound: true, soundMinSeconds: 20, autoResume: true, language: null, supportChannels: [], cost: { enabled: true, currency: 'CNY', animation: 'roll', decimals: 4, subagents: 'aggregate' } },
    platform: 'darwin',
    version: '0.1.0',
    backend: 'caffeinate',
    verify: 'pmset -g assertions',
    onChange: () => changes.push('changed'),
    cost: {
      status: () => ({ revision: 'rev', fx: { date: '2026-12-04', usdPerCny: 0.14991 }, priceVersions: ['builtin'], calendar: { years: [2025, 2026, 2027] }, stale: false, sources: {} }),
      refresh: async () => ({ ok: true }),
    },
    costDetail: async ({ turn }) => (turn === 7 ? { turn, groups: [], summary: { cost: { cny: 1, usd: 0.15 } } } : null),
    ...overrides,
  })
  return { handler, changes }
}

function post(handler, body) {
  return handler(new Request('http://127.0.0.1/api/stay-awake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }))
}

test('status includes the cost block and protocol 10', async () => {
  const { handler } = createHandler()
  const response = await handler(new Request('http://127.0.0.1/api/stay-awake'))
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.protocol, 10)
  assert.equal(body.cost.enabled, true)
  assert.equal(body.cost.currency, 'CNY')
  assert.equal(body.cost.animation, 'roll')
  assert.equal(body.cost.currencyExplicit, false)
  assert.equal(body.cost.status.revision, 'rev')
})

test('cost actions update config and notify persistence', async () => {
  const { handler, changes } = createHandler()
  let body = await (await post(handler, { action: 'set-cost-enabled', enabled: false })).json()
  assert.equal(body.cost.enabled, false)
  body = await (await post(handler, { action: 'set-currency', currency: 'USD' })).json()
  assert.equal(body.cost.currency, 'USD')
  body = await (await post(handler, { action: 'set-currency', currency: 'JPY' })).json()
  assert.equal(body.cost.currency, 'JPY')
  body = await (await post(handler, { action: 'set-cost-subagents', mode: 'self-only' })).json()
  assert.equal(body.cost.subagents, 'self-only')
  body = await (await post(handler, { action: 'set-cost-animation', animation: 'smooth' })).json()
  assert.equal(body.cost.animation, 'smooth')
  body = await (await post(handler, { action: 'refresh-pricing' })).json()
  assert.equal(body.pricingRefresh.ok, true)
  assert.equal(changes.length, 5)
})

test('invalid cost actions are rejected', async () => {
  const { handler } = createHandler()
  assert.equal((await post(handler, { action: 'set-currency', currency: 'XYZ' })).status, 400)
  assert.equal((await post(handler, { action: 'set-cost-enabled', enabled: 'yes' })).status, 400)
  assert.equal((await post(handler, { action: 'set-cost-subagents', mode: 'nope' })).status, 400)
  assert.equal((await post(handler, { action: 'set-cost-animation', animation: 'spiral' })).status, 400)
})

test('detail route validates, returns 404 and payloads', async () => {
  const { handler } = createHandler()
  const ok = await handler(new Request('http://127.0.0.1/api/stay-awake?view=detail&sessionId=s1&turn=7'))
  assert.equal(ok.status, 200)
  assert.equal((await ok.json()).turn, 7)
  const missing = await handler(new Request('http://127.0.0.1/api/stay-awake?view=detail&sessionId=s1&turn=8'))
  assert.equal(missing.status, 404)
  const invalid = await handler(new Request('http://127.0.0.1/api/stay-awake?view=detail&sessionId=s1&turn=-1'))
  assert.equal(invalid.status, 400)
})

test('the status payload carries the credit display preference', async () => {
  // The client's `costSetting()` reads `cost.xdpool.display`; when the payload
  // omitted it the value silently fell back to `both` and the three-mode
  // setting did nothing. Pin the field on the wire.
  const { handler } = createHandler({
    config: {
      scope: 'system', releaseDelayMs: 30_000, maxHoldHours: 8, sound: true, soundMinSeconds: 20,
      autoResume: true, language: null, supportChannels: [],
      cost: { enabled: true, currency: 'CNY', animation: 'roll', decimals: 4, subagents: 'aggregate',
        xdpool: { display: 'points', plan: 'flagship', giftBadge: 'on' } },
    },
  })
  const body = await (await handler(new Request('http://127.0.0.1/api/stay-awake'))).json()
  assert.equal(body.cost.xdpool.display, 'points')
  assert.equal(body.cost.xdpool.plan, 'flagship')
  assert.equal(body.cost.xdpool.giftBadge, 'on')
})

test('an absent or unknown display value falls back to both', async () => {
  // Older configs have no `xdpool` block at all; the client must still get a
  // usable value rather than `undefined`.
  for (const xdpool of [undefined, {}, { display: 'nonsense' }]) {
    const { handler } = createHandler({
      config: {
        scope: 'system', releaseDelayMs: 30_000, maxHoldHours: 8, sound: true, soundMinSeconds: 20,
        autoResume: true, language: null, supportChannels: [],
        cost: { enabled: true, currency: 'CNY', animation: 'roll', decimals: 4, subagents: 'aggregate', xdpool },
      },
    })
    const body = await (await handler(new Request('http://127.0.0.1/api/stay-awake'))).json()
    assert.equal(body.cost.xdpool.display, 'both', JSON.stringify(xdpool))
    assert.equal(body.cost.xdpool.plan, 'standard')
    assert.equal(body.cost.xdpool.giftBadge, 'auto')
  }
})

test('set-display persists all three modes and rejects anything else', async () => {
  const { handler, changes } = createHandler({
    config: {
      scope: 'system', releaseDelayMs: 30_000, maxHoldHours: 8, sound: true, soundMinSeconds: 20,
      autoResume: true, language: null, supportChannels: [],
      cost: { enabled: true, currency: 'CNY', animation: 'roll', decimals: 4, subagents: 'aggregate',
        xdpool: { display: 'both' } },
    },
  })
  for (const mode of ['money', 'points', 'both']) {
    const body = await (await post(handler, { action: 'set-display', display: mode })).json()
    assert.equal(body.cost.xdpool.display, mode)
  }
  assert.equal((await post(handler, { action: 'set-display', display: 'nonsense' })).status, 400)
  assert.equal((await post(handler, { action: 'set-display' })).status, 400)
  assert.equal(changes.length, 3, 'each accepted change notifies persistence')
})
