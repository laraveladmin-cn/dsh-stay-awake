/**
 * Bundled DeepSeek price snapshot. This is the offline fallback and the
 * "factory default" before the first public-source refresh. Prices are per
 * 1,000,000 tokens; peak windows are Beijing time.
 */

export const BUILTIN_FX = Object.freeze({
  date: '2026-12-04',
  usdPerCny: 0.14991,
  source: 'ecb',
})

export const BUILTIN_PRICING = Object.freeze({
  version: 'builtin-2026-12-07',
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
  ]),
})
