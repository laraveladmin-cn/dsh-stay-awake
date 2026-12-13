import assert from 'node:assert/strict'
import test from 'node:test'

import { BUILTIN_FX, BUILTIN_PRICING } from '../lib/cost/builtin.js'
import { createCalendar } from '../lib/cost/calendar.js'
import { formatMicros, convertMicros } from '../lib/cost/money.js'
import { normalizeRule, quoteAttempt, selectRule } from '../lib/cost/pricing.js'

const calendar = createCalendar()
const defaults = { timezone: 'Asia/Shanghai', workdayRule: 'legal' }
const flash = normalizeRule(BUILTIN_PRICING.models[0], { ...defaults, source: 'builtin' })
const pro = normalizeRule(BUILTIN_PRICING.models[1], { ...defaults, source: 'builtin' })

test('built-in flash prices and explicit USD table are used', () => {
  const quote = quoteAttempt({
    tokens: { miss: 12000, hit: 48000, write: 0, out: 2000 },
    rule: flash,
    at: Date.parse('2026-01-05T09:30:00+08:00'),
    calendar,
    defaults,
    fx: BUILTIN_FX,
  })
  assert.equal(quote.priced, true)
  assert.equal(quote.period, 'peak')
  assert.equal(quote.cny, 41920)
  assert.equal(quote.usd, 6288)
  const parts = quote.parts.cny
  assert.equal(parts.miss + parts.hit + parts.write + parts.out, quote.cny)
  assert.equal(quote.converted.cny, false)
})

test('off-peak applies the factor before multiplier and perRequest', () => {
  const quote = quoteAttempt({
    tokens: { miss: 1_000_000, hit: 0, write: 0, out: 0 },
    rule: flash,
    at: Date.parse('2026-01-05T13:00:00+08:00'),
    calendar,
    defaults,
    fx: BUILTIN_FX,
  })
  assert.equal(quote.period, 'offpeak')
  assert.equal(quote.cny, 1_000_000) // 2 CNY/M * 0.5
})

test('tier, multiplier and per-request fee compose as specified', () => {
  const rule = normalizeRule({
    match: { provider: 'openai', model: ['gpt-5*'] },
    currency: 'USD',
    unitSize: 1_000_000,
    prices: { inputMiss: 10, inputHit: 1, output: 20 },
    tiers: [
      { upToPromptTokens: 1_000_000, prices: { inputMiss: 1, inputHit: 0.1, output: 2 } },
      { prices: { inputMiss: 10, inputHit: 1, output: 20 } },
    ],
    multiplier: 1.5,
    perRequest: 0.01,
  }, defaults)
  const small = quoteAttempt({
    tokens: { miss: 500_000, hit: 0, write: 0, out: 100_000 },
    rule,
    at: Date.parse('2026-01-05T13:00:00+08:00'),
    calendar,
    defaults,
    fx: BUILTIN_FX,
  })
  assert.equal(small.priced, true)
  assert.equal(small.usd, 1_060_000) // (0.5*1 + 0.1*2) * 1.5 + .01 USD
  assert.equal(small.cny, Math.round(1_060_000 / 0.14991))
})

test('unpriced route returns priced false and converted amounts when no explicit table exists', () => {
  const rule = normalizeRule({ match: { provider: 'x', model: ['y'] }, currency: 'CNY', prices: { inputMiss: 1, output: 1 } }, defaults)
  const quote = quoteAttempt({ tokens: { miss: 1_000_000, hit: 0, write: 0, out: 0 }, rule, at: Date.parse('2026-01-05T13:00:00+08:00'), calendar, defaults, fx: BUILTIN_FX })
  assert.equal(quote.cny, 1_000_000)
  assert.equal(quote.usd, 149910)
  assert.equal(quote.converted.usd, true)
  assert.equal(quoteAttempt({ tokens: { miss: 1, hit: 0, write: 0, out: 0 }, rule: null, at: 0, calendar, defaults, fx: BUILTIN_FX }).priced, false)
})

test('specific provider/model beats wildcard and selectRule respects list order', () => {
  const wildcard = normalizeRule({ match: { provider: '*', model: ['*'] }, currency: 'CNY', prices: { inputMiss: 1, output: 1 } }, defaults)
  const exact = normalizeRule({ match: { provider: 'deepseek', model: ['deepseek-flash'] }, currency: 'CNY', prices: { inputMiss: 2, output: 2 } }, defaults)
  assert.equal(selectRule([wildcard, exact], 'deepseek', 'deepseek-flash'), exact)
  assert.equal(selectRule([wildcard], 'deepseek', 'deepseek-flash'), wildcard)
})

test('money helpers keep integer micros and format tiny amounts', () => {
  assert.equal(convertMicros(1_000_000, 'CNY', 'USD', 0.15), 150_000)
  assert.equal(convertMicros(150_000, 'USD', 'CNY', 0.15), 1_000_000)
  assert.equal(formatMicros(41_920, 4), '0.0419')
  assert.equal(formatMicros(1, 4), '<0.0001')
})

test('token-bucket parts add up to the total minus the per-request fee', () => {
  const rule = normalizeRule({
    match: { provider: 'deepseek', model: ['deepseek-flash'] },
    currency: 'CNY',
    prices: { inputMiss: 2, inputHit: 0.04, cacheWrite: 0, output: 8 },
    perRequest: 0.01,
  }, { ...defaults, source: 'test' })
  const quote = quoteAttempt({
    tokens: { miss: 12_000, hit: 48_000, write: 0, out: 2_000 },
    rule,
    at: Date.parse('2026-01-05T09:30:00+08:00'),
    calendar,
    defaults,
    fx: BUILTIN_FX,
  })
  const cny = quote.parts.cny
  assert.equal(cny.miss, 24_000)
  assert.equal(cny.hit, 1_920)
  assert.equal(cny.out, 16_000)
  assert.equal(cny.write, 0)
  assert.equal(cny.miss + cny.hit + cny.write + cny.out, quote.cny - 10_000)
  const usd = quote.parts.usd
  assert.ok(Math.abs(usd.miss + usd.hit + usd.write + usd.out - (quote.usd - 1_499)) <= 2)
})

test('a catalog model whose list price is 0 quotes as free, never as unpriced', () => {
  const zero = normalizeRule({
    match: { provider: 'nvidia', model: ['nvidia/nemotron-3-ultra-550b-a55b'] },
    currency: 'USD',
    unitSize: 1_000_000,
    prices: { inputMiss: 0, inputHit: 0, cacheWrite: 0, output: 0 },
    source: 'dsh-catalog',
  }, { ...defaults, source: 'dsh-catalog' })
  // The flag is what carries the meaning; normalizeRule keeps prices only.
  zero.zeroCost = true
  const quote = quoteAttempt({
    tokens: { miss: 1000, hit: 2000, write: 0, out: 500 },
    rule: zero,
    at: Date.parse('2026-01-05T09:30:00+08:00'),
    calendar,
    defaults,
    fx: { usdPerCny: 0.14 },
  })
  assert.equal(quote.priced, true)
  assert.equal(quote.free, true)
  assert.equal(quote.cny, 0)
  assert.equal(quote.usd, 0)
  assert.equal(quote.period, 'flat')

  // Without the flag the same zero table is an ordinary (zero-amount) rule.
  const plain = { ...zero }
  delete plain.zeroCost
  const ordinary = quoteAttempt({
    tokens: { miss: 1000, hit: 0, write: 0, out: 500 },
    rule: plain,
    at: Date.parse('2026-01-05T09:30:00+08:00'),
    calendar,
    defaults,
    fx: { usdPerCny: 0.14 },
  })
  assert.equal(ordinary.priced, true)
  assert.equal(ordinary.free, undefined)
  assert.equal(ordinary.cny, 0)
})
