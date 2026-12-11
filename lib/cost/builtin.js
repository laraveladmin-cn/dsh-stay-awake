/**
 * Bundled price snapshot: the DeepSeek official list (CNY, with peak windows)
 * plus the first-party Xiaomi MiMo catalog DSH ships (USD, flat). This is the
 * offline fallback and the "factory default" before the first public-source
 * refresh. Prices are per 1,000,000 tokens; peak windows are Beijing time.
 */

export const BUILTIN_FX = Object.freeze({
  date: '2026-12-04',
  usdPerCny: 0.14991,
  source: 'builtin',
  // USD per one unit, frozen snapshot. ECB rates replace these on refresh and
  // the community source fills the currencies the ECB does not publish.
  rates: Object.freeze({
    CNY: 0.14991,
    EUR: 1.0801,
    USD: 1,
    TWD: 0.030240677,
    HKD: 0.127633595,
    GBP: 1.299432559,
    JPY: 0.006222969,
    KRW: 0.000758295,
    INR: 0.010734408,
    IDR: 0.000054279,
    THB: 0.029462851,
    VND: 0.000038157,
    RUB: 0.01205621,
    TRY: 0.019617856,
    PLN: 0.243374066,
    SAR: 0.266666667,
    AED: 0.272294078,
    BRL: 0.175762615,
  }),
})

export const BUILTIN_PRICING = Object.freeze({
  version: 'builtin-2026-12-11',
  baseCurrency: 'CNY',
  models: Object.freeze([
    Object.freeze({
      match: Object.freeze({ provider: 'deepseek', model: Object.freeze(['deepseek-flash', 'deepseek-v4-flash', 'deepseek-chat', 'deepseek-v3*']) }),
      currency: 'CNY',
      unitSize: 1_000_000,
      prices: Object.freeze({ inputMiss: 2, inputHit: 0.04, cacheWrite: 0, output: 8 }),
      pricesUsd: Object.freeze({ inputMiss: 0.3, inputHit: 0.006, cacheWrite: 0, output: 1.2 }),
      peak: Object.freeze({
        windows: Object.freeze([
          Object.freeze({ start: '09:00', end: '12:00' }),
          Object.freeze({ start: '14:00', end: '18:00' }),
        ]),
        rule: 'legal',
        timezone: 'Asia/Shanghai',
        offPeakFactor: 0.5,
      }),
      source: 'builtin',
    }),
    Object.freeze({
      match: Object.freeze({ provider: 'deepseek', model: Object.freeze(['deepseek-v4-pro', 'deepseek-reasoner', 'deepseek-r1*']) }),
      currency: 'CNY',
      unitSize: 1_000_000,
      prices: Object.freeze({ inputMiss: 9, inputHit: 0.3, cacheWrite: 0, output: 27 }),
      pricesUsd: Object.freeze({ inputMiss: 1.32, inputHit: 0.044, cacheWrite: 0, output: 3.96 }),
      peak: Object.freeze({
        windows: Object.freeze([
          Object.freeze({ start: '09:00', end: '12:00' }),
          Object.freeze({ start: '14:00', end: '18:00' }),
        ]),
        rule: 'legal',
        timezone: 'Asia/Shanghai',
        offPeakFactor: 0.5,
      }),
      source: 'builtin',
    }),
    // Xiaomi MiMo first-party models: USD list prices, flat (no peak windows).
    // Values mirror the model catalog DSH ships for the `xiaomi` provider
    // (api.xiaomimimo.com); the community table names the same provider
    // `xiaomi_mimo` and currently lists only the v2.6 models, so these rules
    // also cover the v2.5 / ultraspeed ids the public table does not carry.
    Object.freeze({
      match: Object.freeze({ provider: 'xiaomi', model: Object.freeze(['mimo-v2.5', 'mimo-v2.6-flash']) }),
      currency: 'USD',
      unitSize: 1_000_000,
      prices: Object.freeze({ inputMiss: 0.14, inputHit: 0.0028, cacheWrite: 0, output: 0.28 }),
      source: 'builtin',
    }),
    Object.freeze({
      match: Object.freeze({ provider: 'xiaomi', model: Object.freeze(['mimo-v2.5-pro', 'mimo-v2.6-pro']) }),
      currency: 'USD',
      unitSize: 1_000_000,
      prices: Object.freeze({ inputMiss: 0.435, inputHit: 0.0036, cacheWrite: 0, output: 0.87 }),
      source: 'builtin',
    }),
    Object.freeze({
      match: Object.freeze({ provider: 'xiaomi', model: Object.freeze(['mimo-v2.5-pro-ultraspeed']) }),
      currency: 'USD',
      unitSize: 1_000_000,
      prices: Object.freeze({ inputMiss: 1.305, inputHit: 0.0108, cacheWrite: 0, output: 2.61 }),
      source: 'builtin',
    }),
    Object.freeze({
      match: Object.freeze({ provider: 'xiaomi', model: Object.freeze(['mimo-v2.6-pro-ultraspeed']) }),
      currency: 'USD',
      unitSize: 1_000_000,
      prices: Object.freeze({ inputMiss: 4.35, inputHit: 0.036, cacheWrite: 0, output: 8.7 }),
      source: 'builtin',
    }),
  ]),
})
