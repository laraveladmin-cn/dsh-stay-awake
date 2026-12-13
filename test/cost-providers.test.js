import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

import { DEFAULTS, normalizeConfig } from '../lib/config.js'
import { PROVIDER_ALIASES, providerCandidates } from '../lib/cost/providers.js'
import { createCostProjectionDefinition, buildCostDetail } from '../lib/cost/projection.js'
import { createPricingService } from '../lib/cost/service.js'

function make(rawConfig, dataDir = null) {
  const { config } = normalizeConfig(rawConfig)
  const pricing = createPricingService({
    config,
    log: { warn() {} },
    dataDir,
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

function accountTurn(provider) {
  return [
    ev('turn/start', 0, '2026-01-05T13:00:00+08:00', { turn: 1 }),
    ev('step/start', 1, '2026-01-05T13:00:00+08:00', { turn: 1, step: 1 }),
    ev('request/header', 2, '2026-01-05T13:00:00+08:00', { header: { config: { provider, model: 'deepseek-flash' } } }),
    ev('assistant/message', 3, '2026-01-05T13:01:00+08:00', {
      turn: 1, step: 1, usage: { inputTokens: 1_000_000, outputTokens: 0 },
      message: { id: 'message-1', source: { provider, model: 'deepseek-flash' } },
    }),
    ev('turn/end', 4, '2026-01-05T13:02:00+08:00', { turn: 1, reason: { kind: 'completed' } }),
  ]
}

test('only the known same-vendor channels are aliased', () => {
  assert.deepEqual(PROVIDER_ALIASES, {
    'deepseek-account': 'deepseek',
    'deepseek-official': 'deepseek',
    xiaomi: 'xiaomi_mimo',
    moonshotai: 'moonshot',
    'moonshotai-cn': 'moonshot',
    'google-vertex': 'vertex_ai-language-models',
    'zai-coding-cn': 'zai',
    'minimax-cn': 'minimax',
  })
  assert.deepEqual(providerCandidates('deepseek-account'), ['deepseek-account', 'deepseek'])
  assert.deepEqual(providerCandidates('deepseek-official'), ['deepseek-official', 'deepseek'])
  assert.deepEqual(providerCandidates('xiaomi'), ['xiaomi', 'xiaomi_mimo'])
  assert.deepEqual(providerCandidates('moonshotai'), ['moonshotai', 'moonshot'])
  assert.deepEqual(providerCandidates('moonshotai-cn'), ['moonshotai-cn', 'moonshot'])
  assert.deepEqual(providerCandidates('google-vertex'), ['google-vertex', 'vertex_ai-language-models'])
  assert.deepEqual(providerCandidates('zai-coding-cn'), ['zai-coding-cn', 'zai'])
  assert.deepEqual(providerCandidates('minimax-cn'), ['minimax-cn', 'minimax'])
  assert.deepEqual(providerCandidates('deepseek'), ['deepseek'])
  assert.deepEqual(providerCandidates('huggingface'), ['huggingface'])
  assert.deepEqual(providerCandidates('openrouter'), ['openrouter'])
  assert.deepEqual(providerCandidates(''), [])
  assert.deepEqual(providerCandidates(null), [])
})

test('every alias borrows only the target provider rules the host catalog confirms', () => {
  const { pricing } = make({
    cost: {
      pricing: {
        models: [
          { match: { provider: 'moonshot', model: ['kimi-k3'] }, currency: 'USD', prices: { inputMiss: 3, inputHit: 0.3, output: 15 } },
          { match: { provider: 'vertex_ai-language-models', model: ['gemini-3.5-flash'] }, currency: 'USD', prices: { inputMiss: 1.5, inputHit: 0.15, output: 9 } },
          { match: { provider: 'zai', model: ['glm-5.3'] }, currency: 'USD', prices: { inputMiss: 1.4, inputHit: 0.26, output: 4.4 } },
          { match: { provider: 'minimax', model: ['MiniMax-M3'] }, currency: 'USD', prices: { inputMiss: 0.3, inputHit: 0.06, output: 1.2 } },
        ],
      },
    },
  })
  const checks = [
    ['moonshotai', 'kimi-k3', 3],
    ['moonshotai-cn', 'kimi-k3', 3],
    ['google-vertex', 'gemini-3.5-flash', 1.5],
    ['zai-coding-cn', 'glm-5.3', 1.4],
    ['minimax-cn', 'MiniMax-M3', 0.3],
  ]
  for (const [provider, model, input] of checks) {
    const rule = pricing.resolveRule(provider, model, '2026-12-11')
    assert.notEqual(rule, null, `${provider}/${model} must borrow its vendor rules`)
    assert.equal(rule.source, 'config')
    assert.equal(rule.prices.inputMiss, input)
  }
  // An unlisted model of an aliased provider stays unpriced rather than
  // borrowing another model's price.
  assert.equal(pricing.resolveRule('moonshotai', 'kimi-unknown', '2026-12-11'), null)
  // Providers with no curated mapping keep their raw id only.
  assert.equal(pricing.resolveRule('huggingface', 'deepseek-ai/DeepSeek-V3', '2026-12-11'), null)
})

test('both DeepSeek channels resolve to the DeepSeek price list', () => {
  const { pricing } = make(undefined)
  const raw = pricing.resolveRule('deepseek', 'deepseek-flash', '2026-01-05')
  const account = pricing.resolveRule('deepseek-account', 'deepseek-flash', '2026-01-05')
  const official = pricing.resolveRule('deepseek-official', 'deepseek-flash', '2026-01-05')
  assert.notEqual(raw, null)
  assert.equal(account, raw, 'both channels share one normalized rule')
  assert.equal(official, raw, 'the API-key channel bills the same list')
  assert.equal(account.match.provider, 'deepseek')
  assert.equal(pricing.resolveRule('deepseek-account', 'not-a-deepseek-model', '2026-01-05'), null)
  assert.equal(pricing.resolveRule('deepseek-official', 'not-a-deepseek-model', '2026-01-05'), null)
  assert.equal(pricing.resolveRule('mystery-gateway', 'deepseek-flash', '2026-01-05'), null)
})

test('an explicit account rule beats the borrowed vendor rule', () => {
  const { pricing } = make({
    cost: {
      pricing: {
        models: [{ match: { provider: 'deepseek-account', model: ['deepseek-flash'] }, currency: 'CNY', prices: { inputMiss: 99, output: 99 } }],
      },
    },
  })
  const rule = pricing.resolveRule('deepseek-account', 'deepseek-flash', '2026-01-05')
  assert.equal(rule.source, 'config')
  assert.equal(rule.prices.inputMiss, 99)
  // The API-key channel is untouched by an account-only rule.
  assert.equal(pricing.resolveRule('deepseek', 'deepseek-flash', '2026-01-05').source, 'builtin')
})

test('a configured DeepSeek rule also prices the account channel', () => {
  const { pricing } = make({
    cost: {
      pricing: {
        models: [{ match: { provider: 'deepseek', model: ['deepseek-flash'] }, currency: 'CNY', prices: { inputMiss: 7, output: 7 } }],
      },
    },
  })
  const account = pricing.resolveRule('deepseek-account', 'deepseek-flash', '2026-01-05')
  assert.equal(account.source, 'config')
  assert.equal(account.prices.inputMiss, 7)
})

test('account turns are priced, keep the raw provider on the wire, and unknown providers stay unpriced', () => {
  const { definition, pricing } = make(undefined)
  const state = applyAll(definition, accountTurn('deepseek-account'))
  const view = definition.wire.view(state)
  assert.equal(view.totals.requests, 1)
  assert.equal(view.totals.unpriced.requests, 0)
  assert.deepEqual(view.totals.unpriced.models, [])
  // 1M cache-miss tokens at the off-peak half rate: 2 CNY/M × 0.5.
  assert.equal(view.totals.cost.cny, 1)
  assert.equal(view.turns[0].cost.cny, 1)
  assert.deepEqual(Object.keys(view.totals.byModel), ['deepseek-account/deepseek-flash'])
  assert.equal(view.totals.byModel['deepseek-account/deepseek-flash'].cost.cny, 1)

  const detail = buildCostDetail(state, { pricing, costConfig: DEFAULTS.cost }, 1, 'self')
  assert.equal(detail.summary.cost.cny, 1)
  assert.equal(detail.groups[0].attempts[0].provider, 'deepseek-account')
  assert.equal(detail.groups[0].attempts[0].priced, true)
  assert.equal(detail.groups[0].attempts[0].cost.cny, 1)

  // The API-key channel is a separate provider id with its own wire label; it
  // must price exactly like the account channel instead of falling to unpriced.
  const official = definition.wire.view(applyAll(definition, accountTurn('deepseek-official')))
  assert.equal(official.totals.unpriced.requests, 0)
  assert.equal(official.totals.cost.cny, 1)
  assert.deepEqual(Object.keys(official.totals.byModel), ['deepseek-official/deepseek-flash'])

  const unknown = definition.wire.view(applyAll(definition, accountTurn('mystery-gateway')))
  assert.equal(unknown.totals.requests, 1)
  assert.equal(unknown.totals.cost.cny, 0)
  assert.equal(unknown.totals.unpriced.requests, 1)
  assert.deepEqual(unknown.totals.unpriced.models, ['mystery-gateway/deepseek-flash'])
})

function xiaomiTurn(provider, model, usage) {
  return [
    ev('turn/start', 0, '2026-12-11T11:30:00+08:00', { turn: 1 }),
    ev('step/start', 1, '2026-12-11T11:30:00+08:00', { turn: 1, step: 1 }),
    ev('request/header', 2, '2026-12-11T11:30:00+08:00', { header: { config: { provider, model } } }),
    ev('assistant/message', 3, '2026-12-11T11:31:00+08:00', {
      turn: 1, step: 1, usage,
      message: { id: 'message-1', source: { provider, model } },
    }),
    ev('turn/end', 4, '2026-12-11T11:32:00+08:00', { turn: 1, reason: { kind: 'completed' } }),
  ]
}

test('the Xiaomi channel borrows the community xiaomi_mimo rules and falls back to the bundled catalog', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsc-xiaomi-'))
  try {
    writeFileSync(join(dir, 'pricing-cache.json'), JSON.stringify({
      format: 1,
      fetchedAt: 0,
      snapshots: [{
        effectiveFrom: '2026-12-11',
        fetchedAt: 0,
        source: 'community',
        models: [{
          match: { provider: 'xiaomi_mimo', model: ['mimo-v2.6-pro'] },
          currency: 'USD',
          unitSize: 1_000_000,
          prices: { inputMiss: 0.435, inputHit: 0.0036, cacheWrite: 0, output: 0.87 },
          source: 'community',
        }],
      }],
    }), 'utf8')
    const { pricing } = make(undefined, dir)
    const community = pricing.resolveRule('xiaomi', 'mimo-v2.6-pro', '2026-12-11')
    assert.equal(community.source, 'community')
    assert.equal(community.match.provider, 'xiaomi_mimo')
    // The community table only lists the v2.6 models; the bundled snapshot
    // carries the full first-party catalog so v2.5 / ultraspeed still price.
    const bundled = pricing.resolveRule('xiaomi', 'mimo-v2.5-pro', '2026-12-11')
    assert.equal(bundled.source, 'builtin')
    assert.equal(bundled.match.provider, 'xiaomi')
    assert.equal(bundled.prices.output, 0.87)
    assert.equal(pricing.resolveRule('xiaomi', 'mimo-v9', '2026-12-11'), null)
    // The DeepSeek routes are untouched by the Xiaomi entries.
    assert.equal(pricing.resolveRule('deepseek-account', 'deepseek-flash', '2026-12-11').source, 'builtin')
    assert.equal(pricing.resolveRule('deepseek', 'deepseek-v4-pro', '2026-12-11').match.provider, 'deepseek')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a Xiaomi turn is priced in USD from the bundled catalog and keeps the raw provider', () => {
  const { definition, pricing } = make(undefined)
  const state = applyAll(definition, xiaomiTurn('xiaomi', 'mimo-v2.6-pro', {
    inputTokens: 1_000, cacheReadTokens: 2_000, outputTokens: 100,
  }))
  const view = definition.wire.view(state)
  assert.equal(view.totals.requests, 1)
  assert.equal(view.totals.unpriced.requests, 0)
  // (1000 × 0.435 + 2000 × 0.0036 + 100 × 0.87) / 1e6 USD, rounded to micros.
  assert.equal(view.totals.cost.usd, 0.000529)
  assert.equal(view.totals.cost.cny, 0.003529)
  assert.deepEqual(Object.keys(view.totals.byModel), ['xiaomi/mimo-v2.6-pro'])
  const detail = buildCostDetail(state, { pricing, costConfig: DEFAULTS.cost }, 1, 'self')
  assert.equal(detail.groups[0].attempts[0].provider, 'xiaomi')
  assert.equal(detail.groups[0].attempts[0].priced, true)
  assert.equal(detail.groups[0].attempts[0].period, 'flat')
})
