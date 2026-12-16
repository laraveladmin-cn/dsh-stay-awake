import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { COUNTRY_CODES, DEFAULT_COUNTRY, isCountryCode } from '../lib/countries.js'
import { createCountryHolidays, parsePublicHolidays, weekendDays } from '../lib/country-holidays.js'

function payload(entries) {
  return entries.map((entry) => ({
    date: entry.date,
    name: entry.name ?? 'Holiday',
    global: entry.global ?? true,
    types: entry.types ?? ['Public'],
    counties: entry.counties ?? null,
  }))
}

test('the holiday country list is the data source list and includes China', () => {
  assert.ok(COUNTRY_CODES.length >= 150)
  assert.ok(COUNTRY_CODES.includes('CN'))
  assert.equal(DEFAULT_COUNTRY, 'CN')
  assert.equal(isCountryCode('US'), true)
  assert.equal(isCountryCode('us'), false)
  assert.equal(isCountryCode('USA'), false)
})

test('only nationwide public holidays count as days off', () => {
  const parsed = parsePublicHolidays(payload([
    { date: '2026-01-01', global: true, types: ['Public', 'Bank'] },
    { date: '2026-04-03', global: false, types: ['Public'], counties: ['US-CA', 'US-NY'] }, // state-level
    { date: '2026-05-01', global: false, types: ['Public'], counties: ['US-TX'] }, // another state-level day
    { date: '2026-02-12', global: false, types: ['Observance'], counties: ['US-NY'] }, // not Public
    { date: '2026-07-04', global: true, types: ['Public'] },
    { date: '2026-07-04', global: true, types: ['Public'] }, // duplicate date
    { date: 'garbage', global: true, types: ['Public'] },
  ]))
  assert.deepEqual(parsed, ['2026-01-01', '2026-07-04'])
})

test('a holiday listed per subdivision is nationwide when it covers every subdivision', () => {
  // Nager's UK data lists New Year's Day per UK nation instead of global: true.
  const parsed = parsePublicHolidays(payload([
    { date: '2026-01-01', global: false, types: ['Public'], counties: ['GB-ENG', 'GB-SCT', 'GB-WLS', 'GB-NIR'] },
    { date: '2026-01-02', global: false, types: ['Public'], counties: ['GB-SCT'] },
    { date: '2026-04-03', global: true, types: ['Public'] },
  ]))
  assert.deepEqual(parsed, ['2026-01-01', '2026-04-03'])
})

test('weekends follow the country week data with a Saturday–Sunday fallback', () => {
  assert.deepEqual([...weekendDays('CN')].sort(), [0, 6])
  assert.deepEqual([...weekendDays('US')].sort(), [0, 6])
  assert.deepEqual([...weekendDays('SA')].sort(), [5, 6], 'Saudi Arabia rests Friday–Saturday')
  assert.deepEqual([...weekendDays('IN')], [0], 'India\'s CLDR weekend is Sunday')
})

test('the holiday service fetches, caches and answers workdays per country', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-country-holidays-'))
  try {
    const calls = []
    const fetchImpl = async (url) => {
      calls.push(String(url))
      if (String(url).includes('/2026/US')) {
        return new Response(JSON.stringify(payload([
          { date: '2026-11-26', global: true, types: ['Public'] },
          { date: '2026-12-25', global: true, types: ['Public'] },
          { date: '2026-07-03', global: true, types: ['Public'] },
        ])), { status: 200 })
      }
      if (String(url).includes('/2025/US')) {
        return new Response(JSON.stringify(payload([{ date: '2025-12-25', global: true, types: ['Public'] }])), { status: 200 })
      }
      return new Response('', { status: 204 })
    }
    let now = Date.parse('2026-11-25T10:00:00+08:00')
    const service = createCountryHolidays({ dataDir: dir, now: () => now, fetchImpl, autoRefresh: true })
    assert.equal(service.known('US', '2026-11-26'), false)
    assert.equal(service.isWorkday('US', '2026-11-26'), null)
    assert.equal(await service.ensure('US'), true)
    assert.ok(calls.some((url) => url.endsWith('/PublicHolidays/2026/US')))
    assert.ok(calls.some((url) => url.endsWith('/PublicHolidays/2025/US')))
    assert.equal(service.known('US', '2026-11-26'), true)
    assert.equal(service.isWorkday('US', '2026-11-26'), false, 'Thanksgiving is a holiday')
    assert.equal(service.isWorkday('US', '2026-11-25'), true)
    assert.equal(service.isWorkday('US', '2026-11-28'), false, 'Saturday is a weekend')
    assert.equal(service.isWorkday('US', '2025-12-25'), false, 'the previous year was fetched too')
    assert.equal(service.isWorkday('US', '2030-01-01'), null, 'a year beyond the cache is unknown')
    assert.equal(service.known('US', '2030-01-01'), false)

    // A second service reads the cache without hitting the network.
    const offline = createCountryHolidays({ dataDir: dir, now: () => now, fetchImpl: () => { throw new Error('offline') }, autoRefresh: false })
    assert.equal(offline.isWorkday('US', '2026-11-26'), false)
    assert.equal(offline.isWorkday('US', '2026-11-25'), true)

    // Once fresh, ensure() does not refetch.
    const before = calls.length
    await service.ensure('US')
    assert.equal(calls.length, before)

    // The cache file is plain JSON that survives a round trip.
    const cache = JSON.parse(readFileSync(join(dir, 'country-holidays.json'), 'utf8'))
    assert.ok(Array.isArray(cache.countries.US.years['2026']))
    assert.ok(cache.countries.US.years['2026'].includes('2026-11-26'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a failed fetch keeps the schedule on the weekday fallback', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-country-holidays-'))
  try {
    // A broken cache file must not crash the service.
    writeFileSync(join(dir, 'country-holidays.json'), 'not json')
    const warnings = []
    const service = createCountryHolidays({
      dataDir: dir,
      now: () => Date.parse('2026-11-25T10:00:00+08:00'),
      fetchImpl: async () => { throw new Error('network down') },
      log: { warn: (message) => warnings.push(message) },
      autoRefresh: true,
    })
    assert.equal(await service.ensure('US'), false)
    assert.equal(service.isWorkday('US', '2026-11-25'), null)
    assert.ok(warnings.some((message) => /US/.test(message)), 'the failure names the country')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('China is resolved by the statutory calendar, not the country service', async () => {
  const service = createCountryHolidays({ autoRefresh: false })
  assert.equal(service.isWorkday('CN', '2026-11-26'), null)
  assert.equal(service.known('CN', '2026-11-26'), false)
  assert.equal(await service.ensure('CN'), false)
})
