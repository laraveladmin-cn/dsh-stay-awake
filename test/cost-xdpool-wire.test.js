import assert from 'node:assert/strict'
import { test } from 'node:test'

import { createCostProjectionDefinition, buildCostDetail } from '../lib/cost/projection.js'
import { createPricingService } from '../lib/cost/service.js'
import { normalizeConfig } from '../lib/config.js'

/**
 * Wire-level tests: everything above `buildView` used to be exercised only by
 * unit tests on the pure helpers, which is exactly how the credits reached
 * `unitMix` but never the turn summary / dock / detail rows the UI reads.
 * These build a real projection and assert on the ACTUAL wire the client gets.
 */

function meter({ gift = true, calibration = {}, plan = 'standard', perCredit = 0.0175 } = {}) {
  return {
    isXdpoolProvider: (provider) => typeof provider === 'string' && provider.startsWith('xdpool'),
    kForModel: (model) => calibration[model] ?? 1,
    perCredit: () => perCredit,
    status: () => ({
      available: true,
      probed: true,
      plan,
      cnyPerCredit: perCredit,
      calibrationDay: '2026-12-10',
      calibration,
      samples: {},
      gift: { gift, reason: gift ? 'package-name' : null },
      coverage: { models: 34, priced: 11 },
      lastError: null,
      timezone: 'Asia/Shanghai',
    }),
  }
}

async function project({ turns, meterOptions } = {}) {
  const config = normalizeConfig({ cost: { xdpool: { plan: 'standard' } } }).config
  const pricing = createPricingService({
    config, log: { warn() {}, info() {} }, dataDir: null, now: Date.now,
    fetchImpl: async () => { throw new Error('offline') },
  })
  pricing.setXdpoolState(meter(meterOptions))
  const projection = createCostProjectionDefinition({ pricing, config, subagents: null })
  const at = Date.parse('2026-12-11T23:50:00+08:00')
  const event = (type, data, seq, time) => ({ type, data, seq, time })
  let state = projection.init({ id: 'wire' }, 0)
  let seq = 0
  for (const [index, spec] of (turns ?? [
    { provider: 'xdpool', model: 'deepseek-v4.1-flash', miss: 21753, out: 107 },
  ]).entries()) {
    const turn = index + 1
    const time = at + index * 10_000
    state = projection.apply(state, event('turn/start', { turn }, ++seq, time))
    state = projection.apply(state, event('step/start', { turn, step: 1 }, ++seq, time))
    state = projection.apply(state, event('request/header', {
      header: { config: { provider: spec.provider, model: spec.model } },
    }, ++seq, time))
    state = projection.apply(state, event('assistant/message', {
      turn, step: 1,
      usage: {
        inputTokens: spec.miss,
        outputTokens: spec.out,
        ...(spec.cacheRead === undefined ? {} : { cacheReadTokens: spec.cacheRead }),
      },
      message: {
        id: `m${turn}`,
        source: {
          provider: spec.provider,
          model: spec.model,
          ...(spec.servedModel === undefined
            ? {}
            : { replayState: { response: { responseModel: spec.servedModel } } }),
        },
      },
    }, ++seq, time + 1000))
    state = projection.apply(state, event('turn/end', { turn, reason: { kind: 'done' } }, ++seq, time + 2000))
  }
  const view = projection.wire.view(state)
  const detailFor = (turn) => buildCostDetail(state, { pricing, costConfig: config.cost, subagents: null }, turn, 'self')
  const detail = detailFor(1)
  pricing.dispose()
  return { view, detail, detailFor }
}

test('a credit turn carries credits on the TURN summary (turn footer path)', async () => {
  const { view } = await project()
  const turn = view.turns[0]
  assert.ok(turn.points !== undefined, 'the turn summary must carry a points block')
  assert.ok(turn.points.total > 0, `credits must be non-zero, got ${turn.points.total}`)
  assert.equal(turn.points.requests, 1)
  assert.equal(turn.unit, 'points')
})

test('the compact costByTurn entry carries credits too', async () => {
  const { view } = await project()
  const compact = view.costByTurn[1]
  assert.ok(compact.points !== undefined, 'costByTurn is a render path; it needs points')
  assert.ok(compact.points.total > 0)
  assert.equal(compact.unit, 'points')
})

test('the gift verdict reaches the wire so 免 can render', async () => {
  const { view } = await project()
  assert.equal(view.unitMix.gift, true, 'unitMix.gift drives the 免 badge')
  assert.equal(view.turns[0].gift, true, 'the turn summary needs it too')
  assert.equal(view.meta.xdpool.gift, true)
  assert.equal(view.meta.xdpool.giftReason, 'package-name')
})

test('the gift verdict is false when any account is paid', async () => {
  const { view } = await project({ meterOptions: { gift: false } })
  assert.equal(view.unitMix.gift, false)
  assert.equal(view.turns[0].gift, false)
})

test('the panel gets plan, rate, calibration day and coverage', async () => {
  const { view } = await project({
    meterOptions: { calibration: { 'deepseek-v4.1-flash': 2.567 } },
  })
  const meta = view.meta.xdpool
  assert.equal(meta.plan, 'standard')
  assert.equal(meta.cnyPerCredit, 0.0175)
  assert.equal(meta.calibrationDay, '2026-12-10')
  assert.equal(meta.calibrated, 1)
  assert.equal(meta.coverage.priced, 11)
  assert.equal(meta.calibration['deepseek-v4.1-flash'], 2.567)
  // With a calibration the credits are no longer flagged as estimates.
  assert.equal(view.unitMix.points.estimated, false)
})

test('an uncalibrated meter marks the credits as estimated', async () => {
  const { view } = await project()
  assert.equal(view.unitMix.points.estimated, true)
  assert.equal(view.turns[0].points.estimated, true)
})

test('the turn detail rows price credits on the credit branch', async () => {
  const { detail } = await project()
  const row = detail.groups[0].attempts[0]
  assert.equal(row.unit, 'points', 'a detail row must report its own unit')
  assert.ok(row.credits > 0, 'the detail row must carry the credit figure')
  assert.equal(row.priced, true)
  assert.equal(row.gift, true)
  assert.equal(row.pricing.source, 'credit-formula')
})

test('a mixed session keeps the two units separate on every surface', async () => {
  const { view, detail } = await project({
    turns: [
      { provider: 'deepseek', model: 'deepseek-flash', miss: 1000, out: 500 },
      { provider: 'xdpool', model: 'deepseek-v4.1-flash', miss: 21753, out: 107 },
    ],
  })
  assert.equal(view.unitMix.display, 'mixed')
  assert.equal(view.unitMix.points.requests, 1)
  assert.equal(view.unitMix.money.requests, 1)
  // Turn 1 is money, turn 2 is credits: each turn states its own unit.
  assert.equal(view.turns[0].unit, 'money')
  assert.equal(view.turns[1].unit, 'points')
  assert.equal(view.turns[1].points.requests, 1)
  assert.equal(view.turns[0].points.requests, 0)
  // byModel rows carry per-lane units, never a summed figure.
  assert.equal(view.totals.byModel['xdpool/deepseek-v4.1-flash'].unit, 'points')
  assert.equal(view.totals.byModel['deepseek/deepseek-flash'].unit, 'money')
  assert.ok(view.totals.byModel['xdpool/deepseek-v4.1-flash'].points.total > 0)
})

test('a money-only session reports no credits anywhere', async () => {
  const { view } = await project({
    turns: [{ provider: 'deepseek', model: 'deepseek-flash', miss: 1000, out: 500 }],
  })
  assert.equal(view.unitMix.points.requests, 0)
  assert.equal(view.turns[0].unit, 'money')
  assert.equal(view.turns[0].points.requests, 0)
  // A money session is never labelled 免.
  assert.equal(view.turns[0].gift, false)
})

test('a routing preset prices through servedModel on every surface', async () => {
  const { view, detail } = await project({
    turns: [{ provider: 'xdpool', model: 'auto', servedModel: 'deepseek-v4.1-flash', miss: 21753, out: 107 }],
  })
  assert.ok(view.turns[0].points.total > 0, 'the turn footer must show credits for a preset')
  assert.equal(view.turns[0].points.unpriced, 0)
  const row = detail.groups[0].attempts[0]
  assert.ok(row.credits > 0, 'the detail row must price the served model')
  assert.equal(row.model, 'auto', 'but it still reports the id the user picked')
  assert.equal(row.servedModel, 'deepseek-v4.1-flash')
})

test('the real pool (all gift packages) labels the money half 免', async () => {
  // The packages actually present on this machine: English grant names plus the
  // Chinese referral/campaign bundles. Before `bonus` was added to the pattern,
  // the English account judged `unknown` and the whole pool lost its label.
  const { detectGift } = await import('../lib/cost/xdpool-gift.js')
  const { readStatus } = await import('../lib/cost/xdpool-client.js')
  const status = readStatus({
    accounts: [
      { id: 'a', label: 'x', credits: { total: 137, packages: [
        { packageName: 'Bonus Pack' }, { packageName: 'Buddy AI Check-in Bonus Credits' }] } },
      { id: 'b', label: 'zhang', credits: { total: 0, packages: [
        { packageName: 'Buddy AI个人拉新权益包' }, { packageName: 'Buddy AI个人国内运营裂变包' }] } },
      { id: 'c', label: 'ling', credits: { total: 2853, packages: [
        { packageName: 'Buddy AI个人国内运营裂变包' }] } },
    ],
    models: [{ id: 'deepseek-v4.1-flash' }],
  })
  assert.deepEqual(detectGift({ accounts: status.accounts, plan: 'standard', giftBadge: 'auto' }), {
    gift: true,
    reason: 'package-name',
  })
  // One paid account anywhere suppresses the label (conservative by design).
  const withPaid = readStatus({
    accounts: [
      ...status.accounts.map((account) => ({ id: account.id, label: account.label, credits: { total: account.total, packages: account.packages.map((pack) => ({ packageName: pack.name })) } })),
      { id: 'd', label: 'paid', credits: { total: 1, packages: [{ packageName: 'Buddy AI标准版' }] } },
    ],
    models: [],
  })
  assert.equal(detectGift({ accounts: withPaid.accounts, plan: 'standard', giftBadge: 'auto' }).gift, false)
})

test('a mixed session reports its units on the session mix the dock reads', async () => {
  const { view } = await project({
    turns: [
      { provider: 'deepseek', model: 'deepseek-flash', miss: 5000, out: 800 },
      { provider: 'xdpool', model: 'deepseek-v4.1-flash', miss: 21753, out: 107 },
    ],
  })
  // `CostDock` builds its summary from `unitMix`; the credit half must be there
  // AND carry its money equivalent for `money` mode to merge (§3.9.2).
  const mix = view.unitMix
  assert.equal(mix.display, 'mixed')
  assert.ok(mix.points.total > 0)
  assert.ok(typeof mix.points.cny === 'number' && mix.points.cny > 0)
  assert.equal(mix.money.requests, 1)
  assert.equal(mix.gift, true)
})

test('a real multi-provider session keeps every lane priced on its own branch', async () => {
  // Reproduces the shape of a live session: several xdpool lanes (including the
  // `xdpool-global` variant) interleaved with a money provider, plus a model the
  // upstream coefficient table does not cover (`glm-5.4`).
  const { view, detailFor } = await project({
    turns: [
      { provider: 'xdpool', model: 'kimi-k3.1-pro', miss: 12000, out: 900 },
      { provider: 'xdpool-global', model: 'deepseek-v4.1-flash', miss: 9000, out: 400 },
      { provider: 'xdpool', model: 'glm-5.4', miss: 3000, out: 200 },
      { provider: 'trae', model: 'glm-5.4', miss: 2000, out: 300 },
    ],
  })
  // Three credit lanes + one money lane → a mixed session, never summed.
  assert.equal(view.unitMix.display, 'mixed')
  assert.equal(view.unitMix.points.requests, 3)
  assert.equal(view.unitMix.money.requests, 1)
  assert.ok(view.unitMix.points.total > 0)
  // `xdpool-global` is a credit lane too — the second provider id must be
  // recognised, or its turns silently fall to the money branch.
  assert.equal(view.currentRoute.unit, 'money', 'the last route was the money lane')
  // The uncovered model is reported as unpriced, never as a confident zero.
  assert.equal(view.totals.byModel['xdpool/glm-5.4'].points.unpriced, 1)
  assert.equal(view.totals.byModel['xdpool/glm-5.4'].points.total, 0)
  // The covered models still price normally.
  assert.ok(view.totals.byModel['xdpool/kimi-k3.1-pro'].points.total > 0)
  assert.ok(view.totals.byModel['xdpool-global/deepseek-v4.1-flash'].points.total > 0)
  // The detail rows state each lane's unit, per turn.
  assert.equal(detailFor(1).groups[0].attempts[0].unit, 'points')
  assert.equal(detailFor(2).groups[0].attempts[0].unit, 'points', 'xdpool-global is a credit lane')
  assert.equal(detailFor(3).groups[0].attempts[0].unit, 'points')
  assert.equal(detailFor(4).groups[0].attempts[0].unit, null, 'the money lane has no credit unit')
})

test('an uncovered model is counted as unpriced, not as free', async () => {
  const { view } = await project({
    turns: [{ provider: 'xdpool', model: 'glm-5.4', miss: 3000, out: 200 }],
  })
  // Upstream publishes no coefficient for this model and marks it unpriced too.
  assert.equal(view.unitMix.points.unpriced, 1)
  assert.equal(view.unitMix.points.total, 0)
  // `unpriced` is NOT `free`: a free model is a known zero.
  assert.equal(view.unitMix.points.free, 0)
  assert.ok(view.totals.unpriced.models.includes('xdpool/glm-5.4'))
})

test('a turn summary carries its money request count so 免 can be suppressed', async () => {
  // §3.7.3 rule 2 applies per turn too: a turn that paid real money alongside
  // credits must not read as all-gift. The badge logic keys off
  // `money.requests`, so the wire has to carry it.
  const { view } = await project({
    turns: [
      { provider: 'xdpool', model: 'deepseek-v4.1-flash', miss: 21753, out: 107 },
      { provider: 'deepseek', model: 'deepseek-flash', miss: 1000, out: 500 },
    ],
  })
  assert.equal(view.turns[0].money.requests, 0, 'a credit-only turn has no money request')
  assert.equal(view.turns[1].money.requests, 1, 'a money-only turn reports one')
  assert.equal(view.costByTurn[1].money.requests, 0, 'the compact path carries it too')
  assert.equal(view.costByTurn[2].money.requests, 1)
  // A money-only turn is never labelled gift even in a gift-funded pool.
  assert.equal(view.turns[1].gift, false)
})

test('a money-only session is byte-identical with and without the credit meter', async () => {
  // A6 zero regression: attaching the xdpool meter must not move a single
  // figure on a session that never touched a credit lane.
  const { createPricingService } = await import('../lib/cost/service.js')
  const { createCostProjectionDefinition } = await import('../lib/cost/projection.js')
  const { normalizeConfig } = await import('../lib/config.js')
  const config = normalizeConfig({}).config
  const at = Date.parse('2026-12-11T23:50:00+08:00')
  const ev = (type, data, seq, time) => ({ type, data, seq, time })

  const run = (attach) => {
    const pricing = createPricingService({
      config, log: { warn() {}, info() {} }, dataDir: null, now: Date.now,
      fetchImpl: async () => { throw new Error('offline') },
    })
    if (attach) {
      pricing.setXdpoolState({
        isXdpoolProvider: (provider) => provider === 'xdpool' || provider === 'xdpool-global',
        kForModel: () => 2.567,
        perCredit: () => 0.0175,
        status: () => ({
          available: true, probed: true, plan: 'standard', cnyPerCredit: 0.0175,
          calibrationDay: '2026-12-11', calibration: {}, samples: {},
          gift: { gift: true }, coverage: { models: 34, priced: 11 },
          lastError: null, timezone: 'Asia/Shanghai',
        }),
      })
    }
    const projection = createCostProjectionDefinition({ pricing, config, subagents: null })
    let state = projection.init({ id: 'z' }, 0)
    let seq = 0
    for (const turn of [1, 2, 3]) {
      const time = at + turn * 60_000
      state = projection.apply(state, ev('turn/start', { turn }, ++seq, time))
      state = projection.apply(state, ev('step/start', { turn, step: 1 }, ++seq, time))
      state = projection.apply(state, ev('request/header', { header: { config: { provider: 'deepseek', model: 'deepseek-flash' } } }, ++seq, time))
      state = projection.apply(state, ev('assistant/message', {
        turn, step: 1, usage: { inputTokens: 5000 + turn * 100, outputTokens: 800 },
        message: { id: `m${turn}`, source: { provider: 'deepseek', model: 'deepseek-flash' } },
      }, ++seq, time + 1000))
      state = projection.apply(state, ev('turn/end', { turn, reason: { kind: 'done' } }, ++seq, time + 2000))
    }
    const view = projection.wire.view(state)
    pricing.dispose()
    return view
  }

  const without = run(false)
  const withMeter = run(true)
  assert.deepEqual(withMeter.totals.cost, without.totals.cost)
  assert.deepEqual(withMeter.totals.selfCost, without.totals.selfCost)
  assert.equal(withMeter.totals.requests, without.totals.requests)
  assert.deepEqual(withMeter.turns.map((turn) => turn.cost), without.turns.map((turn) => turn.cost))
  assert.deepEqual(withMeter.turns.map((turn) => turn.unit), ['money', 'money', 'money'])
  assert.deepEqual(withMeter.turns.map((turn) => turn.gift), [false, false, false])
  assert.equal(withMeter.unitMix.points.requests, 0)
  assert.equal(withMeter.unitMix.display, 'money')
  assert.deepEqual(withMeter.currentRoute, { provider: 'deepseek', model: 'deepseek-flash', unit: 'money' })
})

test('the panel gets the gateway charge for the day it can actually compare', async () => {
  // A8: the panel must show what the gateway charged next to our estimate.
  // Yesterday can be empty (fresh restart), so the meter falls back to the most
  // recent day that HAS rows — otherwise the row reads "charged 0".
  const { createXdpoolMeter } = await import('../lib/cost/xdpool-meter.js')
  const { normalizeConfig } = await import('../lib/config.js')
  const config = normalizeConfig({ cost: { xdpool: { plan: 'standard' } } }).config
  const nowMs = Date.parse('2026-12-12T10:00:00+08:00')
  const body = {
    // Yesterday empty, today charged — the exact fresh-restart shape.
    days: {
      '2026-12-12': [
        { accountId: 'a', model: 'deepseek-v4.1-flash', spent: 208.25, requests: 4 },
        { accountId: 'b', model: 'glm-5.4', spent: 1199.16, requests: 1 },
        { accountId: 'b', model: 'glm-5.4', spent: 2566.09, requests: 1 },
      ],
    },
  }
  const client = {
    async status() {
      return { accounts: [{ id: 'a', label: 'a', total: 1, packages: [{ name: 'Buddy AI个人拉新权益包', monthly: false }] }], models: ['deepseek-v4.1-flash'] }
    },
    async usage() { return { calls: 0, entries: [] } },
    async spendReport() { return body },
  }
  const meter = createXdpoolMeter({ client, config, log: {}, now: () => nowMs })
  await meter.probe()
  const status = meter.status()
  assert.equal(status.authorities.day, '2026-12-12', 'must fall back to the day that has rows')
  assert.equal(status.authorities.total, 3973.5, 'total sums every model row')
  assert.equal(status.authorities.byModel['glm-5.4'], 3765.25, 'rows for one model are summed')
  assert.equal(status.authorities.byModel['deepseek-v4.1-flash'], 208.25)
  meter.dispose()
})

test('the panel receives marginal and reset cost inputs for a gift session', async () => {
  const { view } = await project()
  const meta = view.meta.xdpool
  // A17: a gift session needs both readings. Marginal is always 0 (the money
  // was not spent); reset is the converted value of the credits.
  assert.equal(meta.gift, true)
  assert.ok(meta.giftReason === 'package-name')
  assert.ok(typeof view.unitMix.points.cny === 'number' && view.unitMix.points.cny > 0,
    'reset cost is the credits converted at the plan rate')
})

test('every xdpool lane prices in credits, not money', async () => {
  // dsh-xdpool 3.3.1 also registers `xdpool-free`, `xdpool-aggregate` and
  // `xdpool-magpie`. Classifying only the two documented ids sent the others to
  // the money branch, which has no rule for them — so those turns read
  // "unpriced" instead of showing credits.
  const lanes = ['xdpool', 'xdpool-global', 'xdpool-aggregate', 'xdpool-magpie']
  for (const lane of lanes) {
    const { view } = await project({
      turns: [{ provider: lane, model: 'deepseek-v4.1-flash', miss: 21753, out: 107 }],
    })
    assert.equal(view.turns[0].unit, 'points', `${lane} must bill in credits`)
    assert.ok(view.turns[0].points.total > 0, `${lane} must produce a credit figure`)
    assert.equal(view.unitMix.money.requests, 0, `${lane} must not count as a money request`)
    assert.equal(view.currentRoute.unit, 'points')
  }
})

test('a non-xdpool provider that merely starts with "xd" stays on money', async () => {
  const { view } = await project({
    turns: [{ provider: 'xd', model: 'deepseek-flash', miss: 1000, out: 500 }],
  })
  assert.equal(view.turns[0].unit, 'money')
  assert.equal(view.unitMix.points.requests, 0)
})

test('subagent credit usage counts into the parent session (A14)', async () => {
  // A14: a subagent that runs xdpool must contribute its credits to the parent
  // session with the same formula. The child's attempts arrive through the
  // `subagents` provider, not the parent's event stream.
  const { createCostProjectionDefinition } = await import('../lib/cost/projection.js')
  const { createPricingService } = await import('../lib/cost/service.js')
  const { normalizeConfig } = await import('../lib/config.js')
  const config = normalizeConfig({}).config
  const pricing = createPricingService({
    config, log: { warn() {}, info() {} }, dataDir: null, now: Date.now,
    fetchImpl: async () => { throw new Error('offline') },
  })
  pricing.setXdpoolState(meter({ gift: true }))

  const childAttempt = {
    at: Date.parse('2026-12-11T23:50:00+08:00'),
    provider: 'xdpool',
    model: 'deepseek-v4.1-flash',
    tokens: { miss: 10000, hit: 0, write: 0, out: 0 },
  }
  // The child was created on the parent's turn 1, so its attempts fold into it.
  const subagents = {
    collect: () => ({
      children: [{
        sessionId: 'child-1',
        name: 'helper',
        depth: 1,
        createdTurn: 1,
        running: false,
        external: false,
        facts: { turns: [{ turn: 1, attempts: [childAttempt] }], maintenance: [] },
      }],
      coverage: 'full',
      ledgerRevision: 'r1',
    }),
  }
  const projection = createCostProjectionDefinition({ pricing, config, subagents })
  const at = childAttempt.at
  const ev = (type, data, seq, time) => ({ type, data, seq, time })
  let state = projection.init({ id: 'parent' }, 0)
  state = projection.apply(state, ev('turn/start', { turn: 1 }, 1, at))
  state = projection.apply(state, ev('step/start', { turn: 1, step: 1 }, 2, at))
  state = projection.apply(state, ev('request/header', {
    header: { config: { provider: 'xdpool', model: 'deepseek-v4.1-flash' } },
  }, 3, at))
  // The parent itself only ran a tiny credit turn; most credits come from the child.
  state = projection.apply(state, ev('assistant/message', {
    turn: 1, step: 1, usage: { inputTokens: 1000, outputTokens: 50 },
    message: { id: 'm1', source: { provider: 'xdpool', model: 'deepseek-v4.1-flash' } },
  }, 4, at + 500))
  state = projection.apply(state, ev('turn/end', { turn: 1, reason: { kind: 'done' } }, 5, at + 1000))
  const view = projection.wire.view(state)
  pricing.dispose()

  // Parent alone would be ~10× smaller; the child's 10000 miss is the bulk.
  const childCredits = view.totals.byModel['xdpool/deepseek-v4.1-flash']
  assert.ok(childCredits !== undefined, 'both attempts share one byModel row')
  assert.equal(childCredits.requests, 2, 'parent + child both counted')
  // Parent (1000 miss / 50 out) + child (10000 miss) at deepseek-v4.1-flash
  // rates: 14.29/M in, 57.1/M out → 0.017145 + 0.1429 = 0.160045 credits.
  assert.ok(
    Math.abs(view.unitMix.points.total - 0.160045) < 1e-6,
    `parent + child credits must sum exactly, got ${view.unitMix.points.total}`,
  )
  // Turn 1 carries the child's credits in its own summary too.
  assert.equal(view.turns[0].points.requests >= 2, true, 'the turn summary includes the child attempt')
  // Subagent scope is reported separately.
  assert.deepEqual(view.totals.cost.cny > 0, true)
  assert.equal(view.totals.subCost.cny > 0, true, 'the child portion is attributed to subCost')
})

test('a cached turn costs far less than a fresh one at the same token count (A9)', async () => {
  // A9: the formula must honour the cache coefficient, or the cache discount
  // (49× on deepseek-v4.1-flash) disappears and credit ratios get flattened.
  const { view } = await project({
    turns: [
      // Same total tokens, different cache split.
      { provider: 'xdpool', model: 'deepseek-v4.1-flash', miss: 20000, out: 0 },
      { provider: 'xdpool', model: 'deepseek-v4.1-flash', miss: 0, out: 0, cacheRead: 20000 },
    ],
  })
  const fresh = view.turns[0].points.total
  const cached = view.turns[1].points.total
  assert.ok(fresh > 0, 'the fresh turn costs credits')
  // 14.29 vs 0.29 per million → the cached turn is ~49× cheaper.
  assert.ok(cached < fresh / 20, `cached ${cached} must be far below fresh ${fresh}`)
  assert.ok(cached > 0, 'a cached read is not free')
})

test('≈ marks only the credits that relied on the raw formula (A11/A13)', async () => {
  // A globally-calibrated pool must not silence the estimate marker for a model
  // that has no factor of its own: the ≈ belongs to the rows that fell back to
  // k = 1, not to the pool as a whole.
  const { createXdpoolMeter } = await import('../lib/cost/xdpool-meter.js')
  const { createPricingService } = await import('../lib/cost/service.js')
  const { createCostProjectionDefinition, buildCostDetail } = await import('../lib/cost/projection.js')
  const { normalizeConfig } = await import('../lib/config.js')
  const config = normalizeConfig({}).config
  const at = Date.parse('2026-12-11T23:50:00+08:00')

  const run = async (calibration) => {
    const pricing = createPricingService({
      config, log: { warn() {}, info() {} }, dataDir: null, now: Date.now,
      fetchImpl: async () => { throw new Error('offline') },
    })
    pricing.setXdpoolState(meter({ gift: true, calibration }))
    const projection = createCostProjectionDefinition({ pricing, config, subagents: null })
    const ev = (type, data, seq, time) => ({ type, data, seq, time })
    let state = projection.init({ id: 'est' }, 0)
    let seq = 0
    const turns = [
      { provider: 'xdpool', model: 'kimi-k3.1-pro', miss: 1000, out: 100 },
      { provider: 'xdpool', model: 'deepseek-v4.1-flash', miss: 1000, out: 100 },
    ]
    turns.forEach((spec, index) => {
      const turn = index + 1
      const time = at + index * 10_000
      state = projection.apply(state, ev('turn/start', { turn }, ++seq, time))
      state = projection.apply(state, ev('step/start', { turn, step: 1 }, ++seq, time))
      state = projection.apply(state, ev('request/header', { header: { config: { provider: spec.provider, model: spec.model } } }, ++seq, time))
      state = projection.apply(state, ev('assistant/message', {
        turn, step: 1, usage: { inputTokens: spec.miss, outputTokens: spec.out },
        message: { id: `m${turn}`, source: { provider: spec.provider, model: spec.model } },
      }, ++seq, time + 1000))
      state = projection.apply(state, ev('turn/end', { turn, reason: { kind: 'done' } }, ++seq, time + 2000))
    })
    const view = projection.wire.view(state)
    pricing.dispose()
    return view
  }

  // Only kimi is calibrated → the deepseek turn is the one that needs ≈.
  const partial = await run({ 'kimi-k3.1-pro': 2.5 })
  assert.equal(partial.turns[0].points.estimated, false, 'a calibrated model is not an estimate')
  assert.equal(partial.turns[1].points.estimated, true, 'an uncalibrated model is')
  assert.equal(partial.unitMix.points.estimated, true, 'the session still contains an estimate')

  // Nothing calibrated → everything is an estimate.
  const none = await run({})
  assert.equal(none.turns[0].points.estimated, true)
  assert.equal(none.unitMix.points.estimated, true)

  // Both calibrated → no estimate marker anywhere.
  const all = await run({ 'kimi-k3.1-pro': 2.5, 'deepseek-v4.1-flash': 1.8 })
  assert.equal(all.turns[0].points.estimated, false)
  assert.equal(all.turns[1].points.estimated, false)
  assert.equal(all.unitMix.points.estimated, false)
})

test('without a meter an xdpool turn degrades to unpriced, never throws (A7)', async () => {
  // A7: xdpool absent, its routes failing, or `cost.enabled: false` must fall
  // back to the pre-feature behaviour — no credits, no crash, no invented price.
  const { createCostProjectionDefinition } = await import('../lib/cost/projection.js')
  const { createPricingService } = await import('../lib/cost/service.js')
  const { normalizeConfig } = await import('../lib/config.js')

  const run = (config) => {
    // No `setXdpoolState` at all: this is "xdpool not installed".
    const pricing = createPricingService({
      config, log: { warn() {}, info() {} }, dataDir: null, now: Date.now,
      fetchImpl: async () => { throw new Error('offline') },
    })
    const projection = createCostProjectionDefinition({ pricing, config, subagents: null })
    const at = Date.parse('2026-12-11T23:50:00+08:00')
    const ev = (type, data, seq, time) => ({ type, data, seq, time })
    let state = projection.init({ id: 'a7' }, 0)
    let seq = 0
    state = projection.apply(state, ev('turn/start', { turn: 1 }, ++seq, at))
    state = projection.apply(state, ev('step/start', { turn: 1, step: 1 }, ++seq, at))
    state = projection.apply(state, ev('request/header', {
      header: { config: { provider: 'xdpool', model: 'deepseek-v4.1-flash' } },
    }, ++seq, at))
    state = projection.apply(state, ev('assistant/message', {
      turn: 1, step: 1, usage: { inputTokens: 21753, outputTokens: 107 },
      message: { id: 'm1', source: { provider: 'xdpool', model: 'deepseek-v4.1-flash' } },
    }, ++seq, at + 500))
    state = projection.apply(state, ev('turn/end', { turn: 1, reason: { kind: 'done' } }, ++seq, at + 1000))
    const view = projection.wire.view(state)
    pricing.dispose()
    return view
  }

  // (a) cost statistics disabled. The projection still computes (the client
  // hides every cost surface via `setting.active`), but no credit path may run:
  // the meter is never attached, so the turn is just an unpriced money attempt.
  const disabled = run(normalizeConfig({ cost: { enabled: false } }).config)
  assert.equal(disabled.unitMix.points.requests, 0, 'no credits when the feature is off')
  assert.equal(disabled.meta.xdpool, null, 'no meter facts to report')
  assert.equal(disabled.turns[0].points.requests, 0)

  // (b) cost on, but no xdpool: the turn is not a credit lane any more.
  const absent = run(normalizeConfig({ cost: { xdpool: { mode: 'off' } } }).config)
  assert.equal(absent.unitMix.points.requests, 0, 'without a meter nothing bills in credits')
  assert.equal(absent.unitMix.display, 'money', 'the route falls back to the money branch')
  assert.equal(absent.currentRoute.unit, 'money')
  assert.equal(absent.turns[0].unpriced, 1, 'and the unknown model stays unpriced')
  assert.equal(absent.meta.xdpool, null)
})

test('a mixed session reports direct spend and credit value separately', async () => {
  // THE accounting invariant for a session that mixes credit lanes with
  // direct-API lanes: `totals.cost` is the merged total, and the two halves must
  // add back up to it. Without the split the client could only print the merged
  // figure as "money", which made the credits appear twice (once as ✦, once
  // inside ¥).
  const { view } = await project({
    turns: [
      { provider: 'xdpool', model: 'deepseek-v4.1-flash', miss: 21753, out: 107 },
      { provider: 'deepseek', model: 'deepseek-flash', miss: 5000, out: 800 },
      { provider: 'xdpool', model: 'deepseek-v4.1-flash', miss: 10000, out: 50 },
    ],
  })
  const mix = view.unitMix
  assert.equal(mix.display, 'mixed')
  assert.ok(mix.points.cny > 0, 'the credit equivalent is reported')
  assert.ok(mix.money.cny > 0, 'and the direct spend is reported')
  assert.ok(mix.money.requests > 0)
  // The two halves reconstruct the merged total exactly.
  const sum = mix.money.cny + mix.points.cny
  assert.ok(Math.abs(sum - view.totals.cost.cny) < 1e-9, `split ${sum} must equal total ${view.totals.cost.cny}`)
  // Same check in USD, which is derived independently.
  const sumUsd = mix.money.usd + mix.points.usd
  assert.ok(Math.abs(sumUsd - view.totals.cost.usd) < 1e-9)

  // Per turn: a credit turn has no direct spend, a money turn has no credits.
  assert.equal(view.turns[0].unit, 'points')
  assert.equal(view.turns[0].money.cny, 0)
  assert.ok(view.turns[0].points.cny > 0)
  assert.equal(view.turns[1].unit, 'money')
  assert.ok(view.turns[1].money.cny > 0)
  assert.equal(view.turns[1].points.cny, 0)
  // And each turn's merged cost is the sum of its own halves.
  for (const turn of view.turns) {
    const total = turn.money.cny + turn.points.cny
    assert.ok(Math.abs(total - turn.cost.cny) < 1e-9, `turn ${turn.turn}: ${total} vs ${turn.cost.cny}`)
  }
})

test('a pure-credit session reports zero direct spend', async () => {
  const { view } = await project()
  assert.equal(view.unitMix.money.cny, 0)
  assert.equal(view.unitMix.money.requests, 0)
  assert.ok(view.unitMix.points.cny > 0)
  // The merged total equals the credit equivalent in this case.
  assert.ok(Math.abs(view.unitMix.points.cny - view.totals.cost.cny) < 1e-9)
})

test('a pure-money session reports zero credit value', async () => {
  const { view } = await project({
    turns: [{ provider: 'deepseek', model: 'deepseek-flash', miss: 1000, out: 500 }],
  })
  assert.equal(view.unitMix.points.cny, 0)
  assert.ok(view.unitMix.money.cny > 0)
  assert.ok(Math.abs(view.unitMix.money.cny - view.totals.cost.cny) < 1e-9)
})
