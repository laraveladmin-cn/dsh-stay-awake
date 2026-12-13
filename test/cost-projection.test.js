import assert from 'node:assert/strict'
import test from 'node:test'

import { DEFAULTS } from '../lib/config.js'
import { createCostProjectionDefinition, buildCostDetail } from '../lib/cost/projection.js'
import { createPricingService } from '../lib/cost/service.js'

function make() {
  const pricing = createPricingService({ config: DEFAULTS, log: { warn() {} }, dataDir: null, now: () => Date.parse('2026-01-05T00:00:00Z') })
  return { pricing, definition: createCostProjectionDefinition({ pricing, config: DEFAULTS }) }
}

function ev(type, seq, time, data) {
  return { type, seq, time: Date.parse(time), data }
}

function applyAll(definition, events) {
  let state = definition.init({}, 0)
  for (const event of events) state = definition.apply(state, event)
  return state
}

test('a successful turn is priced at the request time with the legal workday peak rule', () => {
  const { definition, pricing } = make()
  const state = applyAll(definition, [
    ev('turn/start', 0, '2026-01-05T09:29:00+08:00', { turn: 1 }),
    ev('step/start', 1, '2026-01-05T09:30:00+08:00', { turn: 1, step: 1 }),
    ev('request/header', 2, '2026-01-05T09:30:00+08:00', { header: { config: { provider: 'deepseek', model: 'deepseek-flash' } } }),
    ev('assistant/message', 3, '2026-01-05T09:31:00+08:00', {
      turn: 1, step: 1, usage: { inputTokens: 12_000, cacheReadTokens: 48_000, outputTokens: 2_000 },
      message: { id: 'message-1', source: { provider: 'deepseek', model: 'deepseek-flash' } },
    }),
    ev('turn/end', 4, '2026-01-05T09:32:00+08:00', { turn: 1, reason: { kind: 'completed' } }),
  ])
  const view = definition.wire.view(state)
  assert.equal(view.turns.length, 1)
  assert.equal(view.turns[0].cost.cny, 0.04192)
  assert.equal(view.turns[0].cost.usd, 0.006288)
  assert.equal(view.turns[0].peak.requests, 1)
  assert.equal(view.turns[0].messageId, 'message-1')
  assert.equal(view.totals.requests, 1)
  const bucket = view.turns[0].bucketCost.cny
  assert.ok(Math.abs(bucket.miss - 0.024) < 1e-12)
  assert.ok(Math.abs(bucket.hit - 0.00192) < 1e-12)
  assert.ok(Math.abs(bucket.out - 0.016) < 1e-12)
  assert.equal(bucket.write, 0)
  assert.ok(Math.abs(view.totals.bucketCost.cny.miss - 0.024) < 1e-12)
  assert.equal(view.turns[0].partsPriced, 1)
  assert.equal(view.meta.priceRevision, pricing.status().revision)
})

test('off-peak factor, maintenance and running cost use separate buckets', () => {
  const { definition } = make()
  const state = applyAll(definition, [
    ev('turn/start', 0, '2026-01-05T13:00:00+08:00', { turn: 1 }),
    ev('step/start', 1, '2026-01-05T13:00:00+08:00', { turn: 1, step: 1 }),
    ev('request/header', 2, '2026-01-05T13:00:00+08:00', { header: { config: { provider: 'deepseek', model: 'deepseek-flash' } } }),
    ev('assistant/message', 3, '2026-01-05T13:01:00+08:00', {
      turn: 1, step: 1, usage: { inputTokens: 1_000_000, outputTokens: 0 },
      message: { source: { provider: 'deepseek', model: 'deepseek-flash' } },
    }),
  ])
  const view = definition.wire.view(state)
  assert.equal(view.turns.length, 0)
  assert.equal(view.busy, true)
  assert.equal(view.running.turn, 1)
  assert.equal(view.running.cost.cny, 1)
  assert.equal(view.totals.requests, 1)
  const withMaintenance = definition.apply(state, ev('compaction/summary', 4, '2026-01-05T13:02:00+08:00', {
    provider: 'deepseek', model: 'deepseek-flash', usage: { inputTokens: 1_000_000, outputTokens: 0 },
  }))
  const after = definition.wire.view(withMaintenance)
  assert.equal(after.totals.maintenance.cny, 1)
  assert.equal(after.totals.cost.cny, 2)
})

test('fork prefix is skipped and failed attempts with stream usage count', () => {
  const { definition } = make()
  let state = definition.init({}, 2)
  state = definition.apply(state, ev('assistant/message', 0, '2026-01-05T09:30:00+08:00', {
    turn: 1, step: 1, usage: { inputTokens: 1_000_000, outputTokens: 0 },
    message: { source: { provider: 'deepseek', model: 'deepseek-flash' } },
  }))
  assert.equal(definition.wire.view(state).totals.requests, 0)
  state = definition.apply(state, ev('step/start', 2, '2026-01-05T09:30:00+08:00', { turn: 1, step: 1 }))
  state = definition.apply(state, ev('request/header', 3, '2026-01-05T09:30:00+08:00', { header: { config: { provider: 'deepseek', model: 'deepseek-flash' } } }))
  state = definition.apply(state, ev('assistant/attempt', 4, '2026-01-05T09:31:00+08:00', {
    turn: 1, step: 1, stream: [{ type: 'chunk', chunk: { type: 'usage', usage: { inputTokens: 1_000_000, outputTokens: 0 } } }],
  }))
  state = definition.apply(state, ev('turn/end', 5, '2026-01-05T09:32:00+08:00', { turn: 1, reason: { kind: 'error' } }))
  const view = definition.wire.view(state)
  assert.equal(view.totals.requests, 1)
  assert.equal(view.turns[0].cost.cny, 2)
})

test('detail groups attempts and exposes the rules', () => {
  const { definition, pricing } = make()
  const state = applyAll(definition, [
    ev('step/start', 0, '2026-01-05T09:30:00+08:00', { turn: 1, step: 1 }),
    ev('request/header', 1, '2026-01-05T09:30:00+08:00', { header: { config: { provider: 'deepseek', model: 'deepseek-flash' } } }),
    ev('assistant/message', 2, '2026-01-05T09:31:00+08:00', {
      turn: 1, step: 1, usage: { inputTokens: 12_000, cacheReadTokens: 48_000, outputTokens: 2_000 },
      message: { source: { provider: 'deepseek', model: 'deepseek-flash' } },
    }),
    ev('turn/end', 3, '2026-01-05T09:32:00+08:00', { turn: 1, reason: { kind: 'completed' } }),
  ])
  const detail = buildCostDetail(state, { pricing, costConfig: DEFAULTS.cost }, 1)
  assert.equal(detail.groups.length, 1)
  assert.equal(detail.groups[0].role, 'self')
  assert.equal(detail.groups[0].attempts[0].priced, true)
  assert.equal(detail.rules.workdayRule, 'legal')
  assert.equal(detail.summary.cost.cny, 0.04192)
  assert.equal(buildCostDetail(state, { pricing, costConfig: DEFAULTS.cost }, 99), null)
})

test('subagent facts are aggregated into parent turns and split from self cost', () => {
  const pricing = createPricingService({ config: DEFAULTS, log: { warn() {} }, dataDir: null, now: () => 0 })
  const childFacts = {
    turns: [{
      turn: 1,
      attempts: [{
        at: Date.parse('2026-01-05T09:31:00+08:00'), atSource: 'step',
        provider: 'deepseek', model: 'deepseek-flash',
        tokens: { miss: 1_000_000, hit: 0, write: 0, out: 0, reasoning: 0 },
      }],
    }],
    maintenance: [],
  }
  const definition = createCostProjectionDefinition({
    pricing,
    config: DEFAULTS,
    subagents: {
      collect: () => ({
        children: [{ sessionId: 'child', name: 'child', depth: 1, createdTurn: 1, running: false, facts: childFacts }],
        coverage: 'full',
        ledgerRevision: '1',
      }),
    },
  })
  let state = definition.init({ id: 'root' }, 0)
  state = definition.apply(state, ev('step/start', 0, '2026-01-05T09:30:00+08:00', { turn: 1, step: 1 }))
  state = definition.apply(state, ev('request/header', 1, '2026-01-05T09:30:00+08:00', { header: { config: { provider: 'deepseek', model: 'deepseek-flash' } } }))
  state = definition.apply(state, ev('assistant/message', 2, '2026-01-05T09:30:30+08:00', {
    turn: 1, step: 1, usage: { inputTokens: 1_000_000, outputTokens: 0 },
    message: { source: { provider: 'deepseek', model: 'deepseek-flash' } },
  }))
  state = definition.apply(state, ev('turn/end', 3, '2026-01-05T09:32:00+08:00', { turn: 1, reason: { kind: 'completed' } }))
  const view = definition.wire.view(state)
  assert.equal(view.turns[0].cost.cny, 4) // self 2 + child 2 at peak
  assert.equal(view.turns[0].selfCost.cny, 2)
  assert.equal(view.turns[0].subCost.cny, 2)
  assert.equal(view.totals.subagents.sessions, 1)
  assert.equal(view.meta.subagentCoverage, 'full')
  assert.equal(view.totals.subCost.cny, 2)
  assert.equal(view.totals.selfCost.cny, 2)
})

test('unattributed child costs stay in the session total but not in a turn', () => {
  const pricing = createPricingService({ config: DEFAULTS, log: { warn() {} }, dataDir: null, now: () => 0 })
  const definition = createCostProjectionDefinition({
    pricing,
    config: DEFAULTS,
    subagents: {
      collect: () => ({
        children: [{
          sessionId: 'child', name: 'child', depth: 1, createdTurn: null, running: false,
          facts: { turns: [{ turn: 9, attempts: [{ at: Date.parse('2026-01-05T13:00:00+08:00'), provider: 'deepseek', model: 'deepseek-flash', tokens: { miss: 1_000_000, hit: 0, write: 0, out: 0 } }] }], maintenance: [] },
        }],
        coverage: 'partial',
        ledgerRevision: '2',
      }),
    },
  })
  let state = definition.init({ id: 'root' }, 0)
  state = definition.apply(state, ev('step/start', 0, '2026-01-05T09:30:00+08:00', { turn: 1, step: 1 }))
  state = definition.apply(state, ev('turn/end', 1, '2026-01-05T09:31:00+08:00', { turn: 1, reason: { kind: 'completed' } }))
  const view = definition.wire.view(state)
  assert.equal(view.busy, false)
  assert.equal(view.turns[0].cost.cny, 0)
  assert.equal(view.totals.subCost.cny, 1)
  assert.deepEqual(view.totals.subagents.unattributed, { cny: 1, usd: 0.15 })
  assert.equal(view.meta.subagentCoverage, 'partial')
})

test('the wire carries the last assistant message id of a turn for footer placement', () => {
  const { definition } = make()
  const state = applyAll(definition, [
    ev('turn/start', 0, '2026-01-05T09:29:00+08:00', { turn: 1 }),
    ev('step/start', 1, '2026-01-05T09:30:00+08:00', { turn: 1, step: 1 }),
    ev('request/header', 2, '2026-01-05T09:30:00+08:00', { header: { config: { provider: 'deepseek', model: 'deepseek-flash' } } }),
    ev('assistant/message', 3, '2026-01-05T09:31:00+08:00', {
      turn: 1, step: 1, usage: { inputTokens: 1_000, outputTokens: 100 },
      message: { id: 'message-early', source: { provider: 'deepseek', model: 'deepseek-flash' } },
    }),
    ev('assistant/message', 4, '2026-01-05T09:31:30+08:00', {
      turn: 1, step: 2, usage: { inputTokens: 2_000, outputTokens: 200 },
      message: { id: 'message-last', source: { provider: 'deepseek', model: 'deepseek-flash' } },
    }),
    ev('turn/end', 5, '2026-01-05T09:32:00+08:00', { turn: 1, reason: { kind: 'completed' } }),
  ])
  const view = definition.wire.view(state)
  assert.equal(view.turns[0].messageId, 'message-last')
})

test('a zero-price catalog model is counted as free, never as unpriced', () => {
  const { definition, pricing } = make()
  // The catalog keeps zero-price models as flagged rules: a known price of 0
  // must not read as "we could not price this".
  pricing.setCatalogRules([{
    match: { provider: 'nvidia', model: ['nvidia/nemotron-3-ultra-550b-a55b'] },
    currency: 'USD',
    unitSize: 1_000_000,
    prices: { inputMiss: 0, inputHit: 0, cacheWrite: 0, output: 0 },
    source: 'dsh-catalog',
    zeroCost: true,
  }], { version: 'test', providers: 1, models: 1 })

  const state = applyAll(definition, [
    ev('turn/start', 0, '2026-01-05T09:29:00+08:00', { turn: 1 }),
    ev('step/start', 1, '2026-01-05T09:30:00+08:00', { turn: 1, step: 1 }),
    ev('request/header', 2, '2026-01-05T09:30:00+08:00', { header: { config: { provider: 'nvidia', model: 'nvidia/nemotron-3-ultra-550b-a55b' } } }),
    ev('assistant/message', 3, '2026-01-05T09:31:00+08:00', {
      turn: 1,
      step: 1,
      usage: { inputTokens: 10_000, outputTokens: 1_000 },
      message: { id: 'message-free', source: { provider: 'nvidia', model: 'nvidia/nemotron-3-ultra-550b-a55b' } },
    }),
    ev('turn/end', 4, '2026-01-05T09:32:00+08:00', { turn: 1, reason: { kind: 'completed' } }),
  ])
  const view = definition.wire.view(state)
  assert.equal(view.totals.requests, 1)
  assert.equal(view.totals.free, 1)
  assert.equal(view.totals.unpriced.requests, 0)
  assert.deepEqual(view.totals.unpriced.models, [])
  assert.equal(view.totals.cost.cny, 0)
  assert.equal(view.turns[0].free, 1)
  assert.equal(view.costByTurn[1].free, 1)
  const row = view.totals.byModel['nvidia/nvidia/nemotron-3-ultra-550b-a55b']
  assert.equal(row.free, 1)
  assert.equal(row.cost.cny, 0)
})
