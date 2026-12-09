import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

import { DEFAULTS, applyState, normalizeConfig } from '../lib/config.js'
import { createPricingService } from '../lib/cost/service.js'

test('custom config rules override built-in rules by source precedence', () => {
  const normalized = normalizeConfig({
    cost: {
      pricing: {
        models: [{ match: { provider: 'deepseek', model: ['deepseek-flash'] }, currency: 'USD', prices: { inputMiss: 100, inputHit: 0, output: 0 } }],
      },
    },
  })
  const service = createPricingService({ config: normalized.config, log: { warn() {} }, dataDir: null, now: () => 0 })
  const rule = service.resolveRule('deepseek', 'deepseek-flash', '2026-12-07')
  assert.equal(rule.source, 'config')
  assert.equal(rule.currency, 'USD')
  assert.equal(service.resolveRule('deepseek', 'unknown-model', '2026-12-07'), null)
})

test('local pricing file is loaded and takes precedence over built-in', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsc-pricing-'))
  const file = join(dir, 'pricing.json')
  writeFileSync(file, JSON.stringify({ models: [{ match: { provider: 'deepseek', model: ['deepseek-flash'] }, currency: 'CNY', prices: { inputMiss: 7, output: 7 } }] }), 'utf8')
  try {
    const normalized = normalizeConfig({ cost: { pricing: { file } } })
    const service = createPricingService({ config: normalized.config, log: { warn() {} }, dataDir: dir, now: () => 0 })
    const rule = service.resolveRule('deepseek', 'deepseek-flash', '2026-12-07')
    assert.equal(rule.source, 'file')
    assert.equal(rule.prices.inputMiss, 7)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('applyState accepts cost preferences and clamps invalid config', () => {
  assert.equal(normalizeConfig(undefined).config.cost.animation, 'smooth')
  const normalized = normalizeConfig({
    cost: { currency: 'XYZ', animation: 'spiral', decimals: 99, subagents: 'x', workdayRule: 'x', pricingUpdate: { mode: 'remote', intervalHours: 1 } },
  })
  assert.equal(normalized.config.cost.currency, 'CNY')
  assert.equal(normalized.config.cost.animation, 'smooth')
  assert.equal(normalized.config.cost.decimals, 6)
  assert.equal(normalizeConfig({ cost: { currency: 'EUR' } }).config.cost.currency, 'EUR')
  assert.equal(normalizeConfig({ cost: { currency: 'JPY' } }).config.cost.currency, 'JPY')
  assert.equal(normalized.config.cost.subagents, 'aggregate')
  assert.equal(normalized.config.cost.workdayRule, 'legal')
  assert.equal(normalized.config.cost.pricingUpdate.mode, 'auto')
  assert.equal(normalized.config.cost.pricingUpdate.intervalHours, 6)
  assert.ok(normalized.warnings.some((warning) => warning.includes('cost')))
  const merged = applyState(normalized.config, { costCurrency: 'USD', costEnabled: false, costSubagents: 'self-only', costAnimation: 'smooth' })
  assert.equal(merged.cost.currency, 'USD')
  assert.equal(merged.cost.enabled, false)
  assert.equal(merged.cost.subagents, 'self-only')
  assert.equal(merged.cost.animation, 'smooth')
  assert.equal(normalized.config.cost.currency, 'CNY')
  assert.equal(normalized.config.cost.animation, 'smooth')
})

test('status exposes deterministic revisions and fx/calendar views', () => {
  const service = createPricingService({ config: DEFAULTS, log: { warn() {} }, dataDir: null, now: () => Date.parse('2026-12-07T00:00:00Z') })
  const status = service.status()
  assert.equal(status.ready, true)
  assert.ok(status.revision.length > 0)
  assert.equal(status.fx.date, '2026-12-04')
  assert.equal(status.fx.rates.USD, 1)
  assert.ok(Math.abs(status.fx.rates.CNY - status.fx.usdPerCny) < 1e-12)
  for (const code of ['TWD', 'JPY', 'SAR', 'VND', 'EUR']) assert.ok(status.fx.rates[code] > 0, code)
  assert.deepEqual(status.calendar.years, [2025, 2026, 2027])
  assert.equal(status.stale, true) // built-in has no fetchedAt
})
