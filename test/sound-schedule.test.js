import assert from 'node:assert/strict'
import test from 'node:test'

import { createCalendar } from '../lib/cost/calendar.js'
import {
  DEFAULT_SOUND_SCHEDULE,
  WORKDAY_RULES,
  hostTimezone,
  isClock,
  isHolidayKnown,
  isValidTimezone,
  normalizeSoundSchedule,
  parseClock,
  readScheduleInput,
  resolveSchedulePhase,
  sanitizeSchedulePatch,
} from '../lib/sound-schedule.js'

const shanghai = (iso) => Date.parse(`${iso}+08:00`)
const utc = (iso) => Date.parse(`${iso}Z`)
const scheduleOf = (patch) => normalizeSoundSchedule({ enabled: true, ...patch })
const phaseAt = (schedule, atMs, options = { timezone: 'Asia/Shanghai' }) => resolveSchedulePhase(schedule, atMs, options).phase

test('clock parsing accepts only 24-hour HH:MM', () => {
  assert.equal(parseClock('00:00'), 0)
  assert.equal(parseClock('09:00'), 540)
  assert.equal(parseClock('23:59'), 1439)
  for (const value of ['9:00', '24:00', '12:60', '12:5', 'noon', '', null, 540]) {
    assert.equal(parseClock(value), null, `${String(value)} must be rejected`)
    assert.equal(isClock(value), false)
  }
  assert.equal(isClock('09:00'), true)
})

test('the shipped schedule is off with 09:00-18:00 and statutory holidays in China', () => {
  assert.equal(DEFAULT_SOUND_SCHEDULE.enabled, false)
  assert.equal(DEFAULT_SOUND_SCHEDULE.start, '09:00')
  assert.equal(DEFAULT_SOUND_SCHEDULE.end, '18:00')
  assert.equal(DEFAULT_SOUND_SCHEDULE.rule, 'legal')
  assert.equal(DEFAULT_SOUND_SCHEDULE.country, 'CN')
  assert.deepEqual([...DEFAULT_SOUND_SCHEDULE.days], [1, 2, 3, 4, 5])
  assert.deepEqual(normalizeSoundSchedule({}), { ...DEFAULT_SOUND_SCHEDULE, days: [1, 2, 3, 4, 5] })
  const fixed = normalizeSoundSchedule({ enabled: true, start: '9:00', end: '18:00', rule: 'spiral', days: [9, 1, 1] })
  assert.equal(fixed.enabled, true)
  assert.equal(fixed.start, '09:00')
  assert.equal(fixed.rule, 'legal')
  assert.equal(fixed.country, 'CN')
  assert.deepEqual(fixed.days, [1])
  assert.deepEqual(WORKDAY_RULES, ['legal', 'weekdays', 'custom', 'everyday'])
  assert.equal(isValidTimezone('Asia/Shanghai'), true)
  assert.equal(isValidTimezone('Mars/Base'), false)
})

test('the legacy China workday rule migrates to statutory holidays in China', () => {
  const legacy = normalizeSoundSchedule({ enabled: true, rule: 'china' })
  assert.equal(legacy.rule, 'legal')
  assert.equal(legacy.country, 'CN')
  assert.deepEqual(sanitizeSchedulePatch({ rule: 'china' }), { rule: 'legal' })
  assert.deepEqual(readScheduleInput({ enabled: true, start: '09:00', end: '18:00', rule: 'china', days: [1] }).value.rule, 'legal')
})

test('state patches keep only valid provided fields', () => {
  assert.equal(sanitizeSchedulePatch(null), null)
  assert.equal(sanitizeSchedulePatch({}), null)
  assert.deepEqual(sanitizeSchedulePatch({ enabled: true }), { enabled: true })
  assert.deepEqual(sanitizeSchedulePatch({ start: '25:00', end: '18:00' }), { end: '18:00' })
  assert.deepEqual(sanitizeSchedulePatch({ rule: 'custom', days: [5, 6, 6, 9] }), { rule: 'custom', days: [5, 6] })
  assert.deepEqual(sanitizeSchedulePatch({ country: 'US' }), { country: 'US' })
  assert.equal(sanitizeSchedulePatch({ country: 'Mars' }), null)
  assert.deepEqual(sanitizeSchedulePatch({ timezone: null }), { timezone: null })
  assert.equal(sanitizeSchedulePatch({ timezone: 'Mars/Base' }), null)
  assert.deepEqual(sanitizeSchedulePatch({ timezone: 'Asia/Shanghai' }), { timezone: 'Asia/Shanghai' })
})

test('the action input is validated strictly', () => {
  const value = { enabled: true, start: '09:00', end: '18:00', rule: 'legal', country: 'CN', days: [1, 2, 3], timezone: null }
  assert.deepEqual(readScheduleInput(value), { ok: true, value })
  assert.equal(readScheduleInput({ ...value, start: '09:00', end: '09:00' }).error, 'range')
  assert.equal(readScheduleInput({ ...value, start: '9:00' }).error, 'range')
  assert.equal(readScheduleInput({ ...value, enabled: 'yes' }).error, 'enabled')
  assert.equal(readScheduleInput({ ...value, rule: 'holiday' }).error, 'rule')
  assert.equal(readScheduleInput({ ...value, country: 'Mars' }).error, 'country')
  assert.equal(readScheduleInput({ ...value, rule: 'custom', days: [] }).error, 'days')
  assert.equal(readScheduleInput({ ...value, timezone: 'Mars/Base' }).error, 'timezone')
  assert.deepEqual(readScheduleInput({ ...value, rule: 'custom', days: [5] }).value.days, [5])
  assert.deepEqual(readScheduleInput({ enabled: true, start: '09:00', end: '18:00', rule: 'legal', country: 'US', days: [1] }).value.country, 'US')
  // A legacy client omits `country`; it defaults to China.
  assert.equal(readScheduleInput({ enabled: true, start: '09:00', end: '18:00', rule: 'china', days: [1] }).value.country, 'CN')
})

test('a same-day window is left-closed and right-open', () => {
  const schedule = scheduleOf({ rule: 'everyday' })
  assert.equal(phaseAt(schedule, shanghai('2026-01-05T08:59:00')), 'other')
  assert.equal(phaseAt(schedule, shanghai('2026-01-05T09:00:00')), 'work')
  assert.equal(phaseAt(schedule, shanghai('2026-01-05T17:59:59')), 'work')
  assert.equal(phaseAt(schedule, shanghai('2026-01-05T18:00:00')), 'other')
  // Disabled and degenerate windows never claim work time.
  assert.equal(phaseAt(normalizeSoundSchedule({}), shanghai('2026-01-05T10:00:00')), 'off')
  assert.equal(phaseAt(scheduleOf({ start: '10:00', end: '10:00' }), shanghai('2026-01-05T10:00:00')), 'other')
})

test('workday rules: every day, Mon-Fri, custom weekdays', () => {
  const saturday = shanghai('2026-01-10T10:00:00')
  const monday = shanghai('2026-01-05T10:00:00')
  assert.equal(phaseAt(scheduleOf({ rule: 'everyday' }), saturday), 'work')
  assert.equal(phaseAt(scheduleOf({ rule: 'weekdays' }), saturday), 'other')
  assert.equal(phaseAt(scheduleOf({ rule: 'weekdays' }), monday), 'work')
  // 2026-01-10 is Saturday (weekday 6): custom work weeks Sunday-Thursday.
  assert.equal(phaseAt(scheduleOf({ rule: 'custom', days: [0, 1, 2, 3, 4] }), saturday), 'other')
  assert.equal(phaseAt(scheduleOf({ rule: 'custom', days: [6] }), saturday), 'work')
  assert.equal(phaseAt(scheduleOf({ rule: 'custom', days: [6] }), monday), 'other')
})

test('China legal workdays include holidays and make-up weekends', () => {
  const calendar = createCalendar()
  const schedule = scheduleOf({ rule: 'legal' })
  // 2026-10-01 is a Thursday holiday; 2026-10-10 is a make-up Saturday.
  assert.equal(phaseAt(schedule, shanghai('2026-10-01T10:00:00'), { calendar, timezone: 'Asia/Shanghai' }), 'other')
  assert.equal(phaseAt(schedule, shanghai('2026-10-10T10:00:00'), { calendar, timezone: 'Asia/Shanghai' }), 'work')
  // Without calendar data (year 2030 is not bundled) it degrades to Mon-Fri.
  assert.equal(phaseAt(schedule, shanghai('2030-01-07T10:00:00'), { calendar, timezone: 'Asia/Shanghai' }), 'work')
  assert.equal(phaseAt(schedule, shanghai('2030-01-05T10:00:00'), { calendar, timezone: 'Asia/Shanghai' }), 'other')
  // A missing calendar still answers via the weekday fallback.
  assert.equal(phaseAt(schedule, shanghai('2026-10-10T10:00:00')), 'other')
})

test('another country follows its own public-holiday calendar', () => {
  const holidays = {
    isWorkday: (country, date) => {
      assert.equal(country, 'US')
      if (date === '2026-11-26') return false // Thanksgiving
      return true
    },
    known: () => true,
  }
  const schedule = scheduleOf({ rule: 'legal', country: 'US' })
  assert.equal(phaseAt(schedule, shanghai('2026-11-26T10:00:00'), { holidays, timezone: 'Asia/Shanghai' }), 'other')
  assert.equal(phaseAt(schedule, shanghai('2026-11-25T10:00:00'), { holidays, timezone: 'Asia/Shanghai' }), 'work')
  // No data yet: the holiday lookup answers null and the rule degrades to Mon–Fri.
  const unknown = { isWorkday: () => null, known: () => false }
  assert.equal(phaseAt(schedule, shanghai('2026-11-25T10:00:00'), { holidays: unknown, timezone: 'Asia/Shanghai' }), 'work')
  // China's calendar is never consulted for another country.
  const china = { isWorkday: () => false, known: () => false }
  assert.equal(phaseAt(schedule, shanghai('2026-11-25T10:00:00'), { calendar: china, holidays, timezone: 'Asia/Shanghai' }), 'work')
})

test('holiday data availability is reported for the selected country', () => {
  const known = { known: (country, date) => country === 'US' && date.startsWith('2026-') }
  assert.equal(isHolidayKnown(scheduleOf({ rule: 'weekdays' }), '2026-11-26', {}), true)
  assert.equal(isHolidayKnown(scheduleOf({ rule: 'legal', country: 'US' }), '2026-11-26', { holidays: known }), true)
  assert.equal(isHolidayKnown(scheduleOf({ rule: 'legal', country: 'US' }), '2030-11-26', { holidays: known }), false)
  const calendar = createCalendar()
  assert.equal(isHolidayKnown(scheduleOf({ rule: 'legal', country: 'CN' }), '2026-11-26', { calendar }), true)
  assert.equal(isHolidayKnown(scheduleOf({ rule: 'legal', country: 'CN' }), '2030-11-26', { calendar }), false)
})

test('a night shift belongs to the day it starts', () => {
  // Friday 2026-01-09 20:00 -> Saturday 02:00, only Fridays are workdays.
  const schedule = scheduleOf({ start: '20:00', end: '02:00', rule: 'custom', days: [5] })
  assert.equal(phaseAt(schedule, shanghai('2026-01-09T19:59:00')), 'other')
  assert.equal(phaseAt(schedule, shanghai('2026-01-09T20:00:00')), 'work')
  assert.equal(phaseAt(schedule, shanghai('2026-01-10T01:59:00')), 'work')
  assert.equal(phaseAt(schedule, shanghai('2026-01-10T02:00:00')), 'other')
  assert.equal(phaseAt(schedule, shanghai('2026-01-10T23:00:00')), 'other')
  // The Sunday-morning tail after a non-work Saturday is not work time.
  assert.equal(phaseAt(schedule, shanghai('2026-01-11T01:00:00')), 'other')
})

test('the window follows the wall clock across DST', () => {
  // America/New_York: DST starts 2026-03-08 and ends 2026-11-01.
  const schedule = scheduleOf({ rule: 'everyday', timezone: 'America/New_York' })
  assert.equal(phaseAt(schedule, utc('2026-03-08T12:59:00'), { timezone: 'UTC' }), 'other') // 08:59 EDT
  assert.equal(phaseAt(schedule, utc('2026-03-08T13:00:00'), { timezone: 'UTC' }), 'work') // 09:00 EDT
  assert.equal(phaseAt(schedule, utc('2026-11-01T13:59:00'), { timezone: 'UTC' }), 'other') // 08:59 EST
  assert.equal(phaseAt(schedule, utc('2026-11-01T14:00:00'), { timezone: 'UTC' }), 'work') // 09:00 EST
  // A timezone override wins over the host fallback.
  const tokyo = scheduleOf({ rule: 'everyday', timezone: 'Asia/Tokyo' })
  assert.equal(phaseAt(tokyo, utc('2026-01-04T23:30:00'), { timezone: 'UTC' }), 'other') // 08:30 JST
  assert.equal(phaseAt(tokyo, utc('2026-01-05T00:00:00'), { timezone: 'UTC' }), 'work') // 09:00 JST
  const resolved = resolveSchedulePhase(tokyo, utc('2026-01-05T00:00:00'), { timezone: 'UTC' })
  assert.equal(resolved.timezone, 'Asia/Tokyo')
  assert.equal(resolved.enabled, true)
})

test('the host timezone is a usable IANA zone', () => {
  const zone = hostTimezone()
  assert.equal(typeof zone, 'string')
  assert.equal(isValidTimezone(zone), true)
})
