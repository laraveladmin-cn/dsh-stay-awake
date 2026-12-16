import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createCalendar } from '../lib/cost/calendar.js'
import { createStatusHandler } from '../lib/server.js'
import { createSoundsAdmin } from '../lib/runtime/sounds-admin.js'
import { buildSoundCommand, createSoundAdmin } from '../lib/sound.js'

const log = { warn() {} }
const LINUX_SUCCESS = '/usr/share/sounds/freedesktop/stereo/complete.oga'
const CUSTOM = '/tmp/custom-success.wav'

function recorder() {
  const calls = []
  const spawn = (command, args) => {
    calls.push([command, args])
    return { on() {}, unref() {}, kill() {} }
  }
  return { calls, spawn }
}

function player({ config, spawn, now, timezone = () => 'Asia/Shanghai', calendar = null }) {
  return createSoundAdmin({
    platform: 'linux',
    config,
    log,
    spawn,
    now,
    throttleMs: 0,
    timezone,
    calendar,
  })
}

function scheduled(patch = {}) {
  return {
    enabled: true,
    start: '09:00',
    end: '18:00',
    rule: 'everyday',
    days: [1, 2, 3, 4, 5],
    timezone: null,
    ...patch,
  }
}

test('a work-hours cue ignores the uploaded file and plays the platform default', () => {
  const builtin = buildSoundCommand({ platform: 'darwin', kind: 'success', config: { successSound: '/tmp/a.aiff' }, builtin: true })
  assert.deepEqual(builtin.args, ['/System/Library/Sounds/Glass.aiff'])
  const custom = buildSoundCommand({ platform: 'darwin', kind: 'success', config: { successSound: '/tmp/a.aiff' } })
  assert.deepEqual(custom.args, ['/tmp/a.aiff'])
})

test('the player picks the built-in cue during work hours and the custom file outside', () => {
  let at = Date.parse('2026-01-05T02:00:00Z') // 10:00 Asia/Shanghai, Monday
  const { calls, spawn } = recorder()
  const admin = player({
    config: { soundVolume: 1, successSound: CUSTOM, soundSchedule: scheduled() },
    spawn,
    now: () => at,
  })
  assert.equal(admin.play('success'), true)
  assert.equal(calls[0][1][0], LINUX_SUCCESS)
  at = Date.parse('2026-01-05T12:00:00Z') // 20:00
  assert.equal(admin.play('success'), true)
  assert.equal(calls[1][1][0], CUSTOM)
})

test('the status exposes both cue names and the live phase', () => {
  let at = Date.parse('2026-01-05T02:00:00Z')
  const { spawn } = recorder()
  const admin = player({
    config: { soundVolume: 1, successSound: CUSTOM, soundSchedule: scheduled() },
    spawn,
    now: () => at,
  })
  const duringWork = admin.status()
  assert.equal(duringWork.schedule.enabled, true)
  assert.equal(duringWork.schedule.phase, 'work')
  assert.equal(duringWork.schedule.start, '09:00')
  assert.equal(duringWork.schedule.rule, 'everyday')
  assert.equal(duringWork.schedule.timezone, null)
  assert.equal(duringWork.schedule.effectiveTimezone, 'Asia/Shanghai')
  assert.equal(duringWork.schedule.hostTimezone, 'Asia/Shanghai')
  assert.equal(duringWork.sources.success.custom, true)
  assert.equal(duringWork.sources.success.name, 'custom-success')
  assert.equal(duringWork.sources.success.builtin, 'complete')
  assert.equal(duringWork.sources.success.effective, 'builtin')
  at = Date.parse('2026-01-05T12:00:00Z')
  assert.equal(admin.status().sources.success.effective, 'custom')
  assert.equal(admin.status().schedule.phase, 'other')
})

test('preview accepts an explicit period, including a night shift and the China calendar', () => {
  let at = Date.parse('2026-01-05T02:00:00Z')
  const { spawn } = recorder()
  const admin = player({
    config: { soundVolume: 1, successSound: CUSTOM, soundSchedule: scheduled() },
    spawn,
    now: () => at,
  })
  assert.equal(admin.cue('success').path, LINUX_SUCCESS)
  assert.equal(admin.cue('success', { builtin: false }).path, CUSTOM)
  at = Date.parse('2026-01-05T12:00:00Z')
  assert.equal(admin.cue('success').path, CUSTOM)
  assert.equal(admin.cue('success', { builtin: true }).path, LINUX_SUCCESS)

  // Night shift: Friday 20:00 - Saturday 02:00, only Fridays are workdays.
  const nights = player({
    config: { soundVolume: 1, successSound: CUSTOM, soundSchedule: scheduled({ start: '20:00', end: '02:00', rule: 'custom', days: [5] }) },
    spawn,
    now: () => Date.parse('2026-01-09T19:00:00+08:00'),
  })
  assert.equal(nights.cue('success').path, CUSTOM)
  const tail = player({
    config: { soundVolume: 1, successSound: CUSTOM, soundSchedule: scheduled({ start: '20:00', end: '02:00', rule: 'custom', days: [5] }) },
    spawn,
    now: () => Date.parse('2026-01-10T01:00:00+08:00'),
  })
  assert.equal(tail.cue('success').path, LINUX_SUCCESS)

  // China's calendar: National Day is a holiday, the make-up Saturday is work.
  const holidays = player({
    config: { soundVolume: 1, successSound: CUSTOM, soundSchedule: scheduled({ rule: 'legal' }) },
    spawn,
    now: () => Date.parse('2026-10-01T10:00:00+08:00'),
    calendar: () => createCalendar(),
  })
  assert.equal(holidays.cue('success').path, CUSTOM)
  const makeUp = player({
    config: { soundVolume: 1, successSound: CUSTOM, soundSchedule: scheduled({ rule: 'legal' }) },
    spawn,
    now: () => Date.parse('2026-10-10T10:00:00+08:00'),
    calendar: () => createCalendar(),
  })
  assert.equal(makeUp.cue('success').path, LINUX_SUCCESS)
})

test('a timezone override wins over the host zone, and a disabled schedule disappears', () => {
  const config = {
    soundVolume: 1,
    successSound: CUSTOM,
    soundSchedule: scheduled({ timezone: 'UTC' }),
  }
  const { spawn } = recorder()
  const admin = player({ config, spawn, now: () => Date.parse('2026-01-05T10:00:00Z') })
  assert.equal(admin.cue('success').path, LINUX_SUCCESS)
  const status = admin.status()
  assert.equal(status.schedule.timezone, 'UTC')
  assert.equal(status.schedule.effectiveTimezone, 'UTC')
  assert.equal(status.schedule.hostTimezone, 'Asia/Shanghai')

  config.soundSchedule = { ...config.soundSchedule, enabled: false }
  assert.equal(admin.cue('success').path, CUSTOM)
  assert.equal(admin.status().schedule.phase, 'off')
  delete config.soundSchedule
  assert.equal(admin.status().schedule, null)
  assert.equal(admin.cue('success').path, CUSTOM)
})

function fakeSounds({ cuePath = null } = {}) {
  const calls = []
  const schedule = {
    enabled: true,
    start: '09:00',
    end: '18:00',
    rule: 'china',
    days: [1, 2, 3, 4, 5],
    timezone: null,
    effectiveTimezone: 'Asia/Shanghai',
    hostTimezone: 'Asia/Shanghai',
    phase: 'work',
  }
  const admin = {
    calls,
    result: { ok: true },
    status: () => ({ playing: null, maxPlayMs: 0, customAllowed: true, sources: {}, schedule }),
    setSchedule(body) {
      calls.push(['setSchedule', body])
      return this.result
    },
    cue(kind, options) {
      calls.push(['cue', kind, options])
      return cuePath === null ? null : { path: cuePath, mime: 'audio/wav' }
    },
  }
  return admin
}

function makeHandler({ soundsAdmin, sound } = {}) {
  const changes = []
  const played = []
  const playerStub = sound ?? { play: (kind, options) => { played.push([kind, options]); return true } }
  const handler = createStatusHandler({
    controller: { status: () => ({}) },
    activity: { counts: () => ({ agents: 0, maintenance: 0, jobs: 0 }) },
    sound: playerStub,
    config: {},
    platform: 'darwin',
    version: '0.2.0',
    backend: 'caffeinate',
    verify: 'pmset -g assertions',
    onChange: () => changes.push('changed'),
    soundsAdmin,
  })
  return { handler, changes, played }
}

function post(handler, body) {
  return handler(new Request('http://127.0.0.1/api/stay-awake', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }))
}

test('the host action persists a valid schedule and rejects an invalid one', async () => {
  const admin = fakeSounds()
  const { handler, changes } = makeHandler({ soundsAdmin: admin })
  const body = { enabled: true, start: '20:00', end: '02:00', rule: 'custom', days: [5], timezone: 'Asia/Tokyo' }
  const ok = await post(handler, { action: 'set-sound-schedule', ...body })
  assert.equal(ok.status, 200)
  const saved = await ok.json()
  assert.equal(saved.soundScheduleSaved, true)
  assert.equal(saved.sounds.schedule.phase, 'work')
  assert.deepEqual(admin.calls.at(-1), ['setSchedule', { action: 'set-sound-schedule', ...body }])
  assert.deepEqual(changes, ['changed'])

  admin.result = { ok: false, code: 'range' }
  const bad = await post(handler, { action: 'set-sound-schedule', ...body })
  assert.equal(bad.status, 400)
  assert.equal((await bad.json()).error, 'range')
  assert.deepEqual(changes, ['changed'])
})

test('the cue route and the test action accept an explicit period', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-stay-awake-cue-'))
  const cuePath = join(dir, 'cue.wav')
  writeFileSync(cuePath, Buffer.from('RIFF'))
  try {
    const admin = fakeSounds({ cuePath })
    const { handler, played } = makeHandler({ soundsAdmin: admin })
    const builtin = await handler(new Request('http://127.0.0.1/api/stay-awake?view=cue&kind=success&source=builtin'))
    assert.equal(builtin.status, 200)
    assert.equal(Buffer.from(await builtin.arrayBuffer()).toString(), 'RIFF')
    assert.deepEqual(admin.calls.at(-1), ['cue', 'success', { builtin: true }])
    await handler(new Request('http://127.0.0.1/api/stay-awake?view=cue&kind=success&source=custom'))
    assert.deepEqual(admin.calls.at(-1), ['cue', 'success', { builtin: false }])
    await handler(new Request('http://127.0.0.1/api/stay-awake?view=cue&kind=success'))
    assert.deepEqual(admin.calls.at(-1), ['cue', 'success', { builtin: undefined }])

    await post(handler, { action: 'test-sound', kind: 'success', source: 'builtin' })
    assert.deepEqual(played.at(-1), ['success', { force: true, builtin: true }])
    await post(handler, { action: 'test-sound', kind: 'success' })
    assert.deepEqual(played.at(-1), ['success', { force: true }])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('an old host without the schedule action reports unsupported', async () => {
  const { handler } = makeHandler({ soundsAdmin: undefined })
  const response = await post(handler, { action: 'set-sound-schedule', enabled: false, start: '09:00', end: '18:00', rule: 'china' })
  assert.equal(response.status, 400)
  assert.equal((await response.json()).error, 'unsupported')
})

test('the admin validates and persists a schedule, keeping the previous one on error', () => {
  const config = {
    soundSchedule: { enabled: false, start: '09:00', end: '18:00', rule: 'legal', country: 'CN', days: [1, 2, 3, 4, 5], timezone: null },
  }
  let persisted = 0
  const admin = createSoundsAdmin({
    sound: { status: () => null },
    soundsDir: null,
    config,
    persist: () => { persisted += 1 },
    platform: 'linux',
  })
  const saved = admin.setSchedule({
    action: 'set-sound-schedule',
    enabled: true,
    start: '20:00',
    end: '02:00',
    rule: 'custom',
    days: [5],
    timezone: 'Asia/Tokyo',
  })
  assert.deepEqual(saved, { ok: true })
  assert.deepEqual(config.soundSchedule, {
    enabled: true,
    start: '20:00',
    end: '02:00',
    rule: 'custom',
    country: 'CN',
    days: [5],
    timezone: 'Asia/Tokyo',
  })
  assert.equal(persisted, 1)
  const rejected = admin.setSchedule({ enabled: true, start: '09:00', end: '09:00', rule: 'legal', days: [] })
  assert.equal(rejected.ok, false)
  assert.equal(rejected.code, 'range')
  assert.equal(persisted, 1)
  assert.equal(config.soundSchedule.start, '20:00')
})

test('a foreign country uses its own holiday calendar and reports data availability', () => {
  let at = Date.parse('2026-11-26T10:00:00+08:00') // Thursday, US Thanksgiving
  const { calls, spawn } = recorder()
  const ensured = []
  const holidays = {
    isWorkday: (country, date) => (country === 'US' && date === '2026-11-26' ? false : true),
    known: () => true,
    ensure: (country) => { ensured.push(country); return Promise.resolve(true) },
  }
  const admin = createSoundAdmin({
    platform: 'linux',
    config: { soundVolume: 1, successSound: CUSTOM, soundSchedule: scheduled({ rule: 'legal', country: 'US' }) },
    spawn,
    now: () => at,
    throttleMs: 0,
    timezone: () => 'Asia/Shanghai',
    holidays,
  })
  const status = admin.status()
  assert.equal(status.schedule.rule, 'legal')
  assert.equal(status.schedule.country, 'US')
  assert.equal(status.schedule.holidayKnown, true)
  assert.equal(status.schedule.phase, 'other')
  assert.ok(ensured.includes('US'), 'the selected country is refreshed in the background')
  assert.equal(admin.play('success'), true)

  at = Date.parse('2026-11-25T10:00:00+08:00') // ordinary Wednesday
  assert.equal(admin.status().schedule.phase, 'work')

  const missing = createSoundAdmin({
    platform: 'linux',
    config: { soundVolume: 1, successSound: CUSTOM, soundSchedule: scheduled({ rule: 'legal', country: 'US' }) },
    spawn,
    now: () => at,
    throttleMs: 0,
    timezone: () => 'Asia/Shanghai',
    holidays: { isWorkday: () => null, known: () => false, ensure: () => Promise.resolve(false) },
  })
  assert.equal(missing.status().schedule.holidayKnown, false)
  assert.equal(missing.status().schedule.phase, 'work', 'missing holiday data falls back to Mon–Fri')
})

test('the host action persists the holiday country', async () => {
  const config = {
    soundSchedule: { enabled: false, start: '09:00', end: '18:00', rule: 'legal', country: 'CN', days: [1, 2, 3, 4, 5], timezone: null },
  }
  let persisted = 0
  let onSchedule = null
  const admin = createSoundsAdmin({
    sound: { status: () => null },
    soundsDir: null,
    config,
    persist: () => { persisted += 1 },
    platform: 'linux',
    onSchedule: (schedule) => { onSchedule = schedule },
  })
  const saved = admin.setSchedule({
    action: 'set-sound-schedule',
    enabled: true,
    start: '09:00',
    end: '18:00',
    rule: 'legal',
    country: 'US',
    days: [1, 2, 3, 4, 5],
    timezone: null,
  })
  assert.equal(saved.ok, true)
  assert.equal(config.soundSchedule.country, 'US')
  assert.equal(onSchedule.country, 'US')
  assert.equal(persisted, 1)
  const bad = admin.setSchedule({ enabled: true, start: '09:00', end: '18:00', rule: 'legal', country: 'NOWHERE', days: [] })
  assert.equal(bad.ok, false)
  assert.equal(bad.code, 'country')
  assert.equal(persisted, 1)
})
