/**
 * Work-hours cue schedule.
 *
 * The schedule decides which cue a notification plays: the platform's built-in
 * system sound while the configured work window is open, the user's custom file
 * outside it. Everything here is pure: callers inject the clock and the
 * optional Chinese statutory-workday calendar, so the decision can be tested
 * without spawning a player.
 *
 * Wall-clock arithmetic reuses the cost module's IANA `localParts` splitter, so
 * a work window keeps its wall-clock meaning across DST changes and travels. A
 * window whose end is not after its start is a night shift: the tail after
 * midnight belongs to the previous day's workday.
 */

import { localParts } from './cost/calendar.js'

export const WORKDAY_RULES = Object.freeze(['china', 'weekdays', 'custom', 'everyday'])

export const DEFAULT_SOUND_SCHEDULE = Object.freeze({
  enabled: false,
  start: '09:00',
  end: '18:00',
  rule: 'china',
  days: Object.freeze([1, 2, 3, 4, 5]),
  timezone: null,
})

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/u

/** Minutes after local midnight, or null when the value is not `HH:MM`. */
export function parseClock(value) {
  if (typeof value !== 'string') return null
  const match = CLOCK.exec(value)
  return match === null ? null : Number(match[1]) * 60 + Number(match[2])
}

export function isClock(value) {
  return parseClock(value) !== null
}

function clockOr(value, fallback) {
  return isClock(value) ? value : fallback
}

function normalizeDays(value, fallback) {
  if (!Array.isArray(value)) return fallback
  const days = [...new Set(value.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))]
    .sort((left, right) => left - right)
  return days.length === 0 ? fallback : days
}

/** `true` for an IANA zone the runtime can format with (null is not tested). */
export function isValidTimezone(value) {
  if (typeof value !== 'string' || value === '' || value.length > 64) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return true
  } catch {
    return false
  }
}

/** The host machine's IANA zone, with UTC as the always-valid fallback. */
export function hostTimezone() {
  try {
    const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone
    return isValidTimezone(zone) ? zone : 'UTC'
  } catch {
    return 'UTC'
  }
}

/** Fill every field, replacing invalid values with the shipped defaults. */
export function normalizeSoundSchedule(raw) {
  const input = raw !== null && typeof raw === 'object' ? raw : {}
  return {
    enabled: input.enabled === true,
    start: clockOr(input.start, DEFAULT_SOUND_SCHEDULE.start),
    end: clockOr(input.end, DEFAULT_SOUND_SCHEDULE.end),
    rule: WORKDAY_RULES.includes(input.rule) ? input.rule : DEFAULT_SOUND_SCHEDULE.rule,
    days: normalizeDays(input.days, [...DEFAULT_SOUND_SCHEDULE.days]),
    timezone: isValidTimezone(input.timezone) ? input.timezone : null,
  }
}

/**
 * Keep only the fields a state patch actually provides, validated individually
 * so a partial patch never overwrites the patch-layer defaults with blanks.
 */
export function sanitizeSchedulePatch(raw) {
  if (raw === null || typeof raw !== 'object') return null
  const patch = {}
  if (typeof raw.enabled === 'boolean') patch.enabled = raw.enabled
  if (isClock(raw.start)) patch.start = raw.start
  if (isClock(raw.end)) patch.end = raw.end
  if (WORKDAY_RULES.includes(raw.rule)) patch.rule = raw.rule
  if (Array.isArray(raw.days)) {
    const days = normalizeDays(raw.days, null)
    if (days !== null) patch.days = days
  }
  if (raw.timezone === null) patch.timezone = null
  else if (isValidTimezone(raw.timezone)) patch.timezone = raw.timezone
  return Object.keys(patch).length === 0 ? null : patch
}

/**
 * Strict validation for a popover action. Unlike the lenient normalizers, an
 * invalid value is reported so the panel can keep the previous preference.
 * @returns {{ ok: true, value: object } | { ok: false, error: string }}
 */
export function readScheduleInput(body) {
  const input = body !== null && typeof body === 'object' ? body : {}
  if (typeof input.enabled !== 'boolean') return { ok: false, error: 'enabled' }
  if (!isClock(input.start) || !isClock(input.end)) return { ok: false, error: 'range' }
  if (input.start === input.end) return { ok: false, error: 'range' }
  if (!WORKDAY_RULES.includes(input.rule)) return { ok: false, error: 'rule' }
  if (input.rule === 'custom' && normalizeDays(input.days, null) === null) return { ok: false, error: 'days' }
  let timezone = null
  if (input.timezone !== null && input.timezone !== undefined) {
    if (!isValidTimezone(input.timezone)) return { ok: false, error: 'timezone' }
    timezone = input.timezone
  }
  return {
    ok: true,
    value: {
      enabled: input.enabled,
      start: input.start,
      end: input.end,
      rule: input.rule,
      days: normalizeDays(input.days, [...DEFAULT_SOUND_SCHEDULE.days]),
      timezone,
    },
  }
}

function weekdayOf(date) {
  return new Date(`${date}T00:00:00Z`).getUTCDay()
}

/** Previous calendar date; UTC stepping is DST-safe and keeps YYYY-MM-DD. */
function previousDate(date) {
  const [year, month, day] = date.split('-').map(Number)
  const previous = new Date(Date.UTC(year, month - 1, day) - 86_400_000)
  const pad = (value) => String(value).padStart(2, '0')
  return `${previous.getUTCFullYear()}-${pad(previous.getUTCMonth() + 1)}-${pad(previous.getUTCDate())}`
}

/**
 * Whether one local date is a workday under the schedule's rule.
 * `china` follows the same legal-workday calendar the cost feature already
 * ships and refreshes (调休 included); without calendar data it degrades to
 * Monday–Friday.
 */
export function isScheduleWorkday(schedule, date, calendar = null) {
  const weekday = weekdayOf(date)
  if (schedule.rule === 'everyday') return true
  if (schedule.rule === 'weekdays') return weekday !== 0 && weekday !== 6
  if (schedule.rule === 'custom') return Array.isArray(schedule.days) && schedule.days.includes(weekday)
  if (calendar !== null && calendar !== undefined && typeof calendar.isWorkday === 'function') {
    try {
      return calendar.isWorkday(date, 'legal') === true
    } catch {
      // A broken calendar must not silence the cue; use the weekday fallback.
    }
  }
  return weekday !== 0 && weekday !== 6
}

/**
 * Resolve the phase for one instant.
 * @param {object|null} schedule normalized schedule
 * @param {number} atMs epoch milliseconds
 * @param {{ calendar?: object|null, timezone?: string|null }} [options]
 *   `timezone` is the host fallback when the schedule carries no override.
 * @returns {{ enabled: boolean, phase: 'work'|'other'|'off', timezone: string, date: string, minute: number }}
 */
export function resolveSchedulePhase(schedule, atMs, { calendar = null, timezone = null } = {}) {
  const zone = (schedule !== null && typeof schedule === 'object' && schedule.timezone) || timezone || hostTimezone()
  const parts = localParts(atMs, zone)
  const enabled = schedule !== null && typeof schedule === 'object' && schedule.enabled === true
  let work = false
  if (enabled) {
    const start = parseClock(schedule.start) ?? parseClock(DEFAULT_SOUND_SCHEDULE.start)
    const end = parseClock(schedule.end) ?? parseClock(DEFAULT_SOUND_SCHEDULE.end)
    if (start !== end) {
      if (start < end) {
        work = parts.minute >= start && parts.minute < end && isScheduleWorkday(schedule, parts.date, calendar)
      } else {
        work = (parts.minute >= start && isScheduleWorkday(schedule, parts.date, calendar))
          || (parts.minute < end && isScheduleWorkday(schedule, previousDate(parts.date), calendar))
      }
    }
  }
  return {
    enabled,
    phase: enabled ? (work ? 'work' : 'other') : 'off',
    timezone: zone,
    date: parts.date,
    minute: parts.minute,
  }
}
