/**
 * The xdpool credit meter: cached state that the projection reads synchronously.
 *
 * The projection's `view` runs on every host event and **must not await** (the
 * host calls it synchronously). So all network work happens here, in a poller,
 * and the projection only ever reads `status()` — a plain object snapshot.
 *
 * WHAT IT KEEPS
 *
 *   - `calibration`: per-model `k`, taken from the last COMPLETED local day so
 *     that a session's historical amounts do not drift during the day;
 *   - `gift`: whether the pool's credits are gift credits (pooled, conservative);
 *   - `coverage`: how many pool models actually have a coefficient, for the panel.
 *
 * WHY YESTERDAY
 *
 * The projection recomputes the whole session on each event. A `k` derived from
 * today's running total would move every few minutes and drag every historical
 * turn's amount with it. Freezing `k` to the previous finished day makes it
 * constant for 24 hours; the cost is that a brand-new model shows the neutral
 * factor until tomorrow, which the panel states rather than hides.
 *
 * @module lib/cost/xdpool-meter
 */

import { calibrate, kFor, mergeCalibration, previousDayKey, dayKeyAt } from './xdpool-calibrate.js'
import { detectGift, judgeAccount } from './xdpool-gift.js'
import { cnyPerCredit, rateFor, PLAN_IDS } from './xdpool.js'

/** How often `/usage` is re-read (cheap, local ring buffer). */
export const DEFAULT_POLL_USAGE_MS = 30_000
/** How often `/spend/report` is re-read (expensive: dozens of upstream calls). */
export const DEFAULT_POLL_SPEND_MS = 300_000

/**
 * @param {object} options
 * @param {ReturnType<import('./xdpool-client.js').createXdpoolClient>} options.client
 * @param {object} options.config normalized plugin config
 * @param {{ warn?: Function, info?: Function }} [options.log]
 * @param {() => number} [options.now]
 * @param {(fn: Function, ms: number) => unknown} [options.setInterval]
 * @param {(timer: unknown) => void} [options.clearInterval]
 */
export function createXdpoolMeter({
  client,
  config,
  log = {},
  now = Date.now,
  setInterval: schedule = (fn, ms) => setInterval(fn, ms),
  clearInterval: unschedule = (timer) => clearInterval(timer),
}) {
  const xdpoolConfig = config?.cost?.xdpool ?? {}
  const timezone = config?.cost?.timezone ?? 'Asia/Shanghai'

  let disposed = false
  let probed = false
  let available = false
  let lastError = null
  let calibration = {}
  let calibrationDay = null
  // The authoritative charge rows for the calibration day, kept so the panel can
  // put "what the gateway says" next to "what we estimated" (§3.4.4 / A8).
  let authorities = { day: null, byModel: {}, total: 0, byClass: {} }
  let lastSpendBody = null
  // Per-account gift/paid verdicts. The SESSION cannot be attributed to an
  // account (its events carry none), but the POOL can be described, and the
  // gateway's own daily charge is per account — so that figure CAN be split.
  let accounts = { list: [], counts: { gift: 0, paid: 0, unknown: 0 } }
  // Set once a `k` has been taken from the running day, so later refreshes do
  // not re-price history from a still-growing total.
  let frozenDay = null
  let samples = {}
  let gift = { gift: false, reason: null }
  let coverage = { models: 0, priced: 0 }
  let planPerCredit = cnyPerCredit(xdpoolConfig.plan, xdpoolConfig.cnyPerPoint)
  let pollUsageTimer = null
  let pollSpendTimer = null
  let lastUsageAt = 0
  let lastSpendAt = 0

  /** The snapshot the projection reads. Never throws, never async. */
  function status() {
    return {
      available,
      probed,
      calibration,
      calibrationDay,
      frozenDay,
      authorities,
      accounts,
      samples,
      gift,
      coverage,
      cnyPerCredit: planPerCredit,
      plan: xdpoolConfig.plan ?? 'standard',
      lastError,
      lastUsageAt,
      lastSpendAt,
      timezone,
    }
  }

  /**
   * Judge each pool account as gift-funded, paid, or unknown.
   *
   * Account-level only: the session never says which account served a turn, so
   * this describes the POOL, and the daily charge can then be split by it.
   */
  function classifyAccounts(list) {
    const out = []
    const counts = { gift: 0, paid: 0, unknown: 0 }
    for (const account of Array.isArray(list) ? list : []) {
      const verdict = judgeAccount(account?.packages)
      out.push({ id: account?.id ?? '', label: account?.label ?? '', verdict })
      counts[verdict] += 1
    }
    return { list: out, counts }
  }

  /**
   * Whether a provider id belongs to xdpool's lanes.
   *
   * xdpool registers several providers, not just the two the document named:
   * `xdpool`, `xdpool-global`, `xdpool-free`, `xdpool-aggregate`,
   * `xdpool-magpie` (verified in dsh-xdpool 3.3.1). A session routed through one
   * of the extra lanes used to fall to the MONEY branch, where xdpool has no
   * price rule — so its turns read as "unpriced" instead of credits.
   *
   * The namespaced prefix is the stable part; a new `xdpool-*` lane should not
   * need a code change. No other provider starts with `xdpool`, so the prefix
   * keeps the zero-regression guarantee for every non-xdpool route.
   */
  function isXdpoolProvider(provider) {
    if (typeof provider !== 'string') return false
    return provider.toLowerCase().startsWith('xdpool')
  }

  /** The calibration factor for a model (1 when uncalibrated). */
  function kForModel(model) {
    return kFor(calibration, model)
  }

  /** The CNY-per-credit rate in force. */
  function perCredit() {
    return planPerCredit
  }

  /**
   * Refresh calibration, preferring the previous completed local day.
   *
   * Two reads are needed: the charge rows (which day, which model, how much) and
   * the usage rows (how much weight that model accumulated). Accounts are joined
   * on their display label because `/usage` labels rows while `/spend/report`
   * keys them by id.
   *
   * WHY THERE IS A TODAY FALLBACK
   *
   * "Yesterday only" is stable but useless on a fresh install, a restart, or a
   * machine that was off yesterday: `/spend/report` has no row for that day, so
   * `k` stays 1.0 and every figure is a raw-formula estimate. Meanwhile the
   * CURRENT day may already hold settled charges (observed: 5 rows on the day
   * of a restart, with yesterday completely empty).
   *
   * So: use yesterday when it has matched samples, otherwise fall back to
   * today. Today's value is frozen for the rest of the day (`frozenDay`) so the
   * reason "yesterday only" exists — historical amounts must not drift — still
   * holds: once a `k` is taken from today, later refreshes do not re-price it.
   */
  async function refreshCalibration() {
    const today = dayKeyAt(now(), timezone)
    const yesterday = previousDayKey(today, timezone)
    const [statusBody, usageBody, spendBody] = await Promise.all([
      client.status(),
      client.usage(),
      client.spendReport(2),
    ])
    if (disposed) return

    if (statusBody === null && usageBody === null && spendBody === null) {
      available = false
      lastError = 'xdpool-unreachable'
      return
    }
    available = true
    lastError = null
    if (spendBody !== null) lastSpendBody = spendBody

    if (statusBody !== null) {
      // Map id -> label so the charge rows can be joined to the usage rows.
      const accountIdToLabel = new Map()
      for (const account of statusBody.accounts) {
        if (account.id !== '' && account.label !== '') accountIdToLabel.set(account.id, account.label)
      }
      accounts = classifyAccounts(statusBody.accounts)
      gift = detectGift({
        accounts: statusBody.accounts,
        plan: xdpoolConfig.plan,
        giftBadge: xdpoolConfig.giftBadge ?? 'auto',
      })
      let priced = 0
      for (const model of statusBody.models) if (rateFor(model) !== undefined) priced += 1
      coverage = { models: statusBody.models.length, priced }

      const usageEntries = usageBody?.entries ?? []
      const readDay = (day) => calibrate({
        spendRows: spendBody?.days?.[day] ?? [],
        usageEntries,
        rateFor,
        dayKey: day,
        timezone,
        accountIdToLabel,
      })
      // Yesterday first: a finished day is stable and is the documented rule.
      let result = readDay(yesterday)
      let usedDay = yesterday
      let fromToday = false
      // A `k` taken from today is frozen for the rest of the day: re-reading a
      // running total would move every historical amount (the exact drift the
      // yesterday rule prevents).
      if (Object.keys(result.byModel).length === 0 && frozenDay !== today) {
        const todayResult = readDay(today)
        if (Object.keys(todayResult.byModel).length > 0) {
          result = todayResult
          usedDay = today
          fromToday = true
        }
      }
      // The deadband lives in mergeCalibration: a sub-2% move must not re-price
      // the whole session, so a jittery reading keeps yesterday's value.
      calibration = mergeCalibration(calibration, result.byModel)
      calibrationDay = usedDay
      samples = result.samples
      // Keep the gateway's own per-model charge for the day we calibrated on.
      // The panel pairs it with the session estimate; the two are NOT expected
      // to match (the authoritative figure covers every session and device).
      // Prefer the calibration day, but fall back to the most recent day that
      // actually has rows: a freshly restarted host has no yesterday, and
      // pairing the panel with an empty day would read as "the gateway charged
      // nothing" instead of "no data for that day".
      const spendByDay = spendBody?.days ?? {}
      const daysWithRows = Object.keys(spendByDay)
        .filter((day) => Array.isArray(spendByDay[day]) && spendByDay[day].length > 0)
        .sort()
      const authorityDay = Array.isArray(spendByDay[usedDay]) && spendByDay[usedDay].length > 0
        ? usedDay
        : (daysWithRows.length > 0 ? daysWithRows[daysWithRows.length - 1] : null)
      const byModel = {}
      let total = 0
      for (const row of spendByDay[authorityDay] ?? []) {
        if (row === null || typeof row !== 'object') continue
        if (!Number.isFinite(row.spent)) continue
        byModel[row.model] = round6((byModel[row.model] ?? 0) + row.spent)
        total += row.spent
      }
      // Split that charge by the ACCOUNT's gift/paid verdict. This is the only
      // level at which the two kinds are separable: the gateway reports spend
      // per account, while a session's events carry no account at all.
      const byClass = { gift: 0, paid: 0, unknown: 0 }
      const verdictById = new Map(accounts.list.map((entry) => [entry.id, entry.verdict]))
      for (const row of perAccountDayByDay(authorityDay)) {
        const verdict = verdictById.get(row.accountId) ?? 'unknown'
        byClass[verdict] = round6((byClass[verdict] ?? 0) + row.spent)
      }
      authorities = { day: authorityDay, byModel, total: round6(total), byClass }
      // Lock a today-derived calibration so the rest of the day stays put.
      if (fromToday) frozenDay = today
    }
    lastSpendAt = now()
  }

  /** Cheap re-read of `/usage` only; kept for the panel's live counters. */
  async function refreshUsage() {
    const usageBody = await client.usage()
    if (disposed || usageBody === null) return
    available = true
    lastUsageAt = now()
  }

  /** Probe once, then start polling when xdpool answers. */
  async function probe() {
    probed = true
    await refreshCalibration()
    if (disposed) return
    if (!available) {
      log.info?.('stay-awake: xdpool not detected; credit display stays off')
      return
    }
    log.info?.(
      `stay-awake: xdpool meter active (plan=${xdpoolConfig.plan ?? 'standard'}, `
      + `calibrated=${Object.keys(calibration).length} models, gift=${gift.gift})`,
    )
    const usageMs = Number(xdpoolConfig.pollUsage) > 0 ? Number(xdpoolConfig.pollUsage) * 1000 : DEFAULT_POLL_USAGE_MS
    const spendMs = Number(xdpoolConfig.pollSpend) > 0 ? Number(xdpoolConfig.pollSpend) * 1000 : DEFAULT_POLL_SPEND_MS
    pollUsageTimer = schedule(() => {
      Promise.resolve(refreshUsage()).catch(() => {})
    }, usageMs)
    pollSpendTimer = schedule(() => {
      Promise.resolve(refreshCalibration()).catch((error) => {
        log.warn?.(`stay-awake: xdpool calibration failed: ${error?.message ?? error}`)
      })
    }, spendMs)
    for (const timer of [pollUsageTimer, pollSpendTimer]) {
      if (timer !== null && typeof timer === 'object' && typeof timer.unref === 'function') timer.unref()
    }
  }

  /** The per-account rows for one day, from the last spend read. */
  function perAccountDayByDay(day) {
    if (day === null) return []
    return (lastSpendBody?.perAccountDay ?? []).filter((row) => row.day === day)
  }

  /** Round to 6 decimals without carrying float noise onto the wire. */
  function round6(value) {
    return Math.round(value * 1_000_000) / 1_000_000
  }

  function dispose() {
    disposed = true
    if (pollUsageTimer !== null) unschedule(pollUsageTimer)
    if (pollSpendTimer !== null) unschedule(pollSpendTimer)
    pollUsageTimer = null
    pollSpendTimer = null
  }

  return {
    get disposed() { return disposed },
    status,
    isXdpoolProvider,
    kForModel,
    perCredit,
    probe,
    refreshCalibration,
    refreshUsage,
    dispose,
    /** Plan ids, re-exported so the panel and config validate the same list. */
    plans: PLAN_IDS,
  }
}
