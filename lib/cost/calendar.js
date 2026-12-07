/**
 * Chinese legal-workday calendar and peak/off-peak periods.
 *
 * The calendar is the authoritative "is this day a workday" fact. `legal`
 * includes the State Council's make-up weekends (调休上班); `official` is the
 * simpler Mon–Fri-minus-holidays rule; `weekday` ignores China's calendar
 * entirely (for non-Chinese providers). Dates are local dates in the configured
 * timezone; windows are left-closed, right-open.
 */

/** 2025–2027 State Council holiday/make-up arrangements (bundled fallback). */
export const BUNDLED_CALENDAR = Object.freeze({
  2025: Object.freeze({
    holidays: Object.freeze([
      '2025-01-01',
      '2025-01-28', '2025-01-29', '2025-01-30', '2025-01-31', '2025-02-01', '2025-02-02', '2025-02-03', '2025-02-04',
      '2025-04-04', '2025-04-05', '2025-04-06',
      '2025-05-01', '2025-05-02', '2025-05-03', '2025-05-04', '2025-05-05',
      '2025-05-31', '2025-06-01', '2025-06-02',
      '2025-10-01', '2025-10-02', '2025-10-03', '2025-10-04', '2025-10-05', '2025-10-06', '2025-10-07', '2025-10-08',
    ]),
    workdays: Object.freeze(['2025-01-26', '2025-02-08', '2025-04-27', '2025-09-28', '2025-10-11']),
  }),
  2026: Object.freeze({
    holidays: Object.freeze([
      '2026-01-01', '2026-01-02', '2026-01-03',
      '2026-02-15', '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19', '2026-02-20', '2026-02-21', '2026-02-22', '2026-02-23',
      '2026-04-04', '2026-04-05', '2026-04-06',
      '2026-05-01', '2026-05-02', '2026-05-03', '2026-05-04', '2026-05-05',
      '2026-06-19', '2026-06-20', '2026-06-21',
      '2026-09-25', '2026-09-26', '2026-09-27',
      '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05', '2026-10-06', '2026-10-07',
    ]),
    workdays: Object.freeze(['2026-01-04', '2026-02-14', '2026-02-28', '2026-05-09', '2026-09-20', '2026-10-10']),
  }),
  2027: Object.freeze({
    holidays: Object.freeze([
      '2027-01-01', '2027-01-02', '2027-01-03',
      '2027-02-05', '2027-02-06', '2027-02-07', '2027-02-08', '2027-02-09', '2027-02-10', '2027-02-11', '2027-02-12', '2027-02-13',
      '2027-04-03', '2027-04-04', '2027-04-05',
      '2027-05-01', '2027-05-02', '2027-05-03', '2027-05-04', '2027-05-05',
      '2027-06-09',
      '2027-09-15',
      '2027-10-01', '2027-10-02', '2027-10-03', '2027-10-04', '2027-10-05', '2027-10-06', '2027-10-07',
    ]),
    workdays: Object.freeze(['2027-01-31', '2027-02-14', '2027-05-08', '2027-09-26', '2027-10-09']),
  }),
})

export const DEFAULT_WINDOWS = Object.freeze([
  Object.freeze({ start: '09:00', end: '12:00' }),
  Object.freeze({ start: '14:00', end: '18:00' }),
])

const formatterCache = new Map()

function formatterFor(timezone) {
  let formatter = formatterCache.get(timezone)
  if (formatter !== undefined) return formatter
  formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short',
  })
  formatterCache.set(timezone, formatter)
  return formatter
}

/** Split one epoch-ms instant into local date/time parts in an IANA timezone. */
export function localParts(atMs, timezone) {
  const parts = {}
  try {
    for (const part of formatterFor(timezone).formatToParts(new Date(atMs))) {
      if (part.type !== 'literal') parts[part.type] = part.value
    }
  } catch {
    return localParts(atMs, 'UTC')
  }
  const date = `${parts.year}-${parts.month}-${parts.day}`
  const minute = Number(parts.hour) * 60 + Number(parts.minute)
  return {
    date,
    minute,
    // 0 = Sunday in the built-in weekday table below.
    weekday: { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[parts.weekday] ?? 0,
  }
}

/**
 * Parse a window edge into minutes of the day.
 *
 * Accepts `HH:MM` strings (config input) and already-normalized numeric
 * minutes (cache round-trip), so `normalizePeak` is idempotent: re-normalizing
 * a rule read back from pricing-cache.json must not widen 09:00-12:00 into a
 * full day. Invalid edges fall back to 0/24h.
 */
function edge(value, fallback) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(0, Math.min(24 * 60, Math.round(value)))
  }
  if (typeof value !== 'string') return fallback
  const match = /^(\d{1,2}):(\d{2})$/u.exec(value)
  if (match === null) return fallback
  const minutes = Number(match[1]) * 60 + Number(match[2])
  return Number.isFinite(minutes) ? Math.max(0, Math.min(24 * 60, minutes)) : fallback
}

/**
 * Normalize the peak definition of one model rule.
 * @param {object|undefined} peak
 * @param {string} defaultTimezone
 * @param {string} defaultRule
 */
export function normalizePeak(peak, defaultTimezone, defaultRule) {
  if (peak === null || typeof peak !== 'object') return undefined
  const rule = peak.rule === 'legal' || peak.rule === 'official' || peak.rule === 'weekday'
    ? peak.rule
    : defaultRule
  const windows = Array.isArray(peak.windows) && peak.windows.length > 0
    ? peak.windows.map((window) => ({
      start: edge(window?.start, 0),
      end: edge(window?.end, 24 * 60),
    })).filter((window) => window.end > window.start)
    : DEFAULT_WINDOWS.map((window) => ({ start: edge(window.start, 0), end: edge(window.end, 24 * 60) }))
  const offPeakFactor = typeof peak.offPeakFactor === 'number'
    && Number.isFinite(peak.offPeakFactor) && peak.offPeakFactor >= 0 && peak.offPeakFactor <= 1
    ? peak.offPeakFactor
    : 1
  return {
    windows,
    rule,
    timezone: typeof peak.timezone === 'string' && peak.timezone.trim() !== '' ? peak.timezone.trim() : defaultTimezone,
    offPeakFactor,
  }
}

/**
 * Build a calendar from bundled years plus user overrides.
 * @param {{ holidays?: string[], workdays?: string[] }} overrides
 */
export function createCalendar(overrides = {}) {
  const years = new Map()
  const add = (date, kind) => {
    const year = Number(date.slice(0, 4))
    let bucket = years.get(year)
    if (bucket === undefined) {
      bucket = { holidays: new Set(), workdays: new Set() }
      years.set(year, bucket)
    }
    bucket[kind].add(date)
  }
  for (const [year, value] of Object.entries(BUNDLED_CALENDAR)) {
    const bucket = { holidays: new Set(value.holidays), workdays: new Set(value.workdays) }
    years.set(Number(year), bucket)
  }
  for (const date of Array.isArray(overrides.holidays) ? overrides.holidays : []) add(date, 'holidays')
  for (const date of Array.isArray(overrides.workdays) ? overrides.workdays : []) add(date, 'workdays')

  /** Whether a date has official calendar data; `legal` falls back to `official` when missing. */
  function known(date) {
    return years.has(Number(date.slice(0, 4)))
  }

  /**
   * @param {string} date local YYYY-MM-DD
   * @param {'legal'|'official'|'weekday'} rule
   * @returns {boolean}
   */
  function isWorkday(date, rule = 'legal') {
    const year = years.get(Number(date.slice(0, 4)))
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay()
    const weekend = weekday === 0 || weekday === 6
    if (rule === 'weekday') return !weekend
    if (rule === 'official') {
      if (year?.holidays.has(date)) return false
      return !weekend
    }
    // legal: a known make-up workday wins over the weekend; a known holiday
    // always wins over both. Without data for that year, degrade to official.
    if (year?.holidays.has(date)) return false
    if (year?.workdays.has(date)) return true
    return !weekend
  }

  /** The covered years, ascending. */
  function coveredYears() {
    return [...years.keys()].sort((a, b) => a - b)
  }

  return { isWorkday, known, coveredYears }
}

/**
 * Classify one instant as peak or off-peak for a model's peak definition.
 * A missing peak definition means flat pricing.
 * @returns {{ period: 'peak'|'offpeak'|'flat', date: string, missing: boolean }}
 */
export function periodAt(atMs, peak, calendar, { timezone, workdayRule }) {
  if (peak === undefined) {
    return { period: 'flat', date: localParts(atMs, timezone).date, missing: false }
  }
  const zone = peak.timezone ?? timezone
  const parts = localParts(atMs, zone)
  if (!calendar.isWorkday(parts.date, peak.rule ?? workdayRule)) {
    return { period: 'offpeak', date: parts.date, missing: !calendar.known(parts.date) }
  }
  const inWindow = peak.windows.some((window) => parts.minute >= window.start && parts.minute < window.end)
  return {
    period: inWindow ? 'peak' : 'offpeak',
    date: parts.date,
    missing: !calendar.known(parts.date),
  }
}
