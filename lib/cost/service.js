/**
 * Pricing/FX/calendar service.
 *
 * The service is synchronous on the read side (the projection view must be
 * synchronous) and asynchronous only while refreshing public sources. A
 * complete price snapshot is kept in memory and persisted through a small
 * cache file; a failed source keeps the last good value.
 */

import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { BUILTIN_FX, BUILTIN_PRICING } from './builtin.js'
import { createCalendar } from './calendar.js'
import { COMMUNITY_FX_URL, DEEPSEEK_CNY_URL, DEEPSEEK_USD_URL, ECB_URL, LITELLM_URL, beijingDate, deepseekRules, fetchHolidayCn, fetchText, parseCurrencyApi, parseDeepSeekMarkdown, parseEcbXml, parseGovNotice, parseLiteLlm } from './sources.js'
import { CURRENCIES, CURRENCY_CODES } from './currencies.js'
import { normalizeRule } from './pricing.js'
import { routeCandidates, sanitizeGateways, sanitizeRouteHints } from './upstream.js'

const CACHE_FORMAT = 1
const SNAPSHOT_LIMIT = 60
const MAX_CACHE_BYTES = 4 * 1024 * 1024

function isDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(value)
}

/** Deterministic compact hash for the served price/fx/calendar view. */
function revisionOf(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16)
}

/** Keep only sane USD-per-unit values for the currencies we display. */
function cleanRates(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  const out = {}
  for (const code of CURRENCY_CODES) {
    const rate = Number(value[code])
    if (Number.isFinite(rate) && rate > 0 && rate < 100_000) out[code] = rate
  }
  return Object.keys(out).length > 0 ? out : null
}

/** Merge official/community/builtin rates: official wins, then community, then bundled. */
function mergedRates(entry, community) {
  const merged = { ...BUILTIN_FX.rates }
  // Community fills every currency (including the ECB-only ones the ECB list
  // may omit on a given day); official ECB quotes then win for their codes.
  if (community !== null && community !== undefined) Object.assign(merged, community.rates)
  if (entry !== null && entry !== undefined && entry.rates !== null && typeof entry.rates === 'object') {
    for (const code of CURRENCY_CODES) {
      if (CURRENCIES[code].ecb !== true) continue
      const rate = entry.rates[code]
      if (Number.isFinite(rate) && rate > 0) merged[code] = rate
    }
    if (Number.isFinite(entry.usdPerCny)) merged.CNY = entry.usdPerCny
  }
  return merged
}

function normalizeSnapshot(raw, defaults) {
  if (raw === null || typeof raw !== 'object' || raw.format !== CACHE_FORMAT) return null
  const models = Array.isArray(raw.models)
    ? raw.models.map((entry) => normalizeRule(entry, defaults)).filter(Boolean)
    : []
  return {
    effectiveFrom: isDate(raw.effectiveFrom) ? raw.effectiveFrom : defaults.effectiveFrom,
    fetchedAt: Number.isFinite(raw.fetchedAt) ? raw.fetchedAt : 0,
    source: typeof raw.source === 'string' ? raw.source : defaults.source ?? 'cache',
    models,
  }
}

/**
 * @param {object} options
 * @param {object} options.config normalized plugin config
 * @param {object} options.log
 * @param {string|null} options.dataDir plugin data directory
 * @param {() => number} options.now
 * @param {typeof fetch} [options.fetchImpl]
 */
export function createPricingService({ config, log, dataDir, now = Date.now, fetchImpl = globalThis.fetch }) {
  const cost = config.cost
  const timezone = cost.timezone
  const defaults = { timezone, workdayRule: cost.workdayRule, source: 'builtin', effectiveFrom: undefined }
  const cachePath = dataDir === null ? null : join(dataDir, 'pricing-cache.json')
  const localFile = cost.pricing.file
  let calendar = createCalendar(cost.calendar)
  let remoteCalendar = { holidays: [], workdays: [] }
  const builtinRules = BUILTIN_PRICING.models.map((entry) => normalizeRule(entry, { ...defaults, source: 'builtin' })).filter(Boolean)
  let configRules = []
  let fileRules = []
  let catalogRules = []
  let catalogInfo = null
  // Live route → API gateway URL hints (from DSH settings and plugin credential
  // records) and the gateway host → upstream vendor index from the DSH catalog.
  // Both are optional; without them the curated provider aliases still apply.
  let routeHints = {}
  let catalogGateways = {}
  let snapshots = []
  let communityFx = null
  let fxHistory = [{ date: BUILTIN_FX.date, usdPerCny: BUILTIN_FX.usdPerCny, source: BUILTIN_FX.source, rates: { ...BUILTIN_FX.rates } }]
  let fetchedAt = 0
  let lastError = null
  let revision = ''
  let disposed = false
  // The xdpool credit meter, attached by the runtime after startup. `null`
  // means "no xdpool on this host", which every reader must handle.
  let xdpoolMeter = null
  let refreshing = null
  const sourceStatus = {
    deepseek: { ok: null, date: null, error: null },
    ecb: { ok: null, date: null, error: null },
    gov: { ok: null, date: null, error: null },
    litellm: { ok: null, date: null, error: null },
    openrouter: { ok: null, date: null, error: null, disabled: !cost.pricingUpdate.sources.openrouter },
    community: { ok: null, date: null, error: null, disabled: !cost.pricingUpdate.sources.community },
    calendar: { ok: null, date: null, error: null },
  }

  function rebuildConfigRules() {
    configRules = (Array.isArray(cost.pricing.models) ? cost.pricing.models : [])
      .map((entry) => normalizeRule(entry, { ...defaults, source: 'config' })).filter(Boolean)
  }
  rebuildConfigRules()

  function loadLocalFile() {
    if (typeof localFile !== 'string' || localFile.trim() === '') { fileRules = []; return }
    try {
      const raw = JSON.parse(readFileSync(localFile, 'utf8'))
      const models = Array.isArray(raw?.models) ? raw.models : []
      fileRules = models.map((entry) => normalizeRule(entry, { ...defaults, source: 'file' })).filter(Boolean)
    } catch (error) {
      fileRules = []
      log?.warn?.(`cost: local pricing file unreadable (${error?.code ?? 'error'}); ignoring`)
    }
  }

  function loadCache() {
    if (cachePath === null) return
    try {
      const raw = JSON.parse(readFileSync(cachePath, 'utf8'))
      if (raw?.format !== CACHE_FORMAT) return
      snapshots = (Array.isArray(raw.snapshots) ? raw.snapshots : [])
        .map((entry) => normalizeSnapshot({ ...entry, format: CACHE_FORMAT }, defaults)).filter(Boolean)
        .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
        .slice(-SNAPSHOT_LIMIT)
      fxHistory = (Array.isArray(raw.fx) ? raw.fx : [])
        .filter((entry) => isDate(entry?.date) && Number.isFinite(entry?.usdPerCny) && entry.usdPerCny > 0.01 && entry.usdPerCny < 10)
        .map((entry) => ({ date: entry.date, usdPerCny: entry.usdPerCny, source: typeof entry.source === 'string' ? entry.source : 'cache', rates: cleanRates(entry.rates) ?? { ...BUILTIN_FX.rates } }))
        .sort((a, b) => a.date.localeCompare(b.date))
      if (fxHistory.length === 0) fxHistory = [{ date: BUILTIN_FX.date, usdPerCny: BUILTIN_FX.usdPerCny, source: BUILTIN_FX.source, rates: { ...BUILTIN_FX.rates } }]
      const cachedCommunity = raw?.community
      if (cachedCommunity !== null && typeof cachedCommunity === 'object') {
        const rates = cleanRates(cachedCommunity.rates)
        if (rates !== null && rates.USD !== undefined) {
          communityFx = { date: isDate(cachedCommunity.date) ? cachedCommunity.date : null, rates, fetchedAt: Number.isFinite(cachedCommunity.fetchedAt) ? cachedCommunity.fetchedAt : 0 }
        }
      }
      fetchedAt = Number.isFinite(raw.fetchedAt) ? raw.fetchedAt : 0
      const cachedCalendar = raw?.calendar
      if (cachedCalendar !== null && typeof cachedCalendar === 'object') {
        const dates = (value) => (Array.isArray(value) ? value : [])
          .filter((date) => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(date))
        const holidays = dates(cachedCalendar.holidays)
        const workdays = dates(cachedCalendar.workdays)
        if (holidays.length > 0 || workdays.length > 0) {
          remoteCalendar = { holidays, workdays }
          rebuildCalendar()
        }
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') log?.warn?.(`cost: pricing cache unreadable (${error?.code ?? 'error'}); using built-in`)
    }
  }

  function saveCache() {
    if (cachePath === null) return
    const payload = JSON.stringify({
      format: CACHE_FORMAT,
      fetchedAt,
      snapshots: snapshots.slice(-SNAPSHOT_LIMIT),
      fx: fxHistory.slice(-400),
    })
    if (Buffer.byteLength(payload, 'utf8') > MAX_CACHE_BYTES) {
      snapshots = snapshots.slice(-20)
    }
    try {
      mkdirSync(dirname(cachePath), { recursive: true })
      const temporary = `${cachePath}.${process.pid}.tmp`
      const remoteCalendarCache = remoteCalendar.holidays.length === 0 && remoteCalendar.workdays.length === 0
        ? {}
        : { calendar: remoteCalendar }
      writeFileSync(temporary, JSON.stringify({
        format: CACHE_FORMAT,
        fetchedAt,
        snapshots: snapshots.slice(-SNAPSHOT_LIMIT),
        fx: fxHistory.slice(-400),
        ...(communityFx === null ? {} : { community: communityFx }),
        ...remoteCalendarCache,
      }), 'utf8')
      renameSync(temporary, cachePath)
    } catch (error) {
      log?.warn?.(`cost: could not write pricing cache: ${error?.message ?? error}`)
    }
  }

  loadLocalFile()
  loadCache()

  function fxAt(date) {
    let chosen = null
    for (const entry of fxHistory) {
      if (entry.date <= date) chosen = entry
      else break
    }
    return chosen ?? fxHistory[0] ?? null
  }

  function fxView() {
    const latest = fxHistory[fxHistory.length - 1] ?? null
    const base = latest ?? { date: BUILTIN_FX.date, usdPerCny: BUILTIN_FX.usdPerCny, source: BUILTIN_FX.source }
    return {
      date: base.date,
      usdPerCny: base.usdPerCny,
      source: base.source ?? 'builtin',
      rates: mergedRates(latest, communityFx),
      communityDate: communityFx !== null ? communityFx.date : null,
      communitySource: communityFx !== null ? 'community' : null,
    }
  }

  function snapshotsAt(date) {
    let chosen = null
    for (const snapshot of snapshots) {
      if (snapshot.effectiveFrom <= date) chosen = snapshot
      else break
    }
    return chosen
  }

  /** Resolve the best rule for a route at one request date. */
  function resolveRule(provider, model, date) {
    if (typeof provider !== 'string' || typeof model !== 'string') return null
    const snapshot = snapshotsAt(date)
    // config/file/auto/builtin precedence is encoded by source-group order; the
    // compact selectFrom picks the most specific rule inside a group. To keep
    // source precedence, try each group in order and only move to the next
    // group when no rule matches.
    //
    // Inside a group the raw provider is tried before any alias, so an
    // account-specific rule (config or local file) always wins over the rule
    // borrowed from the vendor channel it routes to.
    // The host's own catalog ranks after the public snapshots: official and
    // community prices (with DeepSeek peak windows) stay authoritative where
    // they exist, and the catalog only fills providers/models they lack.
    const hint = Object.hasOwn(routeHints, provider) ? routeHints[provider] : null
    const providers = routeCandidates(provider, hint, catalogGateways)
    for (const group of [configRules, fileRules, snapshot?.models ?? [], catalogRules, builtinRules]) {
      for (const candidate of providers) {
        const found = selectFrom(group, candidate, model)
        if (found !== null) return found
      }
    }
    return null
  }

  /**
   * Replace the DSH model-catalog rules (loaded asynchronously at startup).
   * Passing an empty list disables the source without touching the others.
   * @param {Array} rules normalized `dsh-catalog` rules
   * @param {{version?: string, providers?: number, models?: number, cached?: boolean, source?: string}|null} info
   */
  function setCatalogRules(rules, info = null, gateways = null) {
    catalogRules = (Array.isArray(rules) ? rules : []).filter((rule) => rule !== null
      && typeof rule === 'object'
      && rule.match !== null && typeof rule.match === 'object'
      && typeof rule.match.provider === 'string'
      && Array.isArray(rule.match.model)
      && rule.prices !== null && typeof rule.prices === 'object')
    catalogInfo = info === null || typeof info !== 'object' ? null : { ...info }
    if (gateways !== null && gateways !== undefined) catalogGateways = sanitizeGateways(gateways)
    computeRevision()
  }

  /**
   * Replace the live provider-route hints (route id → `{ baseUrl }`).
   * Called by the runtime resolver whenever DSH settings or a wrapper plugin's
   * active model endpoint changes. Pass `{}` to clear.
   */
  function setRouteHints(hints) {
    const next = sanitizeRouteHints(hints)
    if (JSON.stringify(next) === JSON.stringify(routeHints)) return false
    routeHints = next
    computeRevision()
    return true
  }

  function selectFrom(rules, provider, model) {
    // Imported lazily to keep this module's public surface small and avoid a
    // circular import when pricing.js starts using the service in tests.
    let best = null
    let bestScore = 0
    for (const rule of rules) {
      if (!rule) continue
      const score = scoreRule(rule, provider, model)
      if (score > bestScore) { best = rule; bestScore = score }
    }
    return best
  }

  function scoreRule(rule, provider, model) {
    const p = rule.match.provider === provider ? 2 : rule.match.provider === '*' ? 1 : 0
    if (p === 0) return 0
    let best = 0
    for (const pattern of rule.match.model) {
      if (pattern === '*') best = Math.max(best, 1)
      else if (pattern.endsWith('*') && model.startsWith(pattern.slice(0, -1))) best = Math.max(best, 1)
      else if (pattern === model) best = Math.max(best, 2)
    }
    return best === 0 ? 0 : p * 10 + best
  }

  function priceVersions() {
    const result = new Set()
    for (const entry of snapshots) result.add(entry.effectiveFrom)
    if (snapshots.length === 0) result.add(BUILTIN_PRICING.version)
    return [...result]
  }

  function modelRules() {
    const out = {}
    for (const rule of builtinRules) {
      const key = `${rule.match.provider}/${rule.match.model[0]}`
      out[key] = ruleView(rule)
    }
    return out
  }

  function ruleView(rule) {
    return {
      priced: true,
      currency: rule.currency,
      source: rule.source,
      peak: rule.peak === undefined ? null : {
        windows: rule.peak.windows.map((window) => ({ start: window.start, end: window.end })),
        rule: rule.peak.rule,
        offPeakFactor: rule.peak.offPeakFactor,
        timezone: rule.peak.timezone,
      },
    }
  }

  function computeRevision() {
    revision = revisionOf({
      snapshots: snapshots.map((snapshot) => ({ date: snapshot.effectiveFrom, source: snapshot.source, models: snapshot.models })),
      // Normalize rate key order so a cache round-trip produces the same revision.
      fx: fxHistory.map((entry) => ({ ...entry, rates: cleanRates(entry.rates) })),
      communityFx: communityFx === null ? null : { date: communityFx.date, rates: cleanRates(communityFx.rates) },
      calendar: [...calendar.coveredYears()],
      config: configRules,
      file: fileRules,
      catalog: catalogRules,
      routes: routeHints,
      gateways: catalogGateways,
      workdayRule: cost.workdayRule,
      timezone: cost.timezone,
    })
  }
  computeRevision()

  function stale() {
    if (fetchedAt === 0) return true
    return now() - fetchedAt > 36 * 60 * 60 * 1000
  }

  function status() {
    return {
      revision,
      ready: true,
      priceVersions: priceVersions(),
      fx: fxView(),
      calendar: { years: calendar.coveredYears(), timezone, workdayRule: cost.workdayRule },
      fetchedAt,
      stale: stale(),
      sources: sourceStatus,
      catalog: catalogInfo,
      xdpool: xdpoolMeter === null ? null : {
        available: xdpoolMeter.status().available === true,
        plan: xdpoolMeter.status().plan,
        cnyPerCredit: xdpoolMeter.status().cnyPerCredit,
        calibrationDay: xdpoolMeter.status().calibrationDay,
        calibrated: Object.keys(xdpoolMeter.status().calibration).length,
        gift: xdpoolMeter.status().gift.gift === true,
        coverage: xdpoolMeter.status().coverage,
      },
      lastError,
    }
  }

  function rebuildCalendar() {
    const holidays = [...(cost.calendar?.holidays ?? []), ...remoteCalendar.holidays]
    const workdays = [...(cost.calendar?.workdays ?? []), ...remoteCalendar.workdays]
    calendar = createCalendar({ holidays, workdays })
  }

  function appendSnapshot(source, models, date) {
    if (!Array.isArray(models) || models.length === 0) return false
    const latest = snapshots[snapshots.length - 1]
    if (latest !== undefined && latest.effectiveFrom > date) {
      lastError = 'source-backdated'
      return false
    }
    const previous = snapshotsAt(date)
    const carried = (previous?.models ?? []).filter((rule) => rule.source !== source && rule.source !== 'builtin')
    const rank = { official: 0, community: 1 }
    const complete = [...carried, ...models].sort((a, b) => (rank[a.source] ?? 9) - (rank[b.source] ?? 9))
    const signature = JSON.stringify(complete)
    if (latest !== undefined && JSON.stringify(latest.models) === signature && latest.effectiveFrom === date) return false
    snapshots = [...snapshots, { effectiveFrom: date, fetchedAt: now(), source, models: complete }]
      .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
      .slice(-SNAPSHOT_LIMIT)
    computeRevision()
    return true
  }

  async function refreshDeepSeek() {
    const options = { fetchImpl, timeoutMs: 15_000, maxBytes: 1_000_000, allowInsecure: cost.pricingUpdate.allowInsecure }
    const [cnyText, usdText] = await Promise.all([
      fetchText(DEEPSEEK_CNY_URL, options),
      fetchText(DEEPSEEK_USD_URL, options),
    ])
    const cny = parseDeepSeekMarkdown(cnyText, 'CNY')
    const usd = parseDeepSeekMarkdown(usdText, 'USD')
    if (Object.keys(cny.rows).length === 0) throw new Error(cny.error ?? 'deepseek-invalid')
    const date = beijingDate(now())
    const rules = deepseekRules(cny, usd, { effectiveFrom: date, timezone, workdayRule: cost.workdayRule })
    if (rules.length === 0) throw new Error('deepseek-empty')
    appendSnapshot('official', rules, date)
    sourceStatus.deepseek = { ok: true, date, error: null, count: rules.length }
    return { ok: true, count: rules.length }
  }

  async function refreshEcb() {
    const text = await fetchText(ECB_URL, { fetchImpl, timeoutMs: 10_000, maxBytes: 1_000_000, allowInsecure: cost.pricingUpdate.allowInsecure })
    const rate = parseEcbXml(text)
    const rates = { ...(rate.rates ?? {}), CNY: rate.usdPerCny }
    const existing = fxHistory.find((entry) => entry.date === rate.date)
    if (existing !== undefined) {
      // Replace whatever fallback snapshot was bundled for this date: only the
      // official ECB quotes should drive the official rate map.
      existing.usdPerCny = rate.usdPerCny
      existing.source = 'ecb'
      existing.rates = rates
    } else {
      fxHistory = [...fxHistory, { date: rate.date, usdPerCny: rate.usdPerCny, source: 'ecb', rates }]
        .sort((a, b) => a.date.localeCompare(b.date)).slice(-400)
    }
    computeRevision()
    sourceStatus.ecb = { ok: true, date: rate.date, error: null, usdPerCny: rate.usdPerCny, currencies: Object.keys(rates).length }
    return { ok: true, date: rate.date }
  }

  /**
   * Community-wide FX table: fills the currencies the ECB does not publish
   * (TWD/VND/SAR/AED/RUB…). Official ECB rates always win in `mergedRates`.
   */
  async function refreshCommunityFx() {
    const options = { fetchImpl, timeoutMs: 15_000, maxBytes: 1_000_000, allowInsecure: cost.pricingUpdate.allowInsecure }
    const mirrors = Array.isArray(cost.pricingUpdate.mirrors) ? cost.pricingUpdate.mirrors : []
    const candidates = [COMMUNITY_FX_URL, ...mirrors.map((base) => COMMUNITY_FX_URL.replace('https://cdn.jsdelivr.net', base))]
    let text = null
    let failure = null
    for (const url of candidates) {
      try {
        text = await fetchText(url, options)
        break
      } catch (error) {
        failure = error
      }
    }
    if (text === null) throw failure ?? new Error('currency-api-unreachable')
    let json
    try {
      json = JSON.parse(text)
    } catch {
      throw new Error('currency-api-json')
    }
    const parsed = parseCurrencyApi(json)
    const rates = cleanRates(parsed.rates)
    if (rates === null) throw new Error('currency-api-empty')
    communityFx = { date: parsed.date, rates, fetchedAt: now() }
    sourceStatus.community = { ok: true, date: parsed.date, error: null, count: Object.keys(rates).length }
    computeRevision()
    return { ok: true, date: parsed.date, count: Object.keys(rates).length }
  }

  async function refreshCalendar() {
    const year = new Date(now()).getUTCFullYear()
    const years = [year, year + 1]
    const holidays = []
    const workdays = []
    let officialYear = null
    let officialOk = false
    for (const targetYear of years) {
      let community = null
      try {
        community = await fetchHolidayCn(targetYear, { fetchImpl, timeoutMs: 10_000, maxBytes: 1_000_000, allowInsecure: cost.pricingUpdate.allowInsecure })
      } catch {
        community = null
      }
      const url = cost.pricingUpdate.holidayNoticeUrls?.[String(targetYear)]
        ?? community?.papers?.[0]
        ?? (targetYear === 2026 ? 'https://www.gov.cn/zhengce/zhengceku/202511/content_7047091.htm'
          : targetYear === 2027 ? 'https://www.gov.cn/zhengce/zhengceku/202611/content_7085102.htm'
            : undefined)
      let notice = null
      if (typeof url === 'string') {
        try {
          const html = await fetchText(url, { fetchImpl, timeoutMs: 15_000, maxBytes: 1_000_000, allowInsecure: cost.pricingUpdate.allowInsecure })
          notice = parseGovNotice(html)
          if (notice.year !== targetYear) notice = null
        } catch {
          notice = null
        }
      }
      if (notice !== null) {
        holidays.push(...notice.holidays)
        workdays.push(...notice.workdays)
        officialYear = targetYear
        officialOk = true
      } else if (community !== null) {
        holidays.push(...community.holidays)
        workdays.push(...community.workdays)
      }
    }
    if (holidays.length === 0 && workdays.length === 0) throw new Error('calendar-empty')
    remoteCalendar = { holidays: [...new Set(holidays)].sort(), workdays: [...new Set(workdays)].sort() }
    rebuildCalendar()
    computeRevision()
    sourceStatus.calendar = { ok: true, date: String(new Date(now()).getUTCFullYear()), error: null, official: officialOk, officialYear }
    sourceStatus.gov = { ...sourceStatus.calendar }
    return { ok: true, official: officialOk, years }
  }

  async function refreshLiteLlm() {
    const text = await fetchText(LITELLM_URL, { fetchImpl, timeoutMs: 30_000, maxBytes: 8 * 1024 * 1024, allowInsecure: cost.pricingUpdate.allowInsecure })
    const rules = parseLiteLlm(JSON.parse(text), { effectiveFrom: beijingDate(now()) })
    const date = beijingDate(now())
    appendSnapshot('community', rules, date)
    sourceStatus.litellm = { ok: true, date, error: null, count: rules.length }
    return { ok: true, count: rules.length }
  }

  async function refresh() {
    if (refreshing !== null) return refreshing
    if (cost.pricingUpdate.mode === 'off') return { ok: true, skipped: true }
    refreshing = (async () => {
      const results = {}
      const tasks = []
      if (cost.pricingUpdate.sources.official) {
        tasks.push(refreshDeepSeek().then((value) => { results.deepseek = value }).catch((error) => {
          sourceStatus.deepseek = { ok: false, date: sourceStatus.deepseek.date, error: String(error?.message ?? error) }
          lastError = String(error?.message ?? error)
          log?.warn?.(`cost: DeepSeek pricing refresh failed: ${error?.message ?? error}`)
        }))
        tasks.push(refreshEcb().then((value) => { results.ecb = value }).catch((error) => {
          sourceStatus.ecb = { ok: false, date: sourceStatus.ecb.date, error: String(error?.message ?? error) }
          log?.warn?.(`cost: ECB refresh failed: ${error?.message ?? error}`)
        }))
        tasks.push(refreshCalendar().then((value) => { results.calendar = value }).catch((error) => {
          sourceStatus.calendar = { ok: false, date: sourceStatus.calendar.date, error: String(error?.message ?? error) }
          log?.warn?.(`cost: holiday calendar refresh failed: ${error?.message ?? error}`)
        }))
      }
      if (cost.pricingUpdate.sources.community) {
        tasks.push(refreshLiteLlm().then((value) => { results.litellm = value }).catch((error) => {
          sourceStatus.litellm = { ok: false, date: sourceStatus.litellm.date, error: String(error?.message ?? error) }
          log?.warn?.(`cost: LiteLLM refresh failed: ${error?.message ?? error}`)
        }))
        tasks.push(refreshCommunityFx().then((value) => { results.communityFx = value }).catch((error) => {
          sourceStatus.community = { ok: false, date: sourceStatus.community.date, error: String(error?.message ?? error) }
          log?.warn?.(`cost: community FX refresh failed: ${error?.message ?? error}`)
        }))
      }
      await Promise.all(tasks)
      fetchedAt = now()
      saveCache()
      computeRevision()
      return { ok: true, fetchedAt, results }
    })()
    try {
      return await refreshing
    } finally {
      refreshing = null
    }
  }

  return {
    get ready() { return true },
    get calendar() { return calendar },
    get config() { return cost },
    get timezone() { return timezone },
    resolveRule,
    setCatalogRules,
    setRouteHints,
    /** Attach (or detach with `null`) the xdpool credit meter. */
    setXdpoolState(meter) {
      xdpoolMeter = meter ?? null
      // A new calibration changes every credit figure, so the projection must
      // re-price. Same mechanism the price sources use.
      computeRevision()
    },
    /** Whether a provider id is one of xdpool's credit-billed lanes. */
    isXdpoolProvider(provider) {
      return xdpoolMeter?.isXdpoolProvider(provider) === true
    },
    /** The calibration factor for a model (1 when uncalibrated or absent). */
    calibrationFor(model) {
      return xdpoolMeter?.kForModel(model) ?? 1
    },
    /** CNY per credit for the configured plan. */
    cnyPerCredit() {
      return xdpoolMeter?.perCredit() ?? null
    },
    /** The meter snapshot the projection reads; `null` when unattached. */
    xdpoolStatus() {
      return xdpoolMeter?.status() ?? null
    },
    fxAt,
    fxView,
    status,
    refresh,
    reloadLocalFile() { loadLocalFile(); computeRevision() },
    dispose() { disposed = true },
    get disposed() { return disposed },
    priceVersions,
    modelRules,
    revision: () => revision,
    stale,
  }
}
