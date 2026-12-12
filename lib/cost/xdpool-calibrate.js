/**
 * Calibration factor `k`: how far the credit formula is from what the gateway
 * actually charged.
 *
 * WHY THIS EXISTS
 *
 * `dsh-xdpool` exposes no per-request charge. A probe (2026-12-11) showed the
 * two data sources are not even the same granularity: three real calls produced
 * `Δcalls = 3` on `/usage` but `Δrequests = 0..1` and `Δspent = 0` on
 * `/spend/report`. So "share the day's charge by token weight" cannot work —
 * the numerator and the denominator describe different populations.
 *
 * What does work is a single ratio per model:
 *
 *     k = Σ charged(account, model) / Σ weight(account, model)
 *
 * applied to the formula for every attempt of that model. It cannot fix a
 * single turn's precision, but it removes the systematic 2.5× underestimate
 * without inventing a per-request price.
 *
 * THREE RULES THAT ARE LOAD-BEARING
 *
 * 1. **Only matched accounts.** The `/usage` ring buffer holds the current
 *    process's calls and may cover only some accounts. Summing a charge row for
 *    an account with no usage rows inflates `k` (measured: 5.469 vs the correct
 *    2.567). An account contributes only when it has both sides.
 *
 * 2. **Yesterday's finished day, not today's running total.** The projection
 *    recomputes the whole session on every event, so a `k` that drifts during
 *    the day makes every historical turn's amount move. Taking the last
 *    *completed* local day freezes `k` for 24 hours.
 *
 * 3. **Clamp and deadband.** A ratio built from a handful of calls is noise;
 *    outside `[0.5, 8]` it is treated as unusable. A change smaller than 2% is
 *    ignored so measurement jitter does not trigger a re-price.
 */

import { localParts } from './calendar.js'

/** Ratios outside this band are treated as unusable and fall back to 1. */
export const K_MIN = 0.5
export const K_MAX = 8

/** The neutral factor: the raw formula, no calibration. */
export const K_NEUTRAL = 1

/** Weight below this is too little evidence to build a ratio from. */
export const K_MIN_WEIGHT = 0.5

/** A relative change smaller than this is ignored. */
export const K_DEADBAND = 0.02

/**
 * The local `YYYY-MM-DD` key for an instant, in the timezone the caller uses.
 *
 * xdpool stamps its charge days with the machine's local calendar
 * (`spendDayKey` uses `new Date(ms)`), so this must use the same notion of a
 * day. The caller passes its configured timezone; when that differs from the
 * machine's, the meter reports it rather than silently mixing days.
 *
 * @param {number} atMs
 * @param {string} timezone
 * @returns {string}
 */
export function dayKeyAt(atMs, timezone) {
  const parts = localParts(atMs, timezone)
  return parts.date
}

/**
 * The day before `dayKey` in the local calendar.
 * @param {string} dayKey `YYYY-MM-DD`
 * @param {string} timezone
 * @returns {string}
 */
export function previousDayKey(dayKey, timezone) {
  const at = Date.parse(`${dayKey}T12:00:00Z`)
  if (!Number.isFinite(at)) return dayKey
  return dayKeyAt(at - 24 * 60 * 60 * 1000, timezone)
}

/**
 * Per-`(account, model)` weight sums from normalized usage entries.
 *
 * @param {Array<{account: string, model: string, at: number, miss: number, hit: number, out: number}>} entries
 * @param {(model: unknown) => {input: number, cache: number, output: number}|undefined} rateFor
 * @param {{ dayKey?: string, timezone?: string }} [filter]
 * @returns {Map<string, number>} keyed by `${account}\u0000${model}`
 */
export function weightByAccountModel(entries, rateFor, filter = {}) {
  const out = new Map()
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (entry === null || typeof entry !== 'object') continue
    if (filter.dayKey !== undefined && filter.timezone !== undefined) {
      if (dayKeyAt(entry.at, filter.timezone) !== filter.dayKey) continue
    }
    const rate = rateFor(entry.model)
    if (rate === undefined) continue
    const weight = (entry.miss * rate.input + entry.hit * rate.cache + entry.out * rate.output) / 1_000_000
    if (!Number.isFinite(weight) || weight <= 0) continue
    const key = `${entry.account}\u0000${entry.model}`
    out.set(key, (out.get(key) ?? 0) + weight)
  }
  return out
}

/**
 * Per-`(account, model)` charged credits from normalized spend rows.
 *
 * @param {Array<{accountId: string, model: string, spent: number, requests: number}>} rows
 * @param {{ accountIdToLabel?: Map<string, string> }} [options]
 * @returns {Map<string, number>} keyed by `${account}\u0000${model}`
 */
export function spendByAccountModel(rows, options = {}) {
  const toLabel = options.accountIdToLabel
  const out = new Map()
  for (const row of Array.isArray(rows) ? rows : []) {
    if (row === null || typeof row !== 'object') continue
    if (!Number.isFinite(row.spent) || row.spent < 0) continue
    // `/usage` labels accounts with their display label while `/spend/report`
    // keys them by id, so the two maps have to be joined on the label.
    const account = toLabel?.get(row.accountId) ?? row.accountId
    const key = `${account}\u0000${row.model}`
    out.set(key, (out.get(key) ?? 0) + row.spent)
  }
  return out
}

/**
 * Compute `k` per model from one day's matched accounts.
 *
 * @param {object} input
 * @param {Array} input.spendRows rows for the target day
 * @param {Array} input.usageEntries all retained usage entries
 * @param {(model: unknown) => object|undefined} input.rateFor
 * @param {string} input.dayKey target local day
 * @param {string} input.timezone
 * @param {Map<string, string>} [input.accountIdToLabel]
 * @returns {{ byModel: Record<string, number>, samples: Record<string, {spent: number, weight: number, accounts: number}>, dayKey: string }}
 */
export function calibrate({ spendRows, usageEntries, rateFor, dayKey, timezone, accountIdToLabel }) {
  const weights = weightByAccountModel(usageEntries, rateFor, { dayKey, timezone })
  const spends = spendByAccountModel(spendRows, { accountIdToLabel })

  /** @type {Record<string, {spent: number, weight: number, accounts: number}>} */
  const accum = {}
  // Iterate the intersection: an account contributes only when BOTH sides exist.
  for (const [key, spent] of spends) {
    const weight = weights.get(key)
    if (weight === undefined || weight < K_MIN_WEIGHT) continue
    const separator = key.indexOf('\u0000')
    const model = key.slice(separator + 1)
    const bucket = accum[model] ?? (accum[model] = { spent: 0, weight: 0, accounts: 0 })
    bucket.spent += spent
    bucket.weight += weight
    bucket.accounts += 1
  }

  /** @type {Record<string, number>} */
  const byModel = {}
  /** @type {Record<string, {spent: number, weight: number, accounts: number}>} */
  const samples = {}
  for (const [model, bucket] of Object.entries(accum)) {
    if (!(bucket.weight > 0)) continue
    const raw = bucket.spent / bucket.weight
    samples[model] = {
      spent: round(bucket.spent, 4),
      weight: round(bucket.weight, 6),
      accounts: bucket.accounts,
    }
    // An all-zero charge day says nothing about the ratio; keep it neutral.
    if (!(bucket.spent > 0)) continue
    if (!Number.isFinite(raw) || raw < K_MIN || raw > K_MAX) continue
    byModel[model] = round(raw, 6)
  }

  return { byModel, samples, dayKey }
}

/**
 * Whether a freshly computed `k` should replace the cached one.
 *
 * Two reasons to keep the old value: the new one is not usable, or it moved by
 * less than the deadband (measurement jitter must not re-price history).
 *
 * @param {number|undefined} previous
 * @param {number|undefined} next
 * @returns {boolean}
 */
export function shouldReplaceK(previous, next) {
  if (next === undefined || !Number.isFinite(next) || next < K_MIN || next > K_MAX) return false
  if (previous === undefined || !Number.isFinite(previous)) return true
  if (previous === next) return false
  const base = Math.abs(previous)
  if (base === 0) return true
  return Math.abs(next - previous) / base >= K_DEADBAND
}

/**
 * Merge a new calibration into the cached one, applying the deadband.
 * @param {Record<string, number>} previous
 * @param {Record<string, number>} next
 * @returns {Record<string, number>}
 */
export function mergeCalibration(previous, next) {
  const merged = { ...previous }
  for (const [model, value] of Object.entries(next ?? {})) {
    if (shouldReplaceK(previous[model], value)) merged[model] = value
  }
  return merged
}

/** The factor to use for a model: the calibrated one, or the neutral 1. */
export function kFor(calibration, model) {
  const value = calibration?.[model]
  return Number.isFinite(value) && value >= K_MIN && value <= K_MAX ? value : K_NEUTRAL
}

/** Round to `digits` decimals without carrying float noise into the cache. */
function round(value, digits) {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}
