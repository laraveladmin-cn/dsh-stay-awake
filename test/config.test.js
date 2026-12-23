import assert from 'node:assert/strict'
import test from 'node:test'

import { DEFAULTS, applyState, normalizeConfig } from '../lib/config.js'

test('empty config yields defaults', () => {
  const { config, warnings } = normalizeConfig(undefined)
  assert.deepEqual(config, DEFAULTS)
  assert.deepEqual(warnings, [])
})

test('unknown keys are ignored', () => {
  const { config } = normalizeConfig({ nope: 1 })
  assert.deepEqual(config, DEFAULTS)
})

test('invalid scope falls back to system with a warning', () => {
  const { config, warnings } = normalizeConfig({ scope: 'everything' })
  assert.equal(config.scope, 'system')
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /scope/)
})

test('numeric values are clamped and reported', () => {
  const { config, warnings } = normalizeConfig({ releaseDelayMs: -5, reconcileSeconds: 99_999 })
  assert.equal(config.releaseDelayMs, 0)
  assert.equal(config.reconcileSeconds, 3600)
  assert.equal(warnings.length, 2)
})

test('booleans must be booleans', () => {
  const { config, warnings } = normalizeConfig({ enabled: 'yes', includeBackgroundJobs: false })
  assert.equal(config.enabled, true)
  assert.equal(config.includeBackgroundJobs, false)
  assert.equal(warnings.length, 1)
})

test('empty caffeinate path falls back', () => {
  const { config, warnings } = normalizeConfig({ caffeinatePath: '   ' })
  assert.equal(config.caffeinatePath, DEFAULTS.caffeinatePath)
  assert.equal(warnings.length, 1)
})

test('sound defaults are enabled and tunable', () => {
  const { config } = normalizeConfig(undefined)
  assert.equal(config.sound, true)
  assert.equal(config.soundOnError, true)
  assert.equal(config.soundMinSeconds, 0)
  assert.equal(config.soundOnlyUserTasks, true)
  assert.equal(config.soundPerSession, false)
  assert.equal(config.soundVolume, 1)
  assert.equal(config.soundMaxSeconds, 0)
})

test('the per-session completion cue is off by default and can be enabled', () => {
  assert.equal(normalizeConfig(undefined).config.soundPerSession, false)
  const enabled = normalizeConfig({ soundPerSession: true })
  assert.equal(enabled.config.soundPerSession, true)
  assert.deepEqual(enabled.warnings, [])
  const invalid = normalizeConfig({ soundPerSession: 'yes' })
  assert.equal(invalid.config.soundPerSession, false)
  assert.equal(invalid.warnings.length, 1)
  const base = normalizeConfig({}).config
  assert.equal(applyState(base, { soundPerSession: true }).soundPerSession, true)
  assert.equal(applyState({ ...base, soundPerSession: true }, { soundPerSession: false }).soundPerSession, false)
  assert.equal(applyState({ ...base, soundPerSession: true }, { soundPerSession: 'no' }).soundPerSession, true)
})

test('sound values are clamped and custom files accepted', () => {
  const { config } = normalizeConfig({
    soundVolume: 9,
    soundMinSeconds: -3,
    successSound: ' /tmp/a.aiff ',
  })
  assert.equal(config.soundVolume, 3)
  assert.equal(normalizeConfig({ soundMaxSeconds: 90 }).config.soundMaxSeconds, 90)
  assert.equal(normalizeConfig({ soundMaxSeconds: 99999 }).config.soundMaxSeconds, 3600)
  assert.equal(config.soundMinSeconds, 0)
  assert.equal(config.successSound, '/tmp/a.aiff')
})

test('auto-resume defaults on and only watches network failures', () => {
  const { config, warnings } = normalizeConfig(undefined)
  assert.equal(config.autoResume, true)
  assert.deepEqual(config.autoResumeCodes, ['TRANSPORT', 'TIMEOUT'])
  assert.equal(config.autoResumeProbeHost, 'api.deepseek.com')
  assert.equal(config.autoResumeProbePort, 443)
  assert.equal(config.autoResumeProbeIntervalMs, 15_000)
  assert.equal(config.autoResumeWindowMinutes, 60)
  assert.equal(config.autoResumeMaxAttempts, 3)
  assert.deepEqual(warnings, [])
})

test('auto-resume values are validated and clamped', () => {
  const { config, warnings } = normalizeConfig({
    autoResume: 'yes',
    autoResumeCodes: [' timeouts ', ''],
    autoResumeProbeHost: '  ',
    autoResumeProbePort: 99_999,
    autoResumeProbeIntervalMs: 10,
    autoResumeWindowMinutes: 0,
    autoResumeMaxAttempts: 42,
  })
  assert.equal(config.autoResume, true)
  assert.deepEqual(config.autoResumeCodes, ['TIMEOUTS'])
  assert.equal(config.autoResumeProbeHost, 'api.deepseek.com')
  assert.equal(config.autoResumeProbePort, 65_535)
  assert.equal(config.autoResumeProbeIntervalMs, 1_000)
  assert.equal(config.autoResumeWindowMinutes, 1)
  assert.equal(config.autoResumeMaxAttempts, 10)
  assert.equal(warnings.length, 7)
})

test('the question reminder repeats with sane defaults and clamps', () => {
  const { config } = normalizeConfig(undefined)
  assert.equal(config.soundOnQuestion, true)
  assert.equal(config.questionRepeatSeconds, 20)
  assert.equal(config.questionRepeatMaxMinutes, 10)

  const clamped = normalizeConfig({ questionRepeatSeconds: -5, questionRepeatMaxMinutes: 999_999 }).config
  assert.equal(clamped.questionRepeatSeconds, 0)
  assert.equal(clamped.questionRepeatMaxMinutes, 24 * 60)
})

test('donation channels default to the built-in two and accept overrides', () => {
  const { config, warnings } = normalizeConfig(undefined)
  assert.equal(config.supportChannels.length, 2)
  assert.deepEqual(config.supportChannels.map((channel) => channel.id), ['alipay', 'wechat'])
  assert.ok(config.supportChannels.every((channel) => channel.image.startsWith('https://')))
  assert.ok(config.supportChannels.every((channel) => channel.fallbackImages.length === 3))
  assert.ok(config.supportChannels.every((channel) => channel.fallbackImages.every((url) => url.startsWith('https://'))))
  assert.deepEqual(warnings, [])

  const custom = normalizeConfig({
    supportChannels: [
      { id: 'paypal', image: 'https://example.com/paypal.png', label: 'PayPal', url: 'https://example.com/donate' },
      { id: 'bad id!', image: 'https://example.com/x.png' },
      { id: 'wechat', image: 'http://insecure.example.com/x.jpg' },
    ],
  })
  assert.deepEqual(custom.config.supportChannels, [
    { id: 'paypal', image: 'https://example.com/paypal.png', label: 'PayPal', url: 'https://example.com/donate' },
  ])
  assert.equal(custom.warnings.length, 1)
  assert.match(custom.warnings[0], /supportChannels/)

  const disabled = normalizeConfig({ supportChannels: [] })
  assert.deepEqual(disabled.config.supportChannels, [])

  const mirrors = normalizeConfig({
    supportChannels: [{
      id: 'wechat',
      image: 'https://example.com/wechat.jpg',
      fallbackImages: ['https://mirror.example.com/wechat.jpg', 'http://insecure.example.com/x.jpg', 42],
    }],
  })
  assert.deepEqual(mirrors.config.supportChannels[0].fallbackImages, ['https://mirror.example.com/wechat.jpg'])
})

test('the interface language defaults to following DSH and validates tags', () => {
  const { config } = normalizeConfig(undefined)
  assert.equal(config.language, null)
  assert.equal(normalizeConfig({ language: 'zh-Hant' }).config.language, 'zh-Hant')
  assert.equal(normalizeConfig({ language: 'th' }).config.language, 'th')
  const bad = normalizeConfig({ language: 'not a tag!' })
  assert.equal(bad.config.language, null)
  assert.equal(bad.warnings.length, 1)
  assert.match(bad.warnings[0], /language/)
})

test('an empty failure-code list falls back to the network defaults', () => {
  const { config, warnings } = normalizeConfig({ autoResumeCodes: [] })
  assert.deepEqual(config.autoResumeCodes, ['TRANSPORT', 'TIMEOUT'])
  assert.equal(warnings.length, 1)
})

test('the work-hours schedule defaults to off, 09:00-18:00, statutory holidays in China', () => {
  const { config, warnings } = normalizeConfig(undefined)
  assert.equal(config.soundSchedule.enabled, false)
  assert.equal(config.soundSchedule.start, '09:00')
  assert.equal(config.soundSchedule.end, '18:00')
  assert.equal(config.soundSchedule.rule, 'legal')
  assert.equal(config.soundSchedule.country, 'CN')
  assert.deepEqual(config.soundSchedule.days, [1, 2, 3, 4, 5])
  assert.equal(config.soundSchedule.timezone, null)
  assert.deepEqual(warnings, [])
})

test('the work-hours schedule accepts a night shift and a custom week', () => {
  const { config, warnings } = normalizeConfig({
    soundSchedule: { enabled: true, start: '20:00', end: '02:00', rule: 'custom', days: [5, 6], timezone: 'Asia/Tokyo' },
  })
  assert.equal(config.soundSchedule.enabled, true)
  assert.equal(config.soundSchedule.start, '20:00')
  assert.equal(config.soundSchedule.end, '02:00')
  assert.equal(config.soundSchedule.rule, 'custom')
  assert.deepEqual(config.soundSchedule.days, [5, 6])
  assert.equal(config.soundSchedule.timezone, 'Asia/Tokyo')
  assert.deepEqual(warnings, [])
})

test('invalid work-hours values are replaced with a warning', () => {
  const { config, warnings } = normalizeConfig({
    soundSchedule: { start: '9:00', rule: 'holiday', timezone: 'Mars/Base' },
  })
  assert.equal(config.soundSchedule.start, '09:00')
  assert.equal(config.soundSchedule.rule, 'legal')
  assert.equal(config.soundSchedule.country, 'CN')
  assert.equal(config.soundSchedule.timezone, null)
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /soundSchedule/)
})

test('saved schedule patches merge over the patch-layer defaults', () => {
  const base = normalizeConfig({ soundSchedule: { start: '10:00', end: '19:00' } }).config
  const next = applyState(base, { soundSchedule: { enabled: true, rule: 'custom', days: [6] } })
  assert.equal(next.soundSchedule.enabled, true)
  assert.equal(next.soundSchedule.start, '10:00')
  assert.equal(next.soundSchedule.end, '19:00')
  assert.equal(next.soundSchedule.rule, 'custom')
  assert.deepEqual(next.soundSchedule.days, [6])
  assert.equal(next.soundSchedule.timezone, null)
})

test('a saved legacy China workday rule migrates to statutory holidays in China', () => {
  const base = normalizeConfig({}).config
  const next = applyState(base, { soundSchedule: { rule: 'china' } })
  assert.equal(next.soundSchedule.rule, 'legal')
  assert.equal(next.soundSchedule.country, 'CN')
})

test('the work-hours schedule accepts a holiday country and rejects an unknown one', () => {
  const { config, warnings } = normalizeConfig({ soundSchedule: { rule: 'legal', country: 'US' } })
  assert.equal(config.soundSchedule.rule, 'legal')
  assert.equal(config.soundSchedule.country, 'US')
  assert.deepEqual(warnings, [])
  const invalid = normalizeConfig({ soundSchedule: { rule: 'legal', country: 'xx' } })
  assert.equal(invalid.config.soundSchedule.country, 'CN')
  assert.equal(invalid.warnings.length, 1)
})
