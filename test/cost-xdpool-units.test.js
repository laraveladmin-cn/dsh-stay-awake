import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  UNIT_MONEY,
  UNIT_POINTS,
  describeRoute,
  displayVerdict,
  foldUnits,
  unitForProvider,
} from '../lib/cost/projection/units.js'
import { creditsForModel } from '../lib/cost/xdpool.js'

const isXdpool = (provider) => provider === 'xdpool' || provider === 'xdpool-global'

/** A context that prices with the real coefficient table. */
function context({ k = 1 } = {}) {
  return {
    isXdpoolProvider: isXdpool,
    creditsOf: (tokens, model) => creditsForModel(tokens, model),
    calibrationFor: () => k,
  }
}

const XDPOOL_TURN = { provider: 'xdpool', model: 'deepseek-v4.1-flash', tokens: { miss: 22308, hit: 0, write: 0, out: 64 } }
const MONEY_TURN = { provider: 'deepseek', model: 'deepseek-flash', tokens: { miss: 1000, hit: 0, write: 0, out: 500 } }

test('unitForProvider splits the two lanes', () => {
  assert.equal(unitForProvider('xdpool', isXdpool), UNIT_POINTS)
  assert.equal(unitForProvider('xdpool-global', isXdpool), UNIT_POINTS)
  assert.equal(unitForProvider('deepseek', isXdpool), UNIT_MONEY)
  assert.equal(unitForProvider('anthropic', isXdpool), UNIT_MONEY)
  // An unknown provider falls to money: it has no credit coefficient either way.
  assert.equal(unitForProvider(null, isXdpool), UNIT_MONEY)
})

test('displayVerdict names the four possible mixes', () => {
  assert.equal(displayVerdict(0, 0), 'none')
  assert.equal(displayVerdict(2, 0), 'points')
  assert.equal(displayVerdict(0, 3), 'money')
  assert.equal(displayVerdict(2, 3), 'mixed')
})

test('foldUnits totals credits and counts money requests separately', () => {
  const mix = foldUnits([XDPOOL_TURN, XDPOOL_TURN, MONEY_TURN], context())
  assert.equal(mix.points.requests, 2)
  assert.equal(mix.money.requests, 1)
  assert.equal(mix.display, 'mixed')
  const one = creditsForModel(XDPOOL_TURN.tokens, XDPOOL_TURN.model)
  assert.ok(Math.abs(mix.points.total - one * 2) < 1e-6)
})

test('the calibration factor scales the credit total', () => {
  const raw = foldUnits([XDPOOL_TURN], context({ k: 1 }))
  const calibrated = foldUnits([XDPOOL_TURN], context({ k: 2.567 }))
  // `foldUnits` rounds the total to 6 decimals for the wire, so compare at that
  // precision rather than against the exact product.
  assert.ok(Math.abs(calibrated.points.total - raw.points.total * 2.567) < 1e-5)
})

test('a credit attempt with no coefficient counts as unpriced, not zero', () => {
  const mix = foldUnits(
    [{ provider: 'xdpool', model: 'hy4std', tokens: { miss: 1000, hit: 0, write: 0, out: 10 } }],
    context(),
  )
  assert.equal(mix.points.requests, 1)
  assert.equal(mix.points.unpriced, 1)
  assert.equal(mix.points.total, 0)
  // It still counts as a points request, so the session is not called "none".
  assert.equal(mix.display, 'points')
})

test('attempts without tokens are ignored entirely', () => {
  const mix = foldUnits([{ provider: 'xdpool', model: 'm', tokens: null }, MONEY_TURN], context())
  assert.equal(mix.points.requests, 0)
  assert.equal(mix.money.requests, 1)
  assert.equal(mix.display, 'money')
})

test('an empty attempt list yields none', () => {
  assert.equal(foldUnits([], context()).display, 'none')
  assert.equal(foldUnits(null, context()).display, 'none')
  assert.equal(foldUnits([null, undefined, 'x'], context()).display, 'none')
})

test('describeRoute marks the unit of the route that actually ran', () => {
  assert.deepEqual(describeRoute({ provider: 'xdpool', model: 'deepseek-v4.1-flash' }, isXdpool), {
    provider: 'xdpool',
    model: 'deepseek-v4.1-flash',
    unit: 'points',
  })
  assert.deepEqual(describeRoute({ provider: 'deepseek', model: 'deepseek-flash' }, isXdpool), {
    provider: 'deepseek',
    model: 'deepseek-flash',
    unit: 'money',
  })
})

test('describeRoute is null before the first request', () => {
  // The host never tells a plugin what the picker shows, so "not yet used"
  // must stay null rather than being guessed from the config.
  assert.equal(describeRoute(null, isXdpool), null)
  assert.equal(describeRoute(undefined, isXdpool), null)
  assert.equal(describeRoute({ provider: 'xdpool' }, isXdpool), null)
  assert.equal(describeRoute({ model: 'x' }, isXdpool), null)
  assert.equal(describeRoute('nope', isXdpool), null)
})

test('switching models mid-session produces a mixed verdict', () => {
  // The exact scenario the unit bookkeeping exists for: money first, credits after.
  const attempts = [MONEY_TURN, MONEY_TURN, XDPOOL_TURN]
  const mix = foldUnits(attempts, context())
  assert.equal(mix.display, 'mixed')
  assert.equal(mix.money.requests, 2)
  assert.equal(mix.points.requests, 1)
  // Money and credits are reported in separate buckets, never added.
  assert.ok(mix.points.total > 0)
  assert.equal(mix.money.requests + mix.points.requests, attempts.length)
})


test('a credit attempt prices into the money totals, not into unpriced', async () => {
  // The regression this guards: `priceAttempts` only knew the money branch, so
  // an xdpool turn landed in `unpriced` and every amount read 0 — the credits
  // were computed in `unitMix` but never folded into the figures the UI shows.
  const { createCostProjectionDefinition } = await import('../lib/cost/projection.js')
  const { createPricingService } = await import('../lib/cost/service.js')
  const { normalizeConfig } = await import('../lib/config.js')

  const config = normalizeConfig({ cost: { xdpool: { plan: 'standard' } } }).config
  const pricing = createPricingService({
    config,
    log: { warn() {}, info() {} },
    dataDir: null,
    now: Date.now,
    fetchImpl: async () => { throw new Error('offline') },
  })
  pricing.setXdpoolState({
    isXdpoolProvider: (provider) => provider === 'xdpool',
    kForModel: () => 1,
    perCredit: () => 0.0175,
    status: () => ({
      available: true,
      plan: 'standard',
      cnyPerCredit: 0.0175,
      calibrationDay: null,
      calibration: {},
      gift: { gift: true },
      coverage: { models: 1, priced: 1 },
    }),
  })

  const projection = createCostProjectionDefinition({ pricing, config, subagents: null })
  const at = Date.parse('2026-12-11T23:50:00+08:00')
  const event = (type, data, seq, time) => ({ type, data, seq, time })
  let state = projection.init({ id: 's1' }, 0)
  state = projection.apply(state, event('turn/start', { turn: 1 }, 1, at))
  state = projection.apply(state, event('step/start', { turn: 1, step: 1 }, 2, at))
  state = projection.apply(state, event('request/header', {
    header: { config: { provider: 'xdpool', model: 'deepseek-v4.1-flash' } },
  }, 3, at))
  state = projection.apply(state, event('assistant/message', {
    turn: 1,
    step: 1,
    usage: { inputTokens: 21753, outputTokens: 107 },
    message: { id: 'm1', source: { provider: 'xdpool', model: 'deepseek-v4.1-flash' } },
  }, 4, at + 1000))
  state = projection.apply(state, event('turn/end', { turn: 1, reason: { kind: 'done' } }, 5, at + 2000))

  const view = projection.wire.view(state)
  assert.equal(view.totals.unpriced.requests, 0, 'a credit turn must not be unpriced')
  assert.ok(view.totals.cost.cny > 0, 'the money total must carry the credit equivalent')
  assert.ok(view.totals.cost.usd > 0)
  assert.ok(view.turns[0].cost.cny > 0, 'the turn footer amount must be non-zero')
  assert.ok(view.unitMix.points.total > 0, 'and the credit figure is still reported')
  assert.equal(view.currentRoute.unit, 'points')

  pricing.dispose()
})

test('a money-provider turn keeps its own pricing path (zero regression)', async () => {
  const { createCostProjectionDefinition } = await import('../lib/cost/projection.js')
  const { createPricingService } = await import('../lib/cost/service.js')
  const { normalizeConfig } = await import('../lib/config.js')

  const config = normalizeConfig({}).config
  const pricing = createPricingService({
    config,
    log: { warn() {}, info() {} },
    dataDir: null,
    now: Date.now,
    fetchImpl: async () => { throw new Error('offline') },
  })
  // Attach a meter so the credit branch EXISTS, but the turn is on a money route.
  pricing.setXdpoolState({
    isXdpoolProvider: (provider) => provider === 'xdpool',
    kForModel: () => 1,
    perCredit: () => 0.0175,
    status: () => ({ available: true, plan: 'standard', cnyPerCredit: 0.0175, calibration: {}, gift: { gift: false }, coverage: { models: 0, priced: 0 } }),
  })

  const projection = createCostProjectionDefinition({ pricing, config, subagents: null })
  const at = Date.parse('2026-12-11T23:50:00+08:00')
  const event = (type, data, seq, time) => ({ type, data, seq, time })
  let state = projection.init({ id: 's2' }, 0)
  state = projection.apply(state, event('turn/start', { turn: 1 }, 1, at))
  state = projection.apply(state, event('step/start', { turn: 1, step: 1 }, 2, at))
  state = projection.apply(state, event('request/header', {
    header: { config: { provider: 'deepseek', model: 'deepseek-flash' } },
  }, 3, at))
  state = projection.apply(state, event('assistant/message', {
    turn: 1,
    step: 1,
    usage: { inputTokens: 1000, outputTokens: 500 },
    message: { id: 'm2', source: { provider: 'deepseek', model: 'deepseek-flash' } },
  }, 4, at + 1000))
  state = projection.apply(state, event('turn/end', { turn: 1, reason: { kind: 'done' } }, 5, at + 2000))

  const view = projection.wire.view(state)
  // The builtin DeepSeek table prices this route; the credit branch must not
  // have taken it over.
  assert.equal(view.unitMix.points.requests, 0, 'no credit request on a money route')
  assert.equal(view.unitMix.money.requests, 1)
  assert.equal(view.currentRoute.unit, 'money')

  pricing.dispose()
})


test('a routing preset is priced by the model that actually served it', async () => {
  // The session that reported "everything is 0" used model id `auto` — a
  // routing preset with no coefficient — while the real model was
  // deepseek-v4.1-flash. Without resolving the preset through `servedModel`
  // the turn lands in `unpriced` and every amount reads 0.
  const { createCostProjectionDefinition } = await import('../lib/cost/projection.js')
  const { createPricingService } = await import('../lib/cost/service.js')
  const { normalizeConfig } = await import('../lib/config.js')

  const config = normalizeConfig({ cost: { xdpool: { plan: 'standard' } } }).config
  const pricing = createPricingService({
    config, log: { warn() {}, info() {} }, dataDir: null, now: Date.now,
    fetchImpl: async () => { throw new Error('offline') },
  })
  pricing.setXdpoolState({
    isXdpoolProvider: (provider) => provider === 'xdpool',
    kForModel: () => 1,
    perCredit: () => 0.0175,
    status: () => ({ available: true, plan: 'standard', cnyPerCredit: 0.0175, calibration: {}, gift: { gift: true }, coverage: { models: 34, priced: 11 } }),
  })

  const projection = createCostProjectionDefinition({ pricing, config, subagents: null })
  const at = Date.parse('2026-12-11T23:50:00+08:00')
  const event = (type, data, seq, time) => ({ type, data, seq, time })
  let state = projection.init({ id: 'preset' }, 0)
  state = projection.apply(state, event('turn/start', { turn: 1 }, 1, at))
  state = projection.apply(state, event('step/start', { turn: 1, step: 1 }, 2, at))
  state = projection.apply(state, event('request/header', {
    header: { config: { provider: 'xdpool', model: 'auto' } },
  }, 3, at))
  state = projection.apply(state, event('assistant/message', {
    turn: 1,
    step: 1,
    usage: { inputTokens: 21753, outputTokens: 107 },
    message: {
      id: 'm1',
      source: {
        provider: 'xdpool',
        model: 'auto',
        // What the host reports: the real model behind the preset.
        replayState: { response: { responseModel: 'deepseek-v4.1-flash' } },
      },
    },
  }, 4, at + 1000))
  state = projection.apply(state, event('turn/end', { turn: 1, reason: { kind: 'done' } }, 5, at + 2000))

  const view = projection.wire.view(state)
  assert.equal(view.totals.unpriced.requests, 0, 'the preset must not be written off as unpriced')
  assert.ok(view.totals.cost.cny > 0, 'the money total must be non-zero')
  assert.ok(view.unitMix.points.total > 0, 'and the credit figure must be non-zero')
  assert.equal(view.unitMix.points.unpriced, 0)
  // The wire still reports the id the request asked for.
  assert.equal(view.currentRoute.model, 'auto')

  pricing.dispose()
})

test('a preset with no served model stays unpriced rather than inventing a rate', async () => {
  const { createCostProjectionDefinition } = await import('../lib/cost/projection.js')
  const { createPricingService } = await import('../lib/cost/service.js')
  const { normalizeConfig } = await import('../lib/config.js')

  const config = normalizeConfig({ cost: { xdpool: { plan: 'standard' } } }).config
  const pricing = createPricingService({
    config, log: { warn() {}, info() {} }, dataDir: null, now: Date.now,
    fetchImpl: async () => { throw new Error('offline') },
  })
  pricing.setXdpoolState({
    isXdpoolProvider: (provider) => provider === 'xdpool',
    kForModel: () => 1,
    perCredit: () => 0.0175,
    status: () => ({ available: true, plan: 'standard', cnyPerCredit: 0.0175, calibration: {}, gift: { gift: false }, coverage: { models: 0, priced: 0 } }),
  })

  const projection = createCostProjectionDefinition({ pricing, config, subagents: null })
  const at = Date.parse('2026-12-11T23:50:00+08:00')
  const event = (type, data, seq, time) => ({ type, data, seq, time })
  let state = projection.init({ id: 'preset2' }, 0)
  state = projection.apply(state, event('turn/start', { turn: 1 }, 1, at))
  state = projection.apply(state, event('step/start', { turn: 1, step: 1 }, 2, at))
  state = projection.apply(state, event('request/header', {
    header: { config: { provider: 'xdpool', model: 'auto' } },
  }, 3, at))
  state = projection.apply(state, event('assistant/message', {
    turn: 1, step: 1,
    usage: { inputTokens: 1000, outputTokens: 100 },
    message: { id: 'm2', source: { provider: 'xdpool', model: 'auto' } },
  }, 4, at + 1000))
  state = projection.apply(state, event('turn/end', { turn: 1, reason: { kind: 'done' } }, 5, at + 2000))

  const view = projection.wire.view(state)
  // No coefficient anywhere: report unknown, never a confident zero.
  assert.equal(view.totals.unpriced.requests, 1)
  assert.equal(view.unitMix.points.unpriced, 1)

  pricing.dispose()
})
