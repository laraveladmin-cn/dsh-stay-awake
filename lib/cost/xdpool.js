/**
 * xdpool credit (积分) data and pure arithmetic.
 *
 * `dsh-xdpool` bills its WorkBuddy lanes in credits, not money, and its HTTP
 * routes carry no price fields at all (verified: `WorkBuddyResourceRow` has only
 * token/credit counts). Two things therefore have to be bundled here:
 *
 *   1. the per-million-token **credit coefficients** (`RATE_TABLE`), ported from
 *      xdpool's own `credits.ts` — that is the only way to turn a turn's token
 *      counts into a credit figure;
 *   2. the **official plan prices** from WorkBuddy/CodeBuddy's public pricing
 *      pages, which is the only defensible way to turn credits into money.
 *
 * Both are snapshots. The coefficients were measured 2026-11-06 upstream; the
 * prices were read 2026-12-11. Neither has a public API, so this module never
 * fetches anything — updating them means shipping a new plugin version.
 *
 * No imports on purpose: this is the leaf of the xdpool module graph, so the
 * client, the calibration and the meter can all depend on it without a cycle.
 */

/**
 * Credit coefficients by model id, as xdpool's billing gateway names them.
 *
 * Unit: **credits per million tokens**. Ported from `dsh-xdpool` 3.3.1
 * `lib/index.js` `RATE_TABLE`. Keys are lower-cased and matched
 * case-insensitively because the three sources that name a model upstream (the
 * pool catalog, the pack ledger, a channel listing) disagree on casing.
 *
 * The `(闲时)` suffix in xdpool's source marks DeepSeek's off-peak price; it is
 * used as the plain rate there and is kept as-is here.
 */
export const CREDIT_RATES = Object.freeze({
  'deepseek-v4.1-flash': Object.freeze({ input: 14.29, cache: 0.29, output: 57.1 }),
  'space-bunny': Object.freeze({ input: 15, cache: 3, output: 60 }),
  'minimax-m3.1-flash': Object.freeze({ input: 28.57, cache: 2.86, output: 114.3 }),
  'glm-5.3-flash': Object.freeze({ input: 14.86, cache: 4.29, output: 52 }),
  'mimo-v2.6-pro': Object.freeze({ input: 85.71, cache: 0.71, output: 171.4 }),
  'hy4-preview': Object.freeze({ input: 142.86, cache: 5.71, output: 285.7 }),
  'step-5-preview': Object.freeze({ input: 120, cache: 12, output: 342.9 }),
  'deepseek-v4-pro': Object.freeze({ input: 257.14, cache: 8.57, output: 771.4 }),
  'glm-5.3': Object.freeze({ input: 160, cache: 40, output: 560 }),
  'glm-5.2': Object.freeze({ input: 160, cache: 40, output: 560 }),
  'kimi-k2.8-preview': Object.freeze({ input: 158, cache: 41.43, output: 655.7 }),
  'kimi-k3.1-pro': Object.freeze({ input: 315.71, cache: 31.71, output: 1651.4 }),
  'kimi-k3-1': Object.freeze({ input: 485.71, cache: 48.57, output: 2428.6 }),
  'kimi-k3': Object.freeze({ input: 485.71, cache: 48.57, output: 2428.6 }),
})

/** The date the coefficients were measured upstream. Shown in the panel. */
export const CREDIT_RATES_MEASURED_AT = '2026-11-06'

/**
 * Pool ids that are ROUTING PRESETS, not models.
 *
 * xdpool publishes `auto`, `default`, `fast-model`, `balanced-model` and
 * `deep-model` as pickable rows; picking one lets the gateway choose a real
 * model per request. They have no coefficient of their own and never will —
 * the coefficient belongs to whichever model the gateway picked.
 *
 * The real id IS available: every `assistant/message` carries
 * `message.source.replayState.response.responseModel`, which names the model
 * that actually served the call (verified: 13/13 messages in a real session).
 * The projection passes that through, so a preset can be priced correctly.
 */
export const ROUTING_PRESET_IDS = Object.freeze([
  'auto',
  'default',
  'fast-model',
  'balanced-model',
  'deep-model',
])

/**
 * Model ids the gateway publishes as free (zero credit cost).
 *
 * `hy4-flash-free` carries `multiplier: 0` and the upstream tag
 * `badge:限时免费` — it genuinely costs no credits, which is a DIFFERENT fact
 * from "we do not know the price". Reporting it as an unpriced model would tell
 * the user the plugin is broken when in fact nothing was charged.
 *
 * Matched by the `-free`/`free` marker rather than an exhaustive list because
 * the pool renames these periodically; the multiplier from `/status` is the
 * authoritative signal and the meter prefers it when available.
 */
const FREE_MODEL_PATTERN = /(?:^|[-_:])free$/iu

/** Whether a model id looks like a free-tier row. */
export function isFreeModel(model) {
  if (typeof model !== 'string') return false
  const key = model.trim().toLowerCase()
  if (key === '') return false
  return FREE_MODEL_PATTERN.test(key) || key.endsWith('flash-free')
}

/** Whether a model id is a routing preset rather than a real model. */
export function isRoutingPreset(model) {
  if (typeof model !== 'string') return false
  const key = model.trim().toLowerCase()
  return ROUTING_PRESET_IDS.includes(key)
}

/**
 * Official plan prices, in CNY per credit.
 *
 * Read 2026-12-11 from:
 *   - https://www.workbuddy.cn/pricing
 *   - https://www.codebuddy.cn/docs/ide/Account/pricing
 *   - https://www.codebuddy.cn/docs/ide/Codebuddy-enterprise-edition/Codebuddy-enterprise-edition-Pricing
 *
 * `perCredit` is `price / credits`. The free tier is 0 (marginal cost of a gift
 * credit really is zero). `topup` is the refill price and therefore the most
 * expensive; subscriptions cluster between ¥1.40 and ¥2.48 per 100 credits.
 */
export const PLAN_PRICES = Object.freeze({
  free: Object.freeze({ perCredit: 0, label: '体验版 / 赠送额度' }),
  standard: Object.freeze({ perCredit: 0.0175, label: '标准版 连续包月（7 折）' }),
  'standard-list': Object.freeze({ perCredit: 0.02475, label: '标准版 月付原价' }),
  advanced: Object.freeze({ perCredit: 0.015556, label: '高级版 连续包月' }),
  flagship: Object.freeze({ perCredit: 0.014, label: '旗舰版 连续包月' }),
  topup: Object.freeze({ perCredit: 0.048, label: '加量包（补货价）' }),
  custom: Object.freeze({ perCredit: null, label: '自定义' }),
})

/** Every plan id, for config validation. */
export const PLAN_IDS = Object.freeze(Object.keys(PLAN_PRICES))

/** The plan used when the config says nothing or names something unknown. */
export const DEFAULT_PLAN = 'standard'

/**
 * The default CNY-per-credit rate (`standard`, ¥1.75 / 100 credits).
 *
 * Exported because tests and the panel both quote it; keeping one constant
 * avoids the panel and the arithmetic drifting apart.
 */
export const DEFAULT_CNY_PER_CREDIT = PLAN_PRICES[DEFAULT_PLAN].perCredit

/** Credit → CNY conversion is fixed at 100 credits = ¥1.75 by default. */
export const CREDITS_PER_CNY_UNIT = 100

/**
 * Resolve the CNY-per-credit rate for a plan.
 *
 * `custom` needs `cnyPerPoint` (the config field is named after the user-facing
 * wording "point"); a missing or non-positive value falls back to `standard`
 * rather than producing a zero-valued conversion.
 *
 * @param {string} plan
 * @param {number|null|undefined} customPerCredit
 * @returns {number}
 */
export function cnyPerCredit(plan, customPerCredit) {
  if (plan === 'custom') {
    const value = Number(customPerCredit)
    if (Number.isFinite(value) && value > 0) return value
    return DEFAULT_CNY_PER_CREDIT
  }
  const entry = PLAN_PRICES[plan]
  if (entry === undefined || entry.perCredit === null) return DEFAULT_CNY_PER_CREDIT
  return entry.perCredit
}

/** The label for a plan id, falling back to the default plan's label. */
export function planLabel(plan) {
  return PLAN_PRICES[plan]?.label ?? PLAN_PRICES[DEFAULT_PLAN].label
}

/**
 * Look up a model's credit coefficients.
 *
 * Matching is deliberately generous on casing and on a `provider/model` or
 * `buddy:model` prefix, because the id reaching the plugin comes from the
 * session event and its spelling varies by lane. It is **not** generous on the
 * model itself: an unknown model returns `undefined` so the caller can show
 * "unpriced" instead of inventing a rate.
 *
 * @param {unknown} model
 * @returns {{ input: number, cache: number, output: number }|undefined}
 */
export function rateFor(model) {
  if (typeof model !== 'string') return undefined
  let key = model.trim().toLowerCase()
  if (key === '') return undefined
  const direct = CREDIT_RATES[key]
  if (direct !== undefined) return direct
  // Strip a lane prefix (`buddy:`, `free:`, `xdpool/`, …) and retry.
  const tail = key.split(/[:/]/u).pop()
  if (tail !== undefined && tail !== key && tail !== '') {
    const byTail = CREDIT_RATES[tail]
    if (byTail !== undefined) return byTail
  }
  return undefined
}

/**
 * Credits for one attempt, using the three-coefficient formula.
 *
 * Mirrors xdpool's own `creditsOf()` so the numbers agree with its dashboard:
 * each term is per-million-token, so the sum is divided by 1e6.
 *
 * @param {{ miss?: number, hit?: number, write?: number, out?: number }} tokens
 *   `miss` is the **uncached** input (DSH reports it that way), `hit` is the
 *   cached read, `write` is cache creation, `out` is output.
 * @param {{ input: number, cache: number, output: number }} rate
 * @returns {number} credits (not rounded; callers round for display)
 */
export function creditsFor(tokens, rate) {
  const miss = nonNegative(tokens?.miss)
  const hit = nonNegative(tokens?.hit)
  const write = nonNegative(tokens?.write)
  const out = nonNegative(tokens?.out)
  // Cache *writes* are billed at the input rate: xdpool's table has no separate
  // write coefficient, and its own arithmetic folds them into the fresh input.
  const fresh = miss + write
  return (fresh * rate.input + hit * rate.cache + out * rate.output) / 1_000_000
}

/**
 * Credits for one attempt, or `null` when the model has no coefficient.
 *
 * The `null` is load-bearing: "we do not know the price" and "this was free"
 * are different statements, and a zero would collapse them.
 *
 * @param {{ miss?: number, hit?: number, write?: number, out?: number }} tokens
 * @param {unknown} model
 * @returns {number|null}
 */
export function creditsForModel(tokens, model) {
  const rate = rateFor(model)
  if (rate === undefined) return null
  return creditsFor(tokens, rate)
}

/**
 * Convert credits to CNY using the resolved rate.
 * @param {number} credits
 * @param {number} perCredit CNY per single credit
 */
export function creditsToCny(credits, perCredit) {
  if (!Number.isFinite(credits) || !Number.isFinite(perCredit)) return 0
  return credits * perCredit
}

/** A finite non-negative number, or 0. */
function nonNegative(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}
