import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  baseUrlFromHostHeader,
  configuredBaseUrl,
  startXdpoolMeter,
} from '../lib/runtime/cost-xdpool.js'
import { createXdpoolMeter } from '../lib/cost/xdpool-meter.js'

/** A client stand-in that answers with a gift pool and one priced model. */
function stubClient() {
  return {
    ready: true,
    baseUrl: 'http://stub',
    async status() {
      return {
        accounts: [{ id: 'a', label: 'l', total: 100, packages: [{ name: 'Buddy AI个人体验版' }] }],
        models: ['deepseek-v4.1-flash'],
      }
    },
    async usage() { return { calls: 0, entries: [] } },
    async spendReport() { return { days: {} } },
  }
}

function baseConfig(overrides = {}) {
  return {
    enabled: true,
    cost: {
      enabled: true,
      timezone: 'Asia/Shanghai',
      xdpool: { mode: 'auto', plan: 'standard', ...overrides },
    },
  }
}

/** A cost service stub that records what the meter attached. */
function stubCost() {
  const seen = []
  return { seen, setXdpoolState(meter) { seen.push(meter) } }
}

test('the host exposes no port, so nothing is guessed from ctx', () => {
  // `ctx.webServer` has only `register()` upstream; a probe must NOT be attempted
  // with a made-up port. With no base URL and no learned host, nothing starts.
  const cost = stubCost()
  const handle = startXdpoolMeter({
    ctx: { webServer: { register() {} } },
    cost,
    config: baseConfig(),
    log: {},
  })
  assert.deepEqual(cost.seen, [], 'no meter is attached before an origin is known')
  handle.dispose()
})

test('a configured baseUrl starts the probe immediately', () => {
  const cost = stubCost()
  const meter = createXdpoolMeter({
    client: stubClient(),
    config: baseConfig(),
    now: () => Date.parse('2026-12-11T10:00:00+08:00'),
    setInterval: () => ({ unref() {} }),
    clearInterval: () => {},
    log: {},
  })
  const handle = startXdpoolMeter({
    ctx: {},
    cost,
    config: baseConfig({ baseUrl: 'http://127.0.0.1:9999' }),
    log: {},
    deps: { meter },
  })
  assert.equal(cost.seen.length, 1, 'the meter is attached at once')
  assert.equal(cost.seen[0], meter)
  handle.dispose()
  assert.equal(cost.seen.at(-1), null, 'dispose detaches')
})

test('the first usable Host header teaches the origin and starts the probe', async () => {
  // No injected meter: the real one is built when the origin is learned, which
  // is the production path (the host exposes no port to read).
  const cost = stubCost()
  const handle = startXdpoolMeter({
    ctx: {},
    cost,
    config: baseConfig(),
    log: {},
    deps: { fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({}) }) },
  })
  assert.equal(cost.seen.length, 0, 'nothing attaches before an origin is known')

  handle.learnBaseUrl('127.0.0.1:58454')
  assert.equal(cost.seen.length, 1, 'learning an origin attaches the meter')
  const meter = cost.seen[0]
  assert.ok(meter !== null && typeof meter.status === 'function')
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(meter.status().probed, true, 'the probe ran after learning')
  handle.dispose()
})

test('a later or spoofed Host header cannot move an established origin', () => {
  const cost = stubCost()
  const handle = startXdpoolMeter({
    ctx: {},
    cost,
    config: baseConfig(),
    log: {},
    deps: { fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({}) }) },
  })
  handle.learnBaseUrl('127.0.0.1:58454')
  assert.equal(cost.seen.length, 1)
  // A second header is ignored: the origin is pinned after the first.
  handle.learnBaseUrl('127.0.0.1:1234')
  assert.equal(cost.seen.length, 1)
  handle.dispose()
})

test('a non-loopback Host header is refused', () => {
  const cost = stubCost()
  const handle = startXdpoolMeter({ ctx: {}, cost, config: baseConfig(), log: {} })
  handle.learnBaseUrl('evil.example.com:58454')
  assert.deepEqual(cost.seen, [], 'the plugin must not probe a remote origin')
  handle.dispose()
})

test('baseUrlFromHostHeader accepts loopback spellings only', () => {
  assert.equal(baseUrlFromHostHeader('127.0.0.1:58454'), 'http://127.0.0.1:58454')
  assert.equal(baseUrlFromHostHeader('localhost:58454'), 'http://127.0.0.1:58454')
  assert.equal(baseUrlFromHostHeader('[::1]:58454'), 'http://127.0.0.1:58454')
  assert.equal(baseUrlFromHostHeader('  127.0.0.1:58454  '), 'http://127.0.0.1:58454')

  assert.equal(baseUrlFromHostHeader('example.com:58454'), '')
  assert.equal(baseUrlFromHostHeader('192.168.1.5:58454'), '')
  assert.equal(baseUrlFromHostHeader('127.0.0.1'), '', 'no port, no origin')
  assert.equal(baseUrlFromHostHeader('127.0.0.1:0'), '')
  assert.equal(baseUrlFromHostHeader('127.0.0.1:99999'), '')
  assert.equal(baseUrlFromHostHeader('127.0.0.1:abc'), '')
  assert.equal(baseUrlFromHostHeader(''), '')
  assert.equal(baseUrlFromHostHeader(null), '')
  assert.equal(baseUrlFromHostHeader(42), '')
})

test('configuredBaseUrl strips a trailing slash and prefers config', () => {
  assert.equal(configuredBaseUrl({ baseUrl: 'http://127.0.0.1:1/' }), 'http://127.0.0.1:1')
  assert.equal(configuredBaseUrl({ baseUrl: '  ' }), '')
  assert.equal(configuredBaseUrl({}), '')
  assert.equal(configuredBaseUrl(null), '')
})

test('mode off and cost disabled both skip everything', () => {
  for (const config of [
    baseConfig({ mode: 'off' }),
    { enabled: true, cost: { enabled: false, timezone: 'Asia/Shanghai', xdpool: { mode: 'auto' } } },
  ]) {
    const cost = stubCost()
    const handle = startXdpoolMeter({ ctx: {}, cost, config, log: {} })
    handle.learnBaseUrl('127.0.0.1:58454')
    assert.deepEqual(cost.seen, [], 'nothing attaches when the feature is off')
    handle.dispose()
  }
})
