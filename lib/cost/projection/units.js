/**
 * Unit bookkeeping for the cost view: which units a session has spent, and
 * which unit the current route bills in.
 *
 * The projection's `view` must be synchronous, so this module is pure: it takes
 * the already-folded attempts and the meter's snapshot and returns plain data.
 * No network, no clock reads beyond what the caller passes.
 *
 * THE MIXED-SESSION PROBLEM
 *
 * A session can switch models mid-conversation. If it spent money on one model
 * and credits on another, collapsing that into a single figure silently drops
 * one side. So the view carries both totals separately and a `display` verdict;
 * the client decides how to show them, and money and credits are never added
 * together (they are different quantities).
 *
 * @module lib/cost/projection/units
 */

import { creditsForModel, isFreeModel, isRoutingPreset, planLabel } from '../xdpool.js'

/** Unit identifiers carried on the wire. */
export const UNIT_MONEY = 'money'
export const UNIT_POINTS = 'points'

/**
 * Which unit a provider bills in.
 *
 * `xdpool` and `xdpool-global` bill in credits; every other provider has a
 * money price table. The distinction is per ATTEMPT, not per session.
 *
 * @param {unknown} provider
 * @param {(provider: string) => boolean} isXdpoolProvider
 * @returns {string} `points` | `money`
 */
export function unitForProvider(provider, isXdpoolProvider) {
  return typeof provider === 'string' && isXdpoolProvider(provider) ? UNIT_POINTS : UNIT_MONEY
}

/**
 * Fold attempts into per-unit totals.
 *
 * @param {Array<{provider: string|null, model: string|null, tokens: object|null}>} attempts
 * @param {object} context
 * @param {(provider: string) => boolean} context.isXdpoolProvider
 * @param {(tokens: object, model: string) => number|null} context.creditsOf
 * @param {(model: string) => number} context.calibrationFor
 * @returns {{
 *   points: { requests: number, total: number, unpriced: number },
 *   money: { requests: number },
 *   display: 'points'|'money'|'mixed'|'none',
 * }}
 */
export function foldUnits(attempts, context) {
  const points = { requests: 0, total: 0, unpriced: 0, free: 0 }
  // Counts attempts that fell back to the neutral factor because THEIR model
  // has no calibration. A global "is anything calibrated?" check would print a
  // bare figure for an uncalibrated model merely because some other model was
  // calibrated — §3.4.3 wants the ≈ on the rows that actually lacked a factor.
  let neutral = 0
  let moneyRequests = 0
  for (const attempt of Array.isArray(attempts) ? attempts : []) {
    if (attempt === null || typeof attempt !== 'object') continue
    if (attempt.tokens === null || attempt.tokens === undefined) continue
    const unit = unitForProvider(attempt.provider, context.isXdpoolProvider)
    if (unit === UNIT_MONEY) {
      moneyRequests += 1
      continue
    }
    points.requests += 1
    // A routing preset (`auto`, `fast-model`, …) carries no coefficient; the
    // model that actually answered does, and the host reports it as
    // `servedModel`. Price the served model so a preset is not written off as
    // unpriced — the same resolution `priceAttempts` performs for the money
    // figures, kept in step here so the two never disagree.
    const model = pricingModelFor(attempt.model, attempt.servedModel, context.isRoutingPreset)
    // A free-tier row costs nothing: count it as a priced zero, not as unknown.
    if (typeof context.isFreeModel === 'function' && context.isFreeModel(model) === true) {
      points.free += 1
      continue
    }
    const credits = context.creditsOf(attempt.tokens, model)
    if (credits === null) {
      points.unpriced += 1
      continue
    }
    const factor = context.calibrationFor(model)
    const usable = Number.isFinite(factor) && factor > 0 ? factor : 1
    if (usable === 1) neutral += 1
    points.total += credits * usable
  }
  return {
    points: { ...points, total: round(points.total, 6), neutral },
    money: { requests: moneyRequests },
    display: displayVerdict(points.requests, moneyRequests),
  }
}

/**
 * The verdict a session's unit mix implies.
 *
 * `none` means "nothing priced yet", which the client renders as no amount at
 * all rather than as zero.
 */
export function displayVerdict(pointsRequests, moneyRequests) {
  const hasPoints = pointsRequests > 0
  const hasMoney = moneyRequests > 0
  if (hasPoints && hasMoney) return 'mixed'
  if (hasPoints) return 'points'
  if (hasMoney) return 'money'
  return 'none'
}

/**
 * The route to expose as `currentRoute`.
 *
 * `null` when the session has not sent a request yet: the host does not tell a
 * plugin what the picker is showing, so "selected but not yet used" is
 * unknowable and must not be guessed.
 *
 * @param {{provider: string, model: string}|null} route
 * @param {(provider: string) => boolean} isXdpoolProvider
 * @returns {{provider: string, model: string, unit: string}|null}
 */
export function describeRoute(route, isXdpoolProvider) {
  if (route === null || route === undefined) return null
  if (typeof route.provider !== 'string' || typeof route.model !== 'string') return null
  return {
    provider: route.provider,
    model: route.model,
    unit: unitForProvider(route.provider, isXdpoolProvider),
  }
}

/** Round without carrying float noise onto the wire. */
function round(value, digits) {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}


/**
 * The model id to price an attempt with.
 *
 * When the request asked for a routing preset, the coefficient lives on the
 * model that answered. `isRoutingPreset` is injected through the context so
 * this module stays free of the xdpool data table.
 *
 * @param {string|null} model
 * @param {string|null} servedModel
 * @param {(model: string) => boolean} [isPreset]
 */
function pricingModelFor(model, servedModel, isPreset) {
  if (typeof servedModel !== 'string' || servedModel === '') return model
  if (typeof isPreset === 'function' && isPreset(model) === true) return servedModel
  return model
}


/**
 * Which model id to price a credit attempt with.
 *
 * A routing preset has no coefficient; the served model does. Prefer the served
 * model when the configured id is a preset, otherwise keep the configured id so
 * a directly-named model is priced by its own row.
 *
 * @param {string|null} model the id the request asked for
 * @param {string|null} servedModel the id that actually answered
 * @returns {string|null}
 */
export function creditPricingModel(model, servedModel) {
  if (typeof servedModel === 'string' && servedModel !== '' && isRoutingPreset(model)) return servedModel
  return model
}

/** The `foldUnits` context built from the pricing service. Shared by all callers. */
export function foldContext(pricing) {
  return {
    isXdpoolProvider: (provider) => pricing.isXdpoolProvider(provider),
    creditsOf: (tokens, model) => creditsForModel(tokens, model),
    calibrationFor: (model) => pricing.calibrationFor(model),
    isRoutingPreset,
    isFreeModel,
  }
}

/** The pooled gift verdict: whether the money behind a credit was free. */
export function giftVerdict(pricing) {
  return pricing.xdpoolStatus?.()?.gift?.gift === true
}

/** Shape a `foldUnits` credit result for the wire, including its money equivalent. */
export function pointsView(folded, pricing) {
  const perCredit = pricing.cnyPerCredit()
  const cny = perCredit === null || perCredit === undefined ? null : folded.total * perCredit
  return {
    total: folded.total,
    requests: folded.requests,
    unpriced: folded.unpriced,
    free: folded.free,
    // "Estimated" means "this figure rests on the raw formula somewhere".
    // `folded.neutral` counts the attempts priced with k = 1 because their own
    // model was uncalibrated — exactly the set §3.4.3 asks to mark ≈. Falling
    // back to the global check keeps older callers working.
    estimated: typeof folded.neutral === 'number'
      ? folded.neutral > 0 && folded.requests > 0
      : isUncalibrated(pricing, folded),
    cny: cny === null ? null : Math.round(cny * 1_000_000) / 1_000_000,
  }
}

/** Whether a credit total rests on the neutral factor for any of its models. */
export function isUncalibrated(pricing) {
  // `foldUnits` already applies k; the view's honest flag is "no model was
  // calibrated", which the meter reports as an empty calibration table.
  const status = pricing.xdpoolStatus?.() ?? null
  return status === null || Object.keys(status.calibration ?? {}).length === 0
}

/** The meter facts the panel shows: plan, rate, coverage, calibration, charges. */
export function xdpoolView(pricing) {
  const status = pricing.xdpoolStatus?.() ?? null
  if (status === null) return null
  return {
    available: status.available === true,
    probed: status.probed === true,
    plan: status.plan ?? 'standard',
    planLabel: planLabel(status.plan ?? 'standard'),
    cnyPerCredit: status.cnyPerCredit ?? null,
    calibrationDay: status.calibrationDay ?? null,
    // The gateway's own charge for that day, for the panel's 权威对照 row (A8).
    authorities: status.authorities ?? { day: null, byModel: {}, total: 0, byClass: {} },
    // Pool composition. The session cannot be attributed to an account, so this
    // explains WHY the inline 免 appears or not rather than splitting a turn.
    accounts: status.accounts ?? { list: [], counts: { gift: 0, paid: 0, unknown: 0 } },
    calibrated: Object.keys(status.calibration ?? {}).length,
    calibration: status.calibration ?? {},
    samples: status.samples ?? {},
    gift: status.gift?.gift === true,
    giftReason: status.gift?.reason ?? null,
    coverage: status.coverage ?? { models: 0, priced: 0 },
    lastError: status.lastError ?? null,
    timezone: status.timezone ?? null,
  }
}

/**
 * Attach the two billing-kind totals to the session `unitMix`.
 *
 * `points.cny/usd` is the credit equivalent (the reset cost), `money.cny/usd` is
 * what the direct-API lanes actually charged. They are reported side by side and
 * never pre-summed: `totals.cost` stays the merged figure, which only `money`
 * display mode may use as a single number.
 *
 * Why this exists: without the split, the only session figure available was the
 * merged total, so `both` mode printed `credits + ¥(direct + credits)` — the
 * credit equivalent was counted twice.
 *
 * @param {object} mix the `foldUnits`-derived unit mix
 * @param {{cny: number, usd: number}} creditMicros credit-side money in micros
 * @param {{cny: number, usd: number}} moneyMicros direct-API money in micros
 */
export function withSplitAmounts(mix, creditMicros, moneyMicros) {
  const toAmount = (micros) => ({
    cny: round(micros.cny / 1_000_000, 6),
    usd: round(micros.usd / 1_000_000, 6),
  })
  return {
    ...mix,
    points: { ...mix.points, ...toAmount(creditMicros) },
    money: { ...mix.money, ...toAmount(moneyMicros) },
  }
}
