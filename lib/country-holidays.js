/**
 * Public-holiday calendars for countries other than China.
 *
 * China's legal workday calendar (with its make-up workdays) comes from the
 * statutory source in lib/cost/calendar.js. Every other country reads its
 * national public holidays from the public Nager.Date API, cached under the
 * plugin data directory so an offline host replays the last fetched years.
 *
 * Only nationwide holidays count as days off: a public holiday confined to a
 * few counties/states is not a workday boundary for the whole country. The
 * weekend days come from Intl.Locale's CLDR week data, so countries whose
 * weekend is Friday–Saturday are not forced onto Saturday–Sunday.
 *
 * When a country has no data for a year (offline before the first fetch), the
 * schedule degrades to Monday–Friday and the status reports the gap.
 */

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { isCountryCode } from './countries.js'
import { fetchText } from './cost/sources.js'

const CACHE_FORMAT = 1
const CACHE_FILE = 'country-holidays.json'
const DATE = /^\d{4}-\d{2}-\d{2}$/u
const HOUR_MS = 60 * 60 * 1000

/**
 * Keep only nationwide public holidays from a Nager.Date payload.
 *
 * `global: true` means the holiday covers the whole country. Nager sometimes
 * lists a nationwide holiday once per subdivision instead (the UK's New Year's
 * Day): when the holiday's `counties` cover every subdivision seen in the
 * year's payload, it is nationwide too. Holidays confined to a subset stay out.
 *
 * @param {unknown} payload parsed PublicHolidays JSON
 * @returns {string[]} sorted YYYY-MM-DD dates
 */
export function parsePublicHolidays(payload) {
  if (!Array.isArray(payload)) return []
  const publicEntries = payload.filter((entry) => entry !== null && typeof entry === 'object'
    && typeof entry.date === 'string' && DATE.test(entry.date)
    && Array.isArray(entry.types) && entry.types.includes('Public'))
  const counties = new Set()
  for (const entry of publicEntries) {
    if (Array.isArray(entry.counties)) for (const county of entry.counties) counties.add(county)
  }
  const dates = new Set()
  for (const entry of publicEntries) {
    const list = Array.isArray(entry.counties) ? entry.counties : []
    const nationwide = entry.global === true
      || list.length === 0
      || (counties.size > 0 && [...counties].every((county) => list.includes(county)))
    if (nationwide) dates.add(entry.date)
  }
  return [...dates].sort()
}

const WEEKEND_CACHE = new Map()

/**
 * JS weekday numbers (0 = Sunday … 6 = Saturday) that are the weekend in a
 * country. Intl's `weekend` uses ISO weekdays (1 = Monday … 7 = Sunday).
 * Falls back to Saturday–Sunday on engines without CLDR week data.
 */
export function weekendDays(country) {
  if (WEEKEND_CACHE.has(country)) return WEEKEND_CACHE.get(country)
  let days = [0, 6]
  try {
    const locale = new Intl.Locale(`und-${country}`).maximize()
    const info = locale.weekInfo ?? (typeof locale.getWeekInfo === 'function' ? locale.getWeekInfo() : null)
    if (info !== null && info !== undefined && Array.isArray(info.weekend) && info.weekend.length > 0) {
      days = [...new Set(info.weekend.map((day) => day % 7))]
    }
  } catch {
    // Keep Saturday–Sunday.
  }
  WEEKEND_CACHE.set(country, days)
  return days
}

function weekdayOf(date) {
  return new Date(`${date}T00:00:00Z`).getUTCDay()
}

function readCacheFile(path) {
  let text
  try {
    text = readFileSync(path, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
  return JSON.parse(text)
}

/**
 * @param {object} [options]
 * @param {string|null} [options.dataDir] plugin data directory (null = memory only)
 * @param {Function} [options.log]
 * @param {() => number} [options.now]
 * @param {typeof fetch} [options.fetchImpl]
 * @param {boolean} [options.autoRefresh] false in tests that inject a clock
 * @param {number} [options.refreshMs]
 * @param {number} [options.retryMs]
 * @param {number} [options.timeoutMs]
 */
export function createCountryHolidays({
  dataDir = null,
  log = null,
  now = Date.now,
  fetchImpl = globalThis.fetch,
  autoRefresh = true,
  refreshMs = 24 * HOUR_MS,
  retryMs = 10 * 60 * 1000,
  timeoutMs = 10_000,
  maxBytes = 1_000_000,
} = {}) {
  const cachePath = dataDir === null ? null : join(dataDir, CACHE_FILE)
  /** @type {Map<string, { years: Map<number, Set<string>>, fetchedAt: number }>} */
  const countries = new Map()
  const inFlight = new Map()
  const attemptedAt = new Map()

  if (cachePath !== null) {
    try {
      const raw = readCacheFile(cachePath)
      if (raw !== null && raw !== undefined && typeof raw === 'object') {
        for (const [country, entry] of Object.entries(raw.countries ?? {})) {
          if (!isCountryCode(country) || entry === null || typeof entry !== 'object') continue
          const years = new Map()
          for (const [year, dates] of Object.entries(entry.years ?? {})) {
            if (!/^\d{4}$/u.test(year) || !Array.isArray(dates)) continue
            const set = new Set(dates.filter((date) => typeof date === 'string' && DATE.test(date) && date.startsWith(`${year}-`)))
            if (set.size > 0) years.set(Number(year), set)
          }
          if (years.size > 0) {
            countries.set(country, { years, fetchedAt: Number.isFinite(entry.fetchedAt) ? entry.fetchedAt : 0 })
          }
        }
      }
    } catch (error) {
      log?.warn?.(`stay-awake: country holiday cache unreadable (${error?.code ?? 'error'}); refetching`)
    }
  }

  function saveCache() {
    if (cachePath === null) return
    const payload = { format: CACHE_FORMAT, countries: {} }
    for (const [country, entry] of countries) {
      payload.countries[country] = {
        fetchedAt: entry.fetchedAt,
        years: Object.fromEntries([...entry.years.entries()].map(([year, set]) => [String(year), [...set].sort()])),
      }
    }
    try {
      mkdirSync(dirname(cachePath), { recursive: true })
      const temporary = `${cachePath}.${process.pid}.tmp`
      writeFileSync(temporary, JSON.stringify(payload), 'utf8')
      renameSync(temporary, cachePath)
    } catch (error) {
      log?.warn?.(`stay-awake: could not write country holiday cache: ${error?.message ?? error}`)
    }
  }

  async function fetchYear(country, year) {
    const url = `https://date.nager.at/api/v3/PublicHolidays/${year}/${country}`
    const text = await fetchText(url, { fetchImpl, timeoutMs, maxBytes })
    return parsePublicHolidays(JSON.parse(text))
  }

  async function refresh(country) {
    if (country === 'CN' || !isCountryCode(country)) return false
    if (typeof fetchImpl !== 'function') return false
    const year = new Date(now()).getUTCFullYear()
    const wanted = [year - 1, year, year + 1]
    const results = await Promise.allSettled(wanted.map((value) => fetchYear(country, value)))
    const entry = countries.get(country) ?? { years: new Map(), fetchedAt: 0 }
    let stored = 0
    for (let index = 0; index < wanted.length; index += 1) {
      const result = results[index]
      if (result.status !== 'fulfilled' || result.value.length === 0) continue
      entry.years.set(wanted[index], new Set(result.value))
      stored += 1
    }
    if (stored === 0) {
      log?.warn?.(`stay-awake: no public-holiday data for ${country}; using Mon–Fri`)
      return false
    }
    entry.fetchedAt = now()
    countries.set(country, entry)
    saveCache()
    return true
  }

  /**
   * Fetch the current country's years when missing or stale. Never throws and
   * is throttled, so callers may invoke it from status rendering.
   * @param {string} country
   * @returns {Promise<boolean>}
   */
  function ensure(country) {
    if (!autoRefresh || country === 'CN' || !isCountryCode(country)) return Promise.resolve(false)
    if (typeof fetchImpl !== 'function') return Promise.resolve(false)
    const nowMs = now()
    const entry = countries.get(country)
    const year = new Date(nowMs).getUTCFullYear()
    if (entry !== undefined && entry.years.has(year) && nowMs - entry.fetchedAt < refreshMs) return Promise.resolve(true)
    if (inFlight.has(country)) return inFlight.get(country)
    const lastAttempt = attemptedAt.get(country) ?? 0
    if (nowMs - lastAttempt < retryMs) return Promise.resolve(false)
    attemptedAt.set(country, nowMs)
    const promise = refresh(country)
      .catch((error) => {
        log?.warn?.(`stay-awake: public-holiday fetch failed for ${country}: ${error?.message ?? error}`)
        return false
      })
      .finally(() => inFlight.delete(country))
    inFlight.set(country, promise)
    return promise
  }

  /**
   * Whether a local date is a workday in `country`.
   * @returns {boolean|null} null when no holiday data is known for that year
   */
  function isWorkday(country, date) {
    if (country === 'CN' || !isCountryCode(country)) return null
    if (weekendDays(country).includes(weekdayOf(date))) return false
    const entry = countries.get(country)
    const holidays = entry?.years.get(Number(date.slice(0, 4)))
    if (holidays === undefined) return null
    return !holidays.has(date)
  }

  /** Whether holiday data covers the year of `date` for `country`. */
  function known(country, date) {
    if (country === 'CN' || !isCountryCode(country)) return false
    return countries.get(country)?.years.has(Number(date.slice(0, 4))) === true
  }

  return { ensure, refresh, isWorkday, known }
}
