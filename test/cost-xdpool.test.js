import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  CREDIT_RATES,
  CREDIT_RATES_MEASURED_AT,
  CREDITS_PER_CNY_UNIT,
  DEFAULT_CNY_PER_CREDIT,
  DEFAULT_PLAN,
  PLAN_IDS,
  PLAN_PRICES,
  cnyPerCredit,
  creditsFor,
  isFreeModel,
  isRoutingPreset,
  creditsForModel,
  creditsToCny,
  planLabel,
  rateFor,
} from '../lib/cost/xdpool.js'

test('the coefficient table matches the ported xdpool snapshot', () => {
  assert.equal(Object.keys(CREDIT_RATES).length, 14)
  // Spot-check the model the real session used, and one at each extreme.
  assert.deepEqual({ ...CREDIT_RATES['deepseek-v4.1-flash'] }, { input: 14.29, cache: 0.29, output: 57.1 })
  assert.deepEqual({ ...CREDIT_RATES['kimi-k3'] }, { input: 485.71, cache: 48.57, output: 2428.6 })
  assert.deepEqual({ ...CREDIT_RATES['glm-5.3-flash'] }, { input: 14.86, cache: 4.29, output: 52 })
  assert.match(CREDIT_RATES_MEASURED_AT, /^\d{4}-\d{2}-\d{2}$/u)
})

test('rateFor is case-insensitive and strips a lane prefix', () => {
  assert.equal(rateFor('deepseek-v4.1-flash'), rateFor('DeepSeek-V4.1-Flash'))
  assert.equal(rateFor('buddy:deepseek-v4.1-flash'), rateFor('deepseek-v4.1-flash'))
  assert.equal(rateFor('xdpool/glm-5.3'), rateFor('glm-5.3'))
  assert.equal(rateFor('  glm-5.2  '), rateFor('glm-5.2'))
})

test('rateFor returns undefined for unknown or malformed input', () => {
  // "we do not know the price" must stay distinguishable from "this was free".
  assert.equal(rateFor('some-model-nobody-priced'), undefined)
  assert.equal(rateFor(''), undefined)
  assert.equal(rateFor('   '), undefined)
  assert.equal(rateFor(null), undefined)
  assert.equal(rateFor(undefined), undefined)
  assert.equal(rateFor(42), undefined)
  // A model that exists upstream but has no coefficient in this snapshot.
  assert.equal(rateFor('hy4std'), undefined)
  assert.equal(rateFor('glm-5.4'), undefined)
})

test('creditsFor applies the three coefficients per million tokens', () => {
  const rate = { input: 14.29, cache: 0.29, output: 57.1 }
  // The real turn from session-4638ecfb: 22308 uncached input, 64 output.
  assert.equal(creditsFor({ miss: 22308, out: 64 }, rate).toFixed(4), '0.3224')
  // Pure cache hit is far cheaper than a cache miss.
  const missOnly = creditsFor({ miss: 1_000_000 }, rate)
  const hitOnly = creditsFor({ hit: 1_000_000 }, rate)
  assert.ok(hitOnly < missOnly / 40, 'cache read must be far cheaper than a miss')
  assert.equal(hitOnly.toFixed(2), '0.29')
  assert.equal(missOnly.toFixed(2), '14.29')
})

test('cache writes are billed at the input rate (no separate coefficient)', () => {
  const rate = { input: 100, cache: 1, output: 200 }
  // 1000 written tokens bill as 1000 fresh tokens: 1000 * 100 / 1e6 = 0.1
  assert.equal(creditsFor({ write: 1000 }, rate).toFixed(6), '0.100000')
  // A miss and a write of the same size cost the same.
  assert.equal(creditsFor({ write: 1000 }, rate), creditsFor({ miss: 1000 }, rate))
})

test('creditsFor treats missing or invalid buckets as zero', () => {
  const rate = { input: 10, cache: 1, output: 20 }
  assert.equal(creditsFor({}, rate), 0)
  assert.equal(creditsFor({ miss: null, out: undefined }, rate), 0)
  assert.equal(creditsFor({ miss: Number.NaN }, rate), 0)
  assert.equal(creditsFor({ miss: -5 }, rate), 0, 'negative counts are clamped')
})

test('creditsForModel returns null when the model has no coefficient', () => {
  const tokens = { miss: 22308, out: 64 }
  assert.ok(creditsForModel(tokens, 'deepseek-v4.1-flash') > 0)
  assert.equal(creditsForModel(tokens, 'no-such-model'), null)
})

test('the official plan table is internally consistent', () => {
  assert.ok(PLAN_IDS.includes('free'))
  assert.ok(PLAN_IDS.includes('standard'))
  assert.ok(PLAN_IDS.includes('custom'))
  // Free credits cost nothing; custom has no built-in rate.
  assert.equal(PLAN_PRICES.free.perCredit, 0)
  assert.equal(PLAN_PRICES.custom.perCredit, null)
  // Every plan carries a label for the panel.
  for (const id of PLAN_IDS) assert.ok(PLAN_PRICES[id].label.length > 0, id)
})

test('subscription plans stay inside the audited ¥1.40–2.48 band per 100 credits', () => {
  // The published range that made ÷100 (¥1.00) indefensible.
  for (const id of ['standard', 'standard-list', 'advanced', 'flagship']) {
    const per100 = PLAN_PRICES[id].perCredit * CREDITS_PER_CNY_UNIT
    assert.ok(per100 >= 1.4 && per100 <= 2.48, `${id} is ¥${per100.toFixed(3)} per 100 credits`)
  }
  // The refill price is the most expensive option.
  assert.ok(PLAN_PRICES.topup.perCredit > PLAN_PRICES['standard-list'].perCredit)
})

test('the default plan is standard at ¥1.75 per 100 credits', () => {
  assert.equal(DEFAULT_PLAN, 'standard')
  assert.equal(DEFAULT_CNY_PER_CREDIT, 0.0175)
  // 0.0175 * 100 is 1.7500000000000002 in binary floating point, which is
  // exactly why money is carried as integer micro-units elsewhere in this
  // plugin (lib/cost/money.js). Compare with a tolerance, not by identity.
  assert.ok(Math.abs(DEFAULT_CNY_PER_CREDIT * CREDITS_PER_CNY_UNIT - 1.75) < 1e-12)
})

test('cnyPerCredit resolves each plan and falls back safely', () => {
  assert.equal(cnyPerCredit('standard'), 0.0175)
  assert.equal(cnyPerCredit('free'), 0)
  assert.equal(cnyPerCredit('topup'), 0.048)
  // Unknown plan → default.
  assert.equal(cnyPerCredit('nonsense'), DEFAULT_CNY_PER_CREDIT)
  assert.equal(cnyPerCredit(undefined), DEFAULT_CNY_PER_CREDIT)
  // Custom needs a usable value; a bad one must not become a zero conversion.
  assert.equal(cnyPerCredit('custom', 0.01), 0.01)
  assert.equal(cnyPerCredit('custom', null), DEFAULT_CNY_PER_CREDIT)
  assert.equal(cnyPerCredit('custom', 0), DEFAULT_CNY_PER_CREDIT)
  assert.equal(cnyPerCredit('custom', -1), DEFAULT_CNY_PER_CREDIT)
  assert.equal(cnyPerCredit('custom', Number.NaN), DEFAULT_CNY_PER_CREDIT)
  assert.equal(cnyPerCredit('custom', '0.02'), 0.02)
})

test('planLabel always yields text', () => {
  assert.match(planLabel('standard'), /标准版/u)
  assert.equal(planLabel('nonsense'), PLAN_PRICES[DEFAULT_PLAN].label)
})

test('creditsToCny multiplies and tolerates bad input', () => {
  // 0.3224 * 0.0175 = 0.005642 exactly; the extra digit below is float noise.
  assert.equal(creditsToCny(0.3224, 0.0175).toFixed(6), '0.005642')
  assert.equal(creditsToCny(0, 0.0175), 0)
  assert.equal(creditsToCny(Number.NaN, 0.0175), 0)
  assert.equal(creditsToCny(1, Number.NaN), 0)
})

test('the real session turn converts to the documented amount', () => {
  // session-4638ecfb: 22308 uncached input + 64 output on deepseek-v4.1-flash.
  const credits = creditsForModel({ miss: 22308, out: 64 }, 'deepseek-v4.1-flash')
  assert.equal(credits.toFixed(4), '0.3224')
  // Convert the UNROUNDED credits: rounding first and converting after would
  // turn 0.32243572 into 0.3224 and lose a digit of the money figure.
  const cny = creditsToCny(credits, cnyPerCredit('standard'))
  assert.equal(cny.toFixed(6), '0.005643')
  const roundedFirst = creditsToCny(Number(credits.toFixed(4)), cnyPerCredit('standard'))
  assert.equal(roundedFirst.toFixed(6), '0.005642')
  assert.notEqual(cny, roundedFirst, 'double rounding must be visible, not hidden')
})


test('routing presets are recognised and never priced as models', () => {
  // xdpool publishes these as picker rows; picking one lets the gateway choose a
  // real model per request. They have no coefficient of their own.
  for (const id of ['auto', 'default', 'fast-model', 'balanced-model', 'deep-model']) {
    assert.equal(isRoutingPreset(id), true, id)
    assert.equal(rateFor(id), undefined, `${id} must not carry a coefficient`)
  }
  // Case-insensitive, and real models are not presets.
  assert.equal(isRoutingPreset('AUTO'), true)
  assert.equal(isRoutingPreset('deepseek-v4.1-flash'), false)
  assert.equal(isRoutingPreset('hy4-flash-free'), false)
  assert.equal(isRoutingPreset(null), false)
  assert.equal(isRoutingPreset(''), false)
})

test('free-tier models are recognised, and only the exact free shapes', () => {
  // The session that reported "all 0" ran 13 calls on hy4-flash-free, whose
  // upstream multiplier is 0 — free is the truth, not a missing coefficient.
  assert.equal(isFreeModel('hy4-flash-free'), true)
  assert.equal(isFreeModel('hy4flash-free'), true)
  assert.equal(isFreeModel('HY4-FLASH-FREE'), true)
  assert.equal(isFreeModel('some-free'), true)
  assert.equal(isFreeModel('some_free'), true)
  // A paid model whose name merely contains "free" must not be treated as free.
  assert.equal(isFreeModel('freedom-model'), false)
  assert.equal(isFreeModel('glm-5.3'), false)
  assert.equal(isFreeModel('deepseek-v4.1-flash'), false)
  assert.equal(isFreeModel('hy4-flash-free-x'), false)
  assert.equal(isFreeModel(null), false)
  assert.equal(isFreeModel(''), false)
})
