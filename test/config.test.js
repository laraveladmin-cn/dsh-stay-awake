import assert from 'node:assert/strict'
import test from 'node:test'

import { DEFAULTS, normalizeConfig } from '../lib/config.js'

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
  assert.equal(config.soundMinSeconds, 20)
  assert.equal(config.soundOnlyUserTasks, true)
  assert.equal(config.soundVolume, 1)
})

test('sound values are clamped and custom files accepted', () => {
  const { config } = normalizeConfig({
    soundVolume: 9,
    soundMinSeconds: -3,
    successSound: ' /tmp/a.aiff ',
  })
  assert.equal(config.soundVolume, 3)
  assert.equal(config.soundMinSeconds, 0)
  assert.equal(config.successSound, '/tmp/a.aiff')
})
