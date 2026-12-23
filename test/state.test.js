import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { defaultStatePath, loadState, sanitizeState, saveState } from '../lib/state.js'

function tempStatePath() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-stay-awake-'))
  return { dir, path: join(dir, 'nested', 'state.json') }
}

test('the default path lives under the DSH plugin-data directory', () => {
  assert.match(defaultStatePath(), /\.dsh[\\/]plugin-data[\\/]dsh-stay-awake[\\/]state\.json$/)
})

test('a missing file means defaults without a warning', () => {
  const { dir, path } = tempStatePath()
  try {
    assert.deepEqual(loadState(path), { state: {}, warning: null })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('corrupt JSON falls back to defaults with a warning', () => {
  const { dir, path } = tempStatePath()
  try {
    writeFileSync(path.replace('/nested/', '/'), '{ not json')
    const loaded = loadState(path.replace('/nested/', '/'))
    assert.deepEqual(loaded.state, {})
    assert.match(loaded.warning, /not valid JSON/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('unknown fields and invalid types are dropped', () => {
  assert.deepEqual(
    sanitizeState({ enabled: 'yes', scope: 'everything', extra: 1 }),
    {},
  )
  assert.deepEqual(
    sanitizeState({ enabled: false, scope: 'display' }),
    { enabled: false, scope: 'display' },
  )
  assert.deepEqual(
    sanitizeState({ autoResume: false, sound: true }),
    { sound: true, autoResume: false },
  )
  assert.deepEqual(sanitizeState({ soundPerSession: true }), { soundPerSession: true })
  assert.deepEqual(sanitizeState({ soundPerSession: 'yes' }), {})
  assert.deepEqual(sanitizeState({ language: 'zh-Hant' }), { language: 'zh-Hant' })
  assert.deepEqual(sanitizeState({ language: 'not a tag!' }), {})
  assert.deepEqual(sanitizeState({ costAnimation: 'smooth' }), { costAnimation: 'smooth' })
  assert.deepEqual(sanitizeState({ costAnimation: 'spiral' }), {})
})

test('save then load round-trips and creates the directory', () => {
  const { dir, path } = tempStatePath()
  try {
    assert.deepEqual(saveState(path, { enabled: false, scope: 'display' }), { ok: true })
    const raw = JSON.parse(readFileSync(path, 'utf8'))
    assert.equal(raw.version, 1)
    assert.deepEqual(loadState(path), { state: { enabled: false, scope: 'display' }, warning: null })
    assert.deepEqual(saveState(path, { enabled: false, language: 'th' }), { ok: true })
    assert.deepEqual(loadState(path), { state: { enabled: false, language: 'th' }, warning: null })
    assert.deepEqual(saveState(path, { costAnimation: 'smooth' }), { ok: true })
    assert.deepEqual(loadState(path), { state: { costAnimation: 'smooth' }, warning: null })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a failed save reports an error instead of throwing', () => {
  const result = saveState('/dev/null/state.json', { enabled: true })
  assert.equal(result.ok, false)
  assert.equal(typeof result.error, 'string')
})

test('the sound preference round-trips', () => {
  const { dir, path } = tempStatePath()
  try {
    saveState(path, { sound: false })
    assert.deepEqual(loadState(path), { state: { sound: false }, warning: null })
    saveState(path, { soundPerSession: true })
    assert.deepEqual(loadState(path), { state: { soundPerSession: true }, warning: null })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the work-hours schedule survives a partial state file', () => {
  const { dir, path } = tempStatePath()
  try {
    saveState(path, {
      soundSchedule: { enabled: true, start: '20:00', end: '02:00', rule: 'custom', days: [5], timezone: 'Asia/Tokyo' },
    })
    assert.deepEqual(loadState(path).state.soundSchedule, {
      enabled: true,
      start: '20:00',
      end: '02:00',
      rule: 'custom',
      days: [5],
      timezone: 'Asia/Tokyo',
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('invalid schedule fields are dropped individually', () => {
  assert.deepEqual(
    sanitizeState({ soundSchedule: { enabled: true, start: '25:00', rule: 'spiral', days: [] } }),
    { soundSchedule: { enabled: true } },
  )
  assert.deepEqual(sanitizeState({ soundSchedule: { timezone: null } }), { soundSchedule: { timezone: null } })
  assert.deepEqual(sanitizeState({ soundSchedule: { country: 'US' } }), { soundSchedule: { country: 'US' } })
  assert.deepEqual(sanitizeState({ soundSchedule: { country: 'Mars' } }), {})
  assert.deepEqual(sanitizeState({ soundSchedule: { timezone: 'Mars/Base' } }), {})
})
