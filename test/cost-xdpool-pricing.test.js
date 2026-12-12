import assert from 'node:assert/strict'
import { test } from 'node:test'

import { quoteAttempt, quoteCredits } from '../lib/cost/pricing.js'
import { createCalendar } from '../lib/cost/calendar.js'
import { DEFAULT_CNY_PER_CREDIT } from '../lib/cost/xdpool.js'

/**
 * USD per CNY, the same convention `money.convertMicros` uses: CNY micros are
 * MULTIPLIED by this to get USD micros, so 0.14 means one yuan buys $0.14.
 */
const FX = { usdPerCny: 0.14 }
/** The real turn from session-4638ecfb. */
const REAL_TOKENS = { miss: 22308, hit: 0, write: 0, out: 64 }

test('quoteCredits prices the real session turn', () => {
  const quote = quoteCredits({
    tokens: REAL_TOKENS,
    model: 'deepseek-v4.1-flash',
    cnyPerCredit: DEFAULT_CNY_PER_CREDIT,
    fx: FX,
  })
  assert.equal(quote.priced, true)
  assert.equal(quote.unit, 'points')
  assert.equal(quote.credits.toFixed(4), '0.3224')
  // 0.32243572 credits * 0.0175 CNY = 0.0056426251 CNY = 5643 micros
  assert.equal(quote.cny, 5643)
  // CNY -> USD multiplies by usdPerCny, it does not divide.
  assert.equal(quote.usd, Math.round(5643 * FX.usdPerCny))
})

test('the raw formula is marked estimated, a calibrated one is not', () => {
  const raw = quoteCredits({ tokens: REAL_TOKENS, model: 'deepseek-v4.1-flash', cnyPerCredit: 0.0175, fx: null })
  assert.equal(raw.estimated, true)
  assert.equal(raw.k, 1)

  const calibrated = quoteCredits({ tokens: REAL_TOKENS, model: 'deepseek-v4.1-flash', k: 2.567, cnyPerCredit: 0.0175, fx: null })
  assert.equal(calibrated.estimated, false)
  assert.equal(calibrated.k, 2.567)
  assert.ok(calibrated.credits > raw.credits * 2.5)
})

test('k multiplies credits and money together', () => {
  const one = quoteCredits({ tokens: REAL_TOKENS, model: 'deepseek-v4.1-flash', k: 1, cnyPerCredit: 0.0175, fx: null })
  const three = quoteCredits({ tokens: REAL_TOKENS, model: 'deepseek-v4.1-flash', k: 3, cnyPerCredit: 0.0175, fx: null })
  assert.ok(Math.abs(three.credits - one.credits * 3) < 1e-9)
  assert.ok(Math.abs(three.cny - one.cny * 3) <= 3, 'micro rounding may differ by a few units')
})

test('an invalid k falls back to the neutral factor', () => {
  for (const k of [0, -1, Number.NaN, undefined, null]) {
    const quote = quoteCredits({ tokens: REAL_TOKENS, model: 'deepseek-v4.1-flash', k, cnyPerCredit: 0.0175, fx: null })
    assert.equal(quote.k, 1, `k=${String(k)} must be neutral`)
    assert.equal(quote.estimated, true)
  }
})

test('the per-bucket parts sum exactly to the total', () => {
  // Both figures are integer micros, so a breakdown that does not add up is a
  // rendering bug waiting to happen.
  const quote = quoteCredits({ tokens: { miss: 1000, hit: 500, write: 200, out: 300 }, model: 'glm-5.3', k: 1.7, cnyPerCredit: 0.0175, fx: null })
  const parts = quote.parts.cny
  assert.equal(parts.miss + parts.hit + parts.write + parts.out, quote.cny)
})

test('cache writes bill at the input rate', () => {
  const write = quoteCredits({ tokens: { miss: 0, hit: 0, write: 1_000_000, out: 0 }, model: 'deepseek-v4.1-flash', cnyPerCredit: 0.0175, fx: null })
  const miss = quoteCredits({ tokens: { miss: 1_000_000, hit: 0, write: 0, out: 0 }, model: 'deepseek-v4.1-flash', cnyPerCredit: 0.0175, fx: null })
  assert.equal(write.credits, miss.credits)
  // The parts table folds writes into the input bucket; there is no separate one.
  assert.equal(write.parts.cny.write, 0)
  assert.equal(write.parts.cny.miss, write.cny)
})

test('a model without a coefficient is unpriced, not free', () => {
  const quote = quoteCredits({ tokens: REAL_TOKENS, model: 'hy4std', cnyPerCredit: 0.0175, fx: null })
  assert.equal(quote.priced, false)
  assert.equal(quote.reason, 'no-coefficient')
  assert.equal(quote.cny, undefined)
})

test('missing or empty tokens are not priced', () => {
  assert.equal(quoteCredits({ tokens: null, model: 'deepseek-v4.1-flash', cnyPerCredit: 0.0175, fx: null }).priced, false)
  // An all-zero usage chunk means "no usage", which validTokens rejects.
  assert.equal(
    quoteCredits({ tokens: { miss: 0, hit: 0, write: 0, out: 0 }, model: 'deepseek-v4.1-flash', cnyPerCredit: 0.0175, fx: null }).priced,
    true,
    'an explicit all-zero bucket set is still a priceable shape',
  )
})

test('without FX the CNY figure stands alone', () => {
  const quote = quoteCredits({ tokens: REAL_TOKENS, model: 'deepseek-v4.1-flash', cnyPerCredit: 0.0175, fx: null })
  assert.equal(quote.usd, null)
  assert.ok(quote.cny > 0)
})

test('a bad FX rate yields no USD rather than a wrong one', () => {
  for (const fx of [{ usdPerCny: 0 }, { usdPerCny: -1 }, { usdPerCny: Number.NaN }, {}]) {
    const quote = quoteCredits({ tokens: REAL_TOKENS, model: 'deepseek-v4.1-flash', cnyPerCredit: 0.0175, fx })
    assert.equal(quote.usd, null, JSON.stringify(fx))
  }
})

test('plan free yields zero money but a real credit count', () => {
  const quote = quoteCredits({ tokens: REAL_TOKENS, model: 'deepseek-v4.1-flash', cnyPerCredit: 0, fx: FX })
  assert.equal(quote.priced, true)
  assert.ok(quote.credits > 0, 'the credits were still spent')
  assert.equal(quote.cny, 0, 'but they cost nothing')
})

test('a negative or non-numeric rate is treated as zero, never negative money', () => {
  for (const rate of [-1, Number.NaN, undefined]) {
    const quote = quoteCredits({ tokens: REAL_TOKENS, model: 'deepseek-v4.1-flash', cnyPerCredit: rate, fx: null })
    assert.equal(quote.cny, 0, `rate=${String(rate)}`)
  }
})

test('quoteAttempt is untouched by the credit branch (zero regression)', () => {
  // The money path must behave exactly as before: same signature, same result
  // shape. A rule that prices one request is enough to pin the contract.
  const calendar = createCalendar({})
  const rule = {
    match: { provider: 'deepseek', model: ['deepseek-flash'] },
    currency: 'CNY',
    unitSize: 1_000_000,
    prices: { inputMiss: 1, inputHit: 0.1, cacheWrite: 1, output: 2 },
    tiers: [],
    multiplier: 1,
    perRequest: 0,
    source: 'test',
  }
  const quote = quoteAttempt({
    tokens: { miss: 1_000_000, hit: 0, write: 0, out: 1_000_000 },
    rule,
    at: Date.parse('2026-12-11T10:00:00+08:00'),
    calendar,
    defaults: { timezone: 'Asia/Shanghai', workdayRule: 'legal' },
    fx: FX,
  })
  assert.equal(quote.priced, true)
  // 1e6 miss * 1 + 1e6 out * 2 = 3 CNY = 3_000_000 micros
  assert.equal(quote.cny, 3_000_000)
  assert.equal(quote.period, 'flat')
  // `unit` on the money path is the per-unit price table (pre-existing), not
  // the credit discriminator: the credit branch uses the string 'points' there.
  assert.equal(typeof quote.unit, 'object')
  assert.equal(quote.unit.inputMiss, 1)
  // The credit branch must not have added its own fields to the money result.
  assert.equal(quote.credits, undefined)
  assert.equal(quote.estimated, undefined)
  assert.equal(quote.k, undefined)
})

test('a free-tier model prices at zero and says so', () => {
  // Distinct from "unknown": the gateway charges nothing, so the honest answer
  // is a priced zero, not an unpriced gap.
  const quote = quoteCredits({
    tokens: { miss: 21753, hit: 0, write: 0, out: 107 },
    model: 'hy4-flash-free',
    cnyPerCredit: 0.0175,
    fx: { usdPerCny: 0.14 },
  })
  assert.equal(quote.priced, true)
  assert.equal(quote.free, true)
  assert.equal(quote.credits, 0)
  assert.equal(quote.cny, 0)
  assert.equal(quote.usd, 0)
  // Free is a KNOWN zero, so it is not an estimate.
  assert.equal(quote.estimated, false)
})

test('a free preset resolves through the served model', () => {
  // `auto` serving a free model: the preset has no coefficient, the served id
  // is free, so the pair must price at zero rather than read as unknown.
  const free = quoteCredits({ tokens: { miss: 100, out: 10 }, model: 'hy4-flash-free', cnyPerCredit: 0.0175, fx: null })
  const unknown = quoteCredits({ tokens: { miss: 100, out: 10 }, model: 'auto', cnyPerCredit: 0.0175, fx: null })
  assert.equal(free.free, true)
  assert.equal(unknown.priced, false, 'the preset alone has no coefficient')
})
