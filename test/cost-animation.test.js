import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

import { COST_ANIMATIONS, DEFAULTS, normalizeConfig } from '../lib/config.js'
import { readClientSource } from './helpers/client-source.js'

// The amount-animation pref is a host/client contract: the host validates and
// persists it, the panel edits it, and the dock picks the matching renderer.
test('amount animation offers smooth/roll/none and defaults to smooth', () => {
  assert.equal(DEFAULTS.cost.animation, 'smooth')
  assert.deepEqual([...COST_ANIMATIONS].sort(), ['none', 'roll', 'smooth'])
  assert.equal(normalizeConfig({ cost: { animation: 'smooth' } }).config.cost.animation, 'smooth')
  assert.equal(normalizeConfig({ cost: { animation: 'none' } }).config.cost.animation, 'none')
  assert.equal(normalizeConfig({ cost: { animation: 'spiral' } }).config.cost.animation, 'smooth')

  const source = readClientSource()
  assert.ok(source.includes("const COST_ANIMATIONS = ['smooth', 'roll', 'none']"))
  assert.ok(source.includes("const COST_ANIMATION_DEFAULT = 'smooth'"))
  assert.equal((source.match(/set-cost-animation/g) ?? []).length, 1)
  for (const key of ['cost.animation', 'cost.animationSmooth', 'cost.animationRoll', 'cost.animationNone']) {
    assert.ok(source.includes(`t('${key}')`), `settings must label ${key}`)
  }
  assert.ok(source.includes("setting.animation === 'none'"))
  assert.ok(source.includes("setting.animation === 'smooth'"))
  assert.ok(source.includes('view.busy'))
  assert.ok(source.includes('h(CostSmoothAmount, {'))
  assert.ok(source.includes('h(CostRollAmount, {'))

  const smooth = readFileSync(new URL('../client/src/61-cost-smooth.js', import.meta.url), 'utf8')
  const engine = readFileSync(new URL('../client/src/61-cost-roll-engine.js', import.meta.url), 'utf8')
  const roll = readFileSync(new URL('../client/src/61-cost-roll.js', import.meta.url), 'utf8')
  assert.ok(smooth.includes('function CostSmoothAmount({ value, currency, decimals = 4, active = false })'))
  assert.ok(smooth.includes('state.rate * dt'))
  assert.ok(smooth.includes('gap * Math.min(1, dt * 0.35)'))
  assert.ok(smooth.includes('state.display > state.target'))
  assert.ok(smooth.includes('state.settleDeadline = now + COST_ROLL_FINAL_MS - COST_ROLL_FINAL_GUARD_MS'))
  assert.ok(smooth.includes('state.settled = true'))
  const settledCheck = smooth.indexOf('if (state.settled)')
  const settlingStart = smooth.indexOf('if (!state.settling)')
  assert.ok(settledCheck > 0 && settledCheck < settlingStart, 'the post-end sample must snap before a new settle window starts')
  assert.ok(engine.includes('function costRollBuildPlan('))
  assert.ok(roll.includes('function CostRollAmount('))
})
