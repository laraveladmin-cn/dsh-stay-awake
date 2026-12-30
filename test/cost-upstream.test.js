import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

import { DEFAULTS, normalizeConfig } from '../lib/config.js'
import { buildRules, loadCatalog, readDirectoryCatalog } from '../lib/cost/catalog.js'
import { buildCostDetail, createCostProjectionDefinition } from '../lib/cost/projection.js'
import { createPricingService } from '../lib/cost/service.js'
import {
  gatewayHost,
  gatewaysFromProviders,
  isPublicGatewayHost,
  providerIdsForGateway,
  routeCandidates,
  sanitizeGateways,
  sanitizeRouteHints,
} from '../lib/cost/upstream.js'
import { hintsFromModelRecord, hintsFromSettings, startRouteResolver } from '../lib/runtime/cost-routes.js'

function make(rawConfig) {
  const { config } = normalizeConfig(rawConfig)
  const pricing = createPricingService({
    config,
    log: { warn() {} },
    dataDir: null,
    now: () => Date.parse('2026-01-05T00:00:00Z'),
  })
  return { config, pricing, definition: createCostProjectionDefinition({ pricing, config }) }
}

function ev(type, seq, time, data) {
  return { type, seq, time: Date.parse(time), data }
}

function applyAll(definition, events) {
  let state = definition.init({}, 0)
  for (const event of events) state = definition.apply(state, event)
  return state
}

function deepseekTurn(provider, model = 'deepseek-flash') {
  return [
    ev('turn/start', 0, '2026-01-05T13:00:00+08:00', { turn: 1 }),
    ev('step/start', 1, '2026-01-05T13:00:00+08:00', { turn: 1, step: 1 }),
    ev('request/header', 2, '2026-01-05T13:00:00+08:00', { header: { config: { provider, model } } }),
    ev('assistant/message', 3, '2026-01-05T13:01:00+08:00', {
      turn: 1, step: 1, usage: { inputTokens: 1_000_000, outputTokens: 0 },
      message: { id: 'message-1', source: { provider, model } },
    }),
    ev('turn/end', 4, '2026-01-05T13:02:00+08:00', { turn: 1, reason: { kind: 'completed' } }),
  ]
}

function tick() {
  return new Promise((resolve) => setImmediate(resolve))
}

test('gateway URLs normalize to public hosts and never guess relays or loopback', () => {
  assert.equal(gatewayHost('https://api.deepseek.com/'), 'api.deepseek.com')
  assert.equal(gatewayHost('https://API.DeepSeek.com:443/v1/chat'), 'api.deepseek.com')
  assert.equal(gatewayHost('api.deepseek.com/v1'), 'api.deepseek.com')
  assert.equal(gatewayHost('ftp://api.deepseek.com'), '')
  assert.equal(gatewayHost(''), '')
  assert.equal(gatewayHost(null), '')
  assert.equal(isPublicGatewayHost('api.deepseek.com'), true)
  for (const host of ['localhost', '127.0.0.1', '192.168.1.5', '[::1]', 'foo.local', '']) {
    assert.equal(isPublicGatewayHost(host), false, host)
  }
  assert.deepEqual(providerIdsForGateway('https://api.deepseek.com/anthropic'), ['deepseek'])
  assert.deepEqual(providerIdsForGateway('https://api.xiaomimimo.com/v1'), ['xiaomi'])
  // An unknown relay or a loopback gateway stays unpriced.
  assert.deepEqual(providerIdsForGateway('https://relay.example.com/v1'), [])
  assert.deepEqual(providerIdsForGateway('http://127.0.0.1:8317/v1'), [])
  // A catalog-derived index adds vendors beyond the offline baseline.
  assert.deepEqual(
    providerIdsForGateway('https://api.moonshot.ai/v1', { 'api.moonshot.ai': ['moonshotai'] }),
    ['moonshotai'],
  )
})

test('the catalog gateway index keeps direct vendors, shared hosts and drops local endpoints', () => {
  const index = gatewaysFromProviders([
    { id: 'alpha', models: [{ baseUrl: 'https://api.alpha.test/v1' }, { baseUrl: 'http://127.0.0.1:11434/v1' }] },
    { id: 'beta', models: [{ baseUrl: 'https://api.alpha.test/v1' }] },
    { id: 'local', models: [{ baseUrl: 'http://localhost:1234/v1' }] },
    { id: 'vertex', models: [{ baseUrl: 'https://{location}-aiplatform.googleapis.com' }] },
  ])
  assert.deepEqual(index, { 'api.alpha.test': ['alpha', 'beta'] })
  const cleaned = sanitizeGateways(JSON.parse('{"api.alpha.test":["alpha","alpha",""],"localhost":["x"],"__proto__":["y"]}'))
  assert.deepEqual(cleaned, { 'api.alpha.test': ['alpha'] })
  assert.deepEqual(sanitizeRouteHints({
    gw: { baseUrl: ' https://api.deepseek.com/ ', token: 'must-not-be-kept', headers: { authorization: 'x' } },
    empty: { baseUrl: ' ' },
    bad: null,
  }), { gw: { baseUrl: 'https://api.deepseek.com/' } })
})

test('route candidates prefer the raw id, then the gateway upstream, then the wrapper suffix', () => {
  assert.deepEqual(routeCandidates('my-relay', { baseUrl: 'https://api.deepseek.com/v1' }), ['my-relay', 'deepseek'])
  assert.deepEqual(routeCandidates('my-relay', { baseUrl: 'https://relay.example.com/v1' }), ['my-relay'])
  assert.deepEqual(routeCandidates('dsh-customizer-deepseek'), ['dsh-customizer-deepseek', 'deepseek'])
  assert.deepEqual(
    routeCandidates('wrapped', { baseUrl: 'https://api.moonshot.ai/v1' }, { 'api.moonshot.ai': ['moonshotai'] }),
    ['wrapped', 'moonshotai', 'moonshot'],
  )
})

test('reading the catalog keeps official base URLs and exposes them as gateways', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsc-gateway-catalog-'))
  try {
    const dataDir = join(dir, 'dist', 'providers', 'data')
    mkdirSync(dataDir, { recursive: true })
    writeFileSync(join(dir, 'dist', 'providers', 'vendor.js'), 'createProvider({ id: "vendor", name: "Vendor" })', 'utf8')
    writeFileSync(join(dataDir, 'vendor.json'), JSON.stringify({
      'openai-completions': {
        'chat:v1': { id: 'v1', baseUrl: 'https://api.vendor.test/v1', cost: { input: 1, output: 2 } },
        'chat:free': { id: 'free', baseUrl: 'http://localhost:11434/v1', cost: { input: 0, output: 0 } },
      },
    }), 'utf8')
    const catalog = await readDirectoryCatalog(dir)
    assert.equal(catalog.providers[0].models.find((model) => model.id === 'v1').baseUrl, 'https://api.vendor.test/v1')
    const loaded = await loadCatalog({ path: dir, dataDir: dir, log: { warn() {} }, env: {} })
    assert.equal(loaded.ok, true)
    assert.deepEqual(loaded.gateways, { 'api.vendor.test': ['vendor'] })
    const again = await loadCatalog({ path: join(dir, 'gone'), dataDir: dir, log: { warn() {} }, env: {} })
    assert.equal(again.ok, true)
    assert.equal(again.cached, true)
    assert.deepEqual(again.gateways, { 'api.vendor.test': ['vendor'] })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a gateway hint prices an arbitrary route at its upstream list, raw rules still win', () => {
  const { pricing } = make(undefined)
  assert.equal(pricing.resolveRule('my-gateway', 'deepseek-flash', '2026-01-05'), null)
  const before = pricing.status().revision
  assert.equal(pricing.setRouteHints({ 'my-gateway': { baseUrl: 'https://api.deepseek.com/v1' } }), true)
  assert.notEqual(pricing.status().revision, before)
  const borrowed = pricing.resolveRule('my-gateway', 'deepseek-flash', '2026-01-05')
  assert.equal(borrowed.source, 'builtin')
  assert.equal(borrowed.match.provider, 'deepseek')
  assert.equal(pricing.resolveRule('my-gateway', 'not-a-deepseek-model', '2026-01-05'), null)
  // Idempotent updates do not churn the projection revision.
  const after = pricing.status().revision
  assert.equal(pricing.setRouteHints({ 'my-gateway': { baseUrl: 'https://api.deepseek.com/v1' } }), false)
  assert.equal(pricing.status().revision, after)
  // An unknown or loopback gateway is never mapped to a vendor.
  pricing.setRouteHints({ relay: { baseUrl: 'https://relay.example.com/v1' }, local: { baseUrl: 'http://127.0.0.1:8317/v1' } })
  assert.equal(pricing.resolveRule('relay', 'deepseek-flash', '2026-01-05'), null)
  assert.equal(pricing.resolveRule('local', 'deepseek-flash', '2026-01-05'), null)

  // An explicit route-specific rule still takes precedence over the borrowed one.
  const explicit = make({
    cost: {
      pricing: {
        models: [{ match: { provider: 'my-gateway', model: ['deepseek-flash'] }, currency: 'CNY', prices: { inputMiss: 99, output: 99 } }],
      },
    },
  })
  explicit.pricing.setRouteHints({ 'my-gateway': { baseUrl: 'https://api.deepseek.com/v1' } })
  assert.equal(explicit.pricing.resolveRule('my-gateway', 'deepseek-flash', '2026-01-05').source, 'config')
})

test('catalog-derived gateways price a renamed route using the host index', () => {
  const { pricing } = make(undefined)
  const { rules } = buildRules([
    { id: 'vendor', models: [{ id: 'v-model', baseUrl: 'https://api.vendor.test/v1', cost: { input: 1, output: 2, cacheRead: 0, cacheWrite: 0 } }] },
  ])
  pricing.setCatalogRules(rules, { version: 'test' }, { 'api.vendor.test': ['vendor'] })
  pricing.setRouteHints({ 'team-gateway': { baseUrl: 'https://api.vendor.test/v1' } })
  const rule = pricing.resolveRule('team-gateway', 'v-model', '2026-01-05')
  assert.equal(rule.source, 'dsh-catalog')
  assert.equal(rule.match.provider, 'vendor')
  assert.equal(pricing.resolveRule('team-gateway', 'unknown-model', '2026-01-05'), null)
})

test('the referenced session now prices: dsh-customizer-deepseek through api.deepseek.com', () => {
  const { definition, pricing } = make(undefined)
  pricing.setRouteHints({ 'dsh-customizer-deepseek': { baseUrl: 'https://api.deepseek.com/' } })
  const state = applyAll(definition, deepseekTurn('dsh-customizer-deepseek'))
  const view = definition.wire.view(state)
  assert.equal(view.totals.requests, 1)
  assert.equal(view.totals.unpriced.requests, 0)
  assert.deepEqual(view.totals.unpriced.models, [])
  assert.equal(view.totals.cost.cny, 1)
  assert.deepEqual(Object.keys(view.totals.byModel), ['dsh-customizer-deepseek/deepseek-flash'])
  const detail = buildCostDetail(state, { pricing, costConfig: DEFAULTS.cost }, 1, 'self')
  assert.equal(detail.summary.cost.cny, 1)
  assert.equal(detail.groups[0].attempts[0].provider, 'dsh-customizer-deepseek')
  assert.equal(detail.groups[0].attempts[0].priced, true)
  assert.equal(detail.groups[0].attempts[0].pricing.source, 'builtin')
})

test('the dsh-customizer wrapper suffix still prices while live hints are loading', () => {
  const { definition } = make(undefined)
  const state = applyAll(definition, deepseekTurn('dsh-customizer-deepseek'))
  const view = definition.wire.view(state)
  assert.equal(view.totals.unpriced.requests, 0)
  assert.equal(view.totals.cost.cny, 1)
})

test('settings descriptors and the customizer model grant yield endpoint hints only', () => {
  const hints = hintsFromSettings([
    {
      ns: 'llm-pi-ai',
      value: {
        providers: {
          'my-gw': { baseURL: 'https://api.deepseek.com/v1', apiKeyEnv: 'MY_KEY' },
          'other-gw': { baseUrl: 'https://api.vendor.test/v1' },
          empty: { models: [] },
        },
      },
    },
    { ns: 'unrelated', value: { baseURL: 'https://ignored.test' } },
    { ns: 'broken', value: null },
  ])
  assert.deepEqual(hints, {
    'my-gw': { baseUrl: 'https://api.deepseek.com/v1' },
    'other-gw': { baseUrl: 'https://api.vendor.test/v1' },
  })
  const record = {
    kind: 'grant',
    payload: { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/', token: 'secret-token' },
  }
  const fromRecord = hintsFromModelRecord(record)
  assert.deepEqual(fromRecord, { 'dsh-customizer-deepseek': { baseUrl: 'https://api.deepseek.com/' } })
  assert.equal(JSON.stringify(fromRecord).includes('secret-token'), false)
  assert.deepEqual(hintsFromModelRecord({ kind: 'grant', payload: { provider: 'deepseek' } }), {})
  assert.deepEqual(hintsFromModelRecord(null), {})
})

test('the route resolver reads settings and credentials, refreshes, and disposes cleanly', async () => {
  let descriptors = [{
    ns: 'llm-pi-ai',
    value: { providers: { 'pi-gw': { baseURL: 'https://api.deepseek.com/v1' } } },
  }]
  let record = {
    kind: 'grant',
    payload: { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/', token: 'secret-token' },
  }
  const listeners = new Map()
  const ctx = {
    get(service) {
      if (service === 'settings') return { describe: () => descriptors }
      if (service === 'credentials') {
        return { readRecord: async (key) => { assert.equal(key, 'dsh-customizer/model'); return record } }
      }
      return undefined
    },
    on(event, handler) {
      if (!listeners.has(event)) listeners.set(event, [])
      listeners.get(event).push(handler)
      return () => {}
    },
  }
  const { pricing } = make(undefined)
  const dispose = startRouteResolver({ ctx, cost: pricing, log: {} })
  await tick()
  assert.equal(pricing.resolveRule('pi-gw', 'deepseek-flash', '2026-01-05').source, 'builtin')
  assert.equal(pricing.resolveRule('dsh-customizer-deepseek', 'deepseek-flash', '2026-01-05').source, 'builtin')

  // A changed profile and cleared credential must withdraw the old hints.
  descriptors = []
  record = null
  for (const handler of listeners.get('session/event') ?? []) handler({}, { type: 'request/header' })
  await tick()
  assert.equal(pricing.resolveRule('pi-gw', 'deepseek-flash', '2026-01-05'), null)

  // A wrapper route not matching the dsh-customizer naming scheme goes back to
  // unpriced once its hint is gone (only the explicit dsh-customizer suffix is
  // a fallback).
  record = { kind: 'grant', payload: { provider: 'acme', baseUrl: 'https://relay.example.com/v1' } }
  for (const handler of listeners.get('llm/adapters-updated') ?? []) handler()
  await tick()
  assert.equal(pricing.resolveRule('dsh-customizer-acme', 'acme-model', '2026-01-05'), null)

  dispose()
})

test('a throwing credential read does not prevent settings hints from applying', async () => {
  const ctx = {
    get(service) {
      if (service === 'settings') return { describe: () => [{ ns: 'llm-pi-ai', value: { providers: { 'pi-gw': { baseURL: 'https://api.deepseek.com/v1' } } } }] }
      if (service === 'credentials') return { readRecord: async () => { throw new Error('denied') } }
      return undefined
    },
    on() { return () => {} },
  }
  const { pricing } = make(undefined)
  const dispose = startRouteResolver({ ctx, cost: pricing, log: {} })
  await tick()
  assert.equal(pricing.resolveRule('pi-gw', 'deepseek-flash', '2026-01-05').source, 'builtin')
  dispose()
})
