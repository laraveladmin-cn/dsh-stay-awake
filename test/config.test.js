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
