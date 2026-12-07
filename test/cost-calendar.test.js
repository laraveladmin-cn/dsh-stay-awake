import assert from 'node:assert/strict'
import test from 'node:test'

import { createCalendar, localParts, normalizePeak, periodAt } from '../lib/cost/calendar.js'

const calendar = createCalendar()
const peak = normalizePeak({
  windows: [{ start: '09:00', end: '12:00' }, { start: '14:00', end: '18:00' }],
  rule: 'legal',
  timezone: 'Asia/Shanghai',
  offPeakFactor: 0.5,
}, 'Asia/Shanghai', 'legal')

function at(dateTime) {
  return Date.parse(dateTime)
}

test('legal workdays include make-up weekends; official does not', () => {
  assert.equal(calendar.isWorkday('2026-01-04', 'legal'), true)
  assert.equal(calendar.isWorkday('2026-01-04', 'official'), false)
  assert.equal(calendar.isWorkday('2026-01-04', 'weekday'), false)
  assert.equal(calendar.isWorkday('2026-01-01', 'legal'), false)
  assert.equal(calendar.isWorkday('2026-01-05', 'legal'), true)
})

test('peak windows are left-closed right-open', () => {
  const common = { timezone: 'Asia/Shanghai', workdayRule: 'legal' }
  assert.equal(periodAt(at('2026-01-05T08:59:00+08:00'), peak, calendar, common).period, 'offpeak')
  assert.equal(periodAt(at('2026-01-05T09:00:00+08:00'), peak, calendar, common).period, 'peak')
  assert.equal(periodAt(at('2026-01-05T11:59:59+08:00'), peak, calendar, common).period, 'peak')
  assert.equal(periodAt(at('2026-01-05T12:00:00+08:00'), peak, calendar, common).period, 'offpeak')
  assert.equal(periodAt(at('2026-01-05T14:00:00+08:00'), peak, calendar, common).period, 'peak')
  assert.equal(periodAt(at('2026-01-05T18:00:00+08:00'), peak, calendar, common).period, 'offpeak')
})

test('holidays and weekends are off-peak', () => {
  const common = { timezone: 'Asia/Shanghai', workdayRule: 'legal' }
  assert.equal(periodAt(at('2026-01-01T10:00:00+08:00'), peak, calendar, common).period, 'offpeak')
  assert.equal(periodAt(at('2026-01-03T10:00:00+08:00'), peak, calendar, common).period, 'offpeak')
})

test('a missing peak definition is flat, and unknown years degrade but are marked', () => {
  const common = { timezone: 'Asia/Shanghai', workdayRule: 'legal' }
  assert.equal(periodAt(at('2026-01-05T10:00:00+08:00'), undefined, calendar, common).period, 'flat')
  const future = periodAt(at('2035-01-08T10:00:00+08:00'), peak, calendar, common)
  assert.equal(future.period, 'peak')
  assert.equal(future.missing, true)
})

test('normalizePeak is idempotent and accepts cached numeric windows', () => {
  const once = normalizePeak({
    windows: [{ start: '09:00', end: '12:00' }, { start: '14:00', end: '18:00' }],
    rule: 'legal',
    timezone: 'Asia/Shanghai',
    offPeakFactor: 0.5,
  }, 'Asia/Shanghai', 'legal')
  assert.deepEqual(once.windows, [{ start: 540, end: 720 }, { start: 840, end: 1080 }])
  // A pricing cache round-trip stores minutes, then re-normalizes them on load;
  // that must not widen the windows into a full day (which would bill everything as peak).
  const twice = normalizePeak(once, 'Asia/Shanghai', 'legal')
  assert.deepEqual(twice, once)
  const loose = normalizePeak({ windows: [{ start: '9:00', end: '12:00' }], rule: 'legal', timezone: 'Asia/Shanghai' }, 'Asia/Shanghai', 'legal')
  assert.deepEqual(loose.windows, [{ start: 540, end: 720 }])
})

test('localParts uses the requested IANA timezone', () => {
  assert.deepEqual(localParts(at('2026-01-05T00:30:00Z'), 'Asia/Shanghai').date, '2026-01-05')
  assert.equal(localParts(at('2026-01-05T00:30:00Z'), 'Asia/Shanghai').minute, 30 + 8 * 60)
})
