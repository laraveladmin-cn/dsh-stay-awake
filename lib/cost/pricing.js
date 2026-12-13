/**
 * Rule matching, tier selection and token-price arithmetic.
 *
 * All money is integer micro-units of the currency. A rule has one primary
 * currency; an optional explicit table in the other currency wins over FX
 * conversion (`fxPolicy: explicit-first`). Peak factor applies to token fees
 * only; `multiplier` applies to the (already peak-adjusted) token fee;
 * `perRequest` is added after both.
 */

import { toMicros, convertMicros } from './money.js'
import { normalizePeak, periodAt } from './calendar.js'
import { creditsFor, isFreeModel, rateFor } from './xdpool.js'

const CURRENCIES = new Set(['CNY', 'USD'])

function finiteNonNegative(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback
}

function asPrices(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  const inputMiss = finiteNonNegative(value.inputMiss, undefined)
  const output = finiteNonNegative(value.output, undefined)
  if (inputMiss === undefined || output === undefined) return null
  return {
    inputMiss,
    inputHit: finiteNonNegative(value.inputHit, inputMiss),
    cacheWrite: finiteNonNegative(value.cacheWrite, 0),
    output,
  }
}

function asTiers(value) {
  if (!Array.isArray(value)) return []
  const tiers = []
  for (const entry of value) {
    if (entry === null || typeof entry !== 'object') continue
    const prices = asPrices(entry.prices)
    if (prices === null) continue
    const upTo = entry.upToPromptTokens
    tiers.push({
      ...(typeof upTo === 'number' && Number.isFinite(upTo) && upTo > 0 ? { upToPromptTokens: upTo } : {}),
      prices,
      ...(asPrices(entry.pricesUsd) === null ? {} : { pricesUsd: asPrices(entry.pricesUsd) }),
    })
  }
  tiers.sort((a, b) => (a.upToPromptTokens ?? Infinity) - (b.upToPromptTokens ?? Infinity))
  return tiers
}

/**
 * Normalize one raw model rule into the internal shape.
 * @param {object} raw
 * @param {{ timezone: string, workdayRule: string, source?: string, effectiveFrom?: string }} defaults
 */
export function normalizeRule(raw, defaults) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
  const match = raw.match
  if (match === null || typeof match !== 'object' || Array.isArray(match)) return null
  const provider = typeof match.provider === 'string' ? match.provider.trim() : ''
  const modelValue = match.model
  const models = (Array.isArray(modelValue) ? modelValue : [modelValue])
    .filter((entry) => typeof entry === 'string' && entry.trim() !== '').map((entry) => entry.trim())
  if (provider === '' || models.length === 0) return null
  const currency = CURRENCIES.has(raw.currency) ? raw.currency : 'CNY'
  const prices = asPrices(raw.prices)
  if (prices === null) return null
  const unitSize = finiteNonNegative(raw.unitSize, 1_000_000)
  if (unitSize <= 0) return null
  const pricesUsd = asPrices(raw.pricesUsd)
  const pricesCny = asPrices(raw.pricesCny)
  const tiers = asTiers(raw.tiers)
  const peak = normalizePeak(raw.peak, defaults.timezone, defaults.workdayRule)
  const multiplier = typeof raw.multiplier === 'number' && Number.isFinite(raw.multiplier) && raw.multiplier >= 0
    ? raw.multiplier : 1
  const perRequest = finiteNonNegative(raw.perRequest, 0)
  return {
    match: { provider, model: models },
    currency,
    unitSize,
    prices,
    ...(pricesUsd === null ? {} : { pricesUsd }),
    ...(pricesCny === null ? {} : { pricesCny }),
    tiers,
    ...(peak === undefined ? {} : { peak }),
    multiplier,
    perRequest,
    source: typeof raw.source === 'string' ? raw.source : defaults.source ?? 'config',
    effectiveFrom: typeof raw.effectiveFrom === 'string' ? raw.effectiveFrom : defaults.effectiveFrom,
    officialUrl: typeof raw.officialUrl === 'string' ? raw.officialUrl : undefined,
    label: typeof raw.label === 'string' ? raw.label : undefined,
  }
}

/** Wildcard suffix match: `gpt-5*` matches `gpt-5-codex`; `*` matches anything. */
function modelMatches(pattern, model) {
  if (pattern === '*') return true
  if (pattern.endsWith('*')) return model.startsWith(pattern.slice(0, -1))
  return pattern === model
}

function matchScore(rule, provider, model) {
  const p = rule.match.provider === provider ? 2 : rule.match.provider === '*' ? 1 : 0
  let best = 0
  for (const pattern of rule.match.model) {
    if (!modelMatches(pattern, model)) continue
    const score = pattern === model ? 2 : 1
    if (score > best) best = score
  }
  return p === 0 || best === 0 ? 0 : p * 10 + best
}

/** Pick the best rule by exact-provider/exact-model specificity, then list order. */
export function selectRule(rules, provider, model) {
  let best = null
  let bestScore = 0
  for (const rule of rules) {
    if (rule === null || rule === undefined) continue
    const score = matchScore(rule, provider, model)
    if (score > bestScore) {
      best = rule
      bestScore = score
    }
  }
  return best
}

/** Select the tier whose upper bound contains the prompt; the last unbounded tier wins. */
export function selectTier(rule, promptTokens) {
  if (rule.tiers.length === 0) return { prices: rule.prices, pricesUsd: rule.pricesUsd, pricesCny: rule.pricesCny }
  for (const tier of rule.tiers) {
    if (tier.upToPromptTokens === undefined || promptTokens <= tier.upToPromptTokens) return tier
  }
  return rule.tiers[rule.tiers.length - 1]
}

function amountFor(prices, tokens, unitSize, factor, multiplier, perRequest) {
  const input = tokens.miss * prices.inputMiss + tokens.hit * prices.inputHit + tokens.write * prices.cacheWrite + tokens.out * prices.output
  return (input / unitSize) * factor * multiplier + perRequest
}

/**
 * Split the token fee of one attempt into the four price buckets.
 * `perRequest` is intentionally excluded: it belongs to the request as a
 * whole, so sum(parts) === amountFor(...) - perRequest.
 */
function partsFor(prices, tokens, unitSize, factor, multiplier) {
  const scale = (factor * multiplier) / unitSize
  return {
    miss: tokens.miss * prices.inputMiss * scale,
    hit: tokens.hit * prices.inputHit * scale,
    write: tokens.write * prices.cacheWrite * scale,
    out: tokens.out * prices.output * scale,
  }
}

function partsToMicros(parts) {
  return { miss: toMicros(parts.miss), hit: toMicros(parts.hit), write: toMicros(parts.write), out: toMicros(parts.out) }
}

function convertParts(parts, from, to, fx) {
  if (parts === null || parts === undefined || fx === null) return null
  return {
    miss: convertMicros(parts.miss, from, to, fx.usdPerCny),
    hit: convertMicros(parts.hit, from, to, fx.usdPerCny),
    write: convertMicros(parts.write, from, to, fx.usdPerCny),
    out: convertMicros(parts.out, from, to, fx.usdPerCny),
  }
}

function validTokens(tokens) {
  if (tokens === null || typeof tokens !== 'object') return null
  const miss = finiteNonNegative(tokens.miss, 0)
  const hit = finiteNonNegative(tokens.hit, 0)
  const write = finiteNonNegative(tokens.write, 0)
  const out = finiteNonNegative(tokens.out, 0)
  return { miss, hit, write, out, reasoning: finiteNonNegative(tokens.reasoning, 0) }
}

/**
 * Quote one attempt in both currencies.
 * @param {object} input
 * @param {{ miss:number, hit:number, write:number, out:number, reasoning?:number }} input.tokens
 * @param {object|undefined} input.rule
 * @param {number} input.at epoch ms
 * @param {ReturnType<import('./calendar.js').createCalendar>} input.calendar
 * @param {{ timezone: string, workdayRule: string }} input.defaults
 * @param {{ usdPerCny: number }|null} input.fx
 * @param {'explicit-first'|'always'} input.fxPolicy
 */
export function quoteAttempt({ tokens, rule, at, calendar, defaults, fx, fxPolicy = 'explicit-first' }) {
  const safe = validTokens(tokens)
  if (safe === null) return { priced: false, period: 'flat' }
  if (rule === null || rule === undefined) return { priced: false, period: 'flat' }
  // The price is KNOWN and it is zero: the catalog lists this model at 0
  // (free tier, or included in a subscription). Counting it as "unpriced"
  // claimed we could not know, and a ¥0.0000 figure read as a broken meter —
  // the projection turns this flag into 免费/套餐内.
  if (rule.zeroCost === true) {
    return {
      priced: true,
      free: true,
      period: 'flat',
      cny: 0,
      usd: 0,
      parts: null,
      converted: { cny: false, usd: false },
      calendarMissing: false,
    }
  }
  const promptTokens = safe.miss + safe.hit + safe.write
  const tier = selectTier(rule, promptTokens)
  const peak = rule.peak
  const period = periodAt(at, peak, calendar, defaults)
  const factor = period.period === 'offpeak' && peak !== undefined ? peak.offPeakFactor : 1
  const multiplier = rule.multiplier
  const perRequest = rule.perRequest
  const prices = tier?.prices ?? rule.prices
  const unitSize = rule.unitSize
  const primaryCurrency = rule.currency
  const amount = amountFor(prices, safe, unitSize, factor, multiplier, perRequest)
  const cnyMicros = primaryCurrency === 'CNY' ? toMicros(amount) : null
  const usdMicros = primaryCurrency === 'USD' ? toMicros(amount) : null

  const explicit = (currency) => {
    if (currency === primaryCurrency) return null
    if (fxPolicy === 'always') return null
    if (currency === 'USD') {
      const table = tier?.pricesUsd ?? rule.pricesUsd
      return table === undefined ? null : toMicros(amountFor(table, safe, unitSize, factor, multiplier, perRequest))
    }
    const table = tier?.pricesCny ?? rule.pricesCny
    return table === undefined ? null : toMicros(amountFor(table, safe, unitSize, factor, multiplier, perRequest))
  }

  let cny = cnyMicros
  let usd = usdMicros
  let cnyConverted = false
  let usdConverted = false
  if (cny === null) {
    const explicitUsd = explicit('USD')
    if (explicitUsd !== null) {
      usd = explicitUsd
    } else {
      usd = toMicros(amount)
    }
    cny = fx === null ? null : convertMicros(usd, 'USD', 'CNY', fx.usdPerCny)
    cnyConverted = cny !== null
  }
  if (usd === null) {
    const explicitCny = explicit('CNY')
    if (explicitCny !== null) {
      cny = explicitCny
    } else {
      cny = toMicros(amount)
    }
    usd = fx === null ? null : convertMicros(cny, 'CNY', 'USD', fx.usdPerCny)
    usdConverted = usd !== null
  }
  // A primary table with an explicit other-currency table: use it instead of
  // converting, so the CNY/USD pair reflects the official two-currency list.
  if (primaryCurrency === 'CNY' && fxPolicy !== 'always') {
    const explicitUsd = explicit('USD')
    if (explicitUsd !== null) { usd = explicitUsd; usdConverted = false }
  }
  if (primaryCurrency === 'USD' && fxPolicy !== 'always') {
    const explicitCny = explicit('CNY')
    if (explicitCny !== null) { cny = explicitCny; cnyConverted = false }
  }
  if (cny === null || usd === null) return { priced: false, period: period.period, rule }
  // Per-bucket token fees in both currencies, mirroring the table selection of
  // the totals above (explicit other-currency table first, FX conversion next).
  const primaryParts = partsToMicros(partsFor(prices, safe, unitSize, factor, multiplier))
  const tableParts = (table) => partsToMicros(partsFor(table, safe, unitSize, factor, multiplier))
  let cnyParts
  let usdParts
  if (primaryCurrency === 'CNY') {
    cnyParts = primaryParts
    const usdTable = fxPolicy === 'always' ? undefined : (tier?.pricesUsd ?? rule.pricesUsd)
    usdParts = usdTable === undefined ? convertParts(primaryParts, 'CNY', 'USD', fx) : tableParts(usdTable)
  } else {
    usdParts = primaryParts
    const cnyTable = fxPolicy === 'always' ? undefined : (tier?.pricesCny ?? rule.pricesCny)
    cnyParts = cnyTable === undefined ? convertParts(primaryParts, 'USD', 'CNY', fx) : tableParts(cnyTable)
  }
  return {
    priced: true,
    period: period.period,
    calendarMissing: period.missing,
    parts: { cny: cnyParts, usd: usdParts },
    unit: {
      inputMiss: prices.inputMiss,
      inputHit: prices.inputHit,
      cacheWrite: prices.cacheWrite,
      output: prices.output,
      perRequest,
      unitSize,
      multiplier,
      offPeakFactor: factor,
    },
    cny,
    usd,
    converted: { cny: cnyConverted, usd: usdConverted },
    rule,
  }
}

/**
 * Quote one attempt in **credits**, for an xdpool-billed route.
 *
 * The parallel branch to {@link quoteAttempt}: same four token buckets, priced
 * by the credit formula and then converted to money at the configured plan
 * rate. It exists because xdpool's lanes bill in credits and expose no
 * per-request price (`docs/需求/04-xdpool平台计费适配.md` §3.4).
 *
 * `k` is the calibration factor: the raw formula under-reports by a measured
 * 2.5×, and `k` corrects it without inventing a per-request price. `k = 1`
 * means "raw formula", which the result marks `estimated: true`.
 *
 * Returns `{ priced: false }` when the model has no coefficient: "we do not
 * know" must stay distinguishable from "this was free".
 *
 * @param {object} input
 * @param {{ miss:number, hit:number, write:number, out:number }} input.tokens
 * @param {string} input.model
 * @param {number} [input.k] calibration factor, default 1
 * @param {number} input.cnyPerCredit CNY per credit
 * @param {{ usdPerCny: number }|null} input.fx
 */
export function quoteCredits({ tokens, model, k = 1, cnyPerCredit: perCredit, fx }) {
  const safe = validTokens(tokens)
  if (safe === null) return { priced: false, unit: 'points' }
  const rate = rateFor(model)
  if (rate === undefined) {
    // A free-tier row costs nothing — that is a KNOWN answer, not a gap in the
    // coefficient table. Report it as priced-at-zero so the UI can say "free"
    // instead of "unknown", which would read as a broken plugin.
    if (isFreeModel(model)) {
      return {
        priced: true,
        unit: 'points',
        credits: 0,
        cny: 0,
        usd: 0,
        parts: { cny: { miss: 0, hit: 0, write: 0, out: 0 } },
        period: 'flat',
        calendarMissing: false,
        converted: { cny: false, usd: false },
        estimated: false,
        k: 1,
        cnyPerCredit: 0,
        free: true,
      }
    }
    return { priced: false, unit: 'points', reason: 'no-coefficient' }
  }
  const factor = Number.isFinite(k) && k > 0 ? k : 1
  const unit = Number.isFinite(perCredit) && perCredit >= 0 ? perCredit : 0

  const credits = creditsFor(safe, rate) * factor
  // Convert the UNROUNDED credit figure: rounding first and multiplying after
  // loses a digit of the money amount (0.32243572 -> 0.3224 changes the 6th dp).
  const cnyMicros = toMicros(credits * unit)
  const usdMicros = fx !== null && fx !== undefined && Number.isFinite(fx.usdPerCny) && fx.usdPerCny > 0
    ? convertMicros(cnyMicros, 'CNY', 'USD', fx.usdPerCny)
    : null

  // Per-bucket money in CNY micros, so the panel can break the figure down the
  // same way the money branch does. Cache writes bill at the input rate
  // (xdpool's table has no separate write coefficient).
  const bucket = (tokensIn, coefficient) => toMicros((tokensIn * coefficient * factor * unit) / 1_000_000)
  // The credit quote must be a drop-in for `quoteAttempt`'s result: the caller
  // folds it into the same money totals and reads `converted`, `period`,
  // `calendarMissing` and `parts.usd`. Missing fields there would throw or
  // silently zero a figure, so they are filled with neutral values.
  const cnyParts = {
    miss: bucket(safe.miss + safe.write, rate.input),
    hit: bucket(safe.hit, rate.cache),
    write: 0,
    out: bucket(safe.out, rate.output),
  }
  const usdParts = usdMicros === null
    ? null
    : {
        miss: fx !== null && fx !== undefined ? Math.round(cnyParts.miss * fx.usdPerCny) : 0,
        hit: fx !== null && fx !== undefined ? Math.round(cnyParts.hit * fx.usdPerCny) : 0,
        write: 0,
        out: fx !== null && fx !== undefined ? Math.round(cnyParts.out * fx.usdPerCny) : 0,
      }
  return {
    priced: true,
    unit: 'points',
    credits,
    cny: cnyMicros,
    usd: usdMicros,
    parts: { cny: cnyParts, ...(usdParts === null ? {} : { usd: usdParts }) },
    // A credit route has no peak/off-peak table and no calendar dependency.
    period: 'flat',
    calendarMissing: false,
    converted: { cny: false, usd: usdMicros !== null },
    // The raw formula is a known 2.5× under-report; without a calibration the
    // caller must present the figure as an estimate.
    estimated: factor === 1,
    k: factor,
    cnyPerCredit: unit,
  }
}
