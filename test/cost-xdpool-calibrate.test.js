import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  K_DEADBAND,
  K_MAX,
  K_MIN,
  K_MIN_WEIGHT,
  K_NEUTRAL,
  calibrate,
  dayKeyAt,
  kFor,
  mergeCalibration,
  previousDayKey,
  shouldReplaceK,
  spendByAccountModel,
  weightByAccountModel,
} from '../lib/cost/xdpool-calibrate.js'
import { rateFor } from '../lib/cost/xdpool.js'

const TZ = 'Asia/Shanghai'
/** 2026-12-11 10:19 in Asia/Shanghai. */
const AT = Date.parse('2026-12-11T10:19:06+08:00')
const DAY = '2026-12-11'

/**
 * One usage entry on deepseek-v4.1-flash.
 *
 * The default bucket sizes are the real ones from session-4638ecfb
 * (22308 uncached input + 64 output), which weigh ~0.32 — below the evidence
 * floor on their own. Tests that want a usable ratio must supply several, the
 * way a real account-day does (the measured account had 157 calls, weight
 * 19.39). `usageEntryN` does that.
 */
function usageEntry({ account = '张#f9c1dd4e', model = 'deepseek-v4.1-flash', at = AT, miss = 22308, hit = 0, out = 64 } = {}) {
  return { account, model, at, miss, hit, out }
}

/** `count` entries of the same shape — enough weight to clear the floor. */
function usageEntryN(count, options = {}) {
  return Array.from({ length: count }, () => usageEntry(options))
}

/** The formula weight of one default entry. */
const SINGLE_WEIGHT = (22308 * 14.29 + 64 * 57.1) / 1e6

/**
 * A charge that produces the measured k = 2.567 for `calls` default entries.
 *
 * Tests must not hard-code both sides independently: the ratio has to land
 * inside the [K_MIN, K_MAX] clamp or the calibration is discarded by design.
 * Real account-days reach k≈2.567 with ~157 calls (weight 19.39, spent 49.78).
 */
function spentForK(k, calls) {
  return Math.round(k * SINGLE_WEIGHT * calls * 1e4) / 1e4
}

test('dayKeyAt uses the configured timezone', () => {
  assert.equal(dayKeyAt(AT, TZ), DAY)
  // The same instant is still the 11th in Shanghai but the 11th in UTC too here;
  // an instant just after Shanghai midnight is the previous UTC day.
  const justAfterMidnight = Date.parse('2026-12-11T00:30:00+08:00')
  assert.equal(dayKeyAt(justAfterMidnight, TZ), '2026-12-11')
  assert.equal(dayKeyAt(justAfterMidnight, 'UTC'), '2026-12-10')
})

test('previousDayKey walks back one local day', () => {
  assert.equal(previousDayKey('2026-12-11', TZ), '2026-12-10')
  assert.equal(previousDayKey('2026-01-01', TZ), '2025-12-31')
  assert.equal(previousDayKey('2026-03-01', TZ), '2026-02-28')
})

test('weightByAccountModel sums the formula weight per account and model', () => {
  const weights = weightByAccountModel(
    [usageEntry(), usageEntry()],
    rateFor,
    { dayKey: DAY, timezone: TZ },
  )
  const key = '张#f9c1dd4e\u0000deepseek-v4.1-flash'
  const single = (22308 * 14.29 + 64 * 57.1) / 1e6
  assert.ok(Math.abs(weights.get(key) - single * 2) < 1e-9)
})

test('weightByAccountModel skips unpriced models and other days', () => {
  const weights = weightByAccountModel(
    [
      usageEntry({ model: 'no-coefficient-here' }),
      usageEntry({ at: Date.parse('2026-12-10T10:00:00+08:00') }),
      usageEntry(),
    ],
    rateFor,
    { dayKey: DAY, timezone: TZ },
  )
  assert.equal(weights.size, 1, 'only the priced entry on the target day counts')
})

test('spendByAccountModel joins an account id onto its display label', () => {
  const spends = spendByAccountModel(
    [{ accountId: '7bf276847ae872aa', model: 'deepseek-v4.1-flash', spent: 49.78, requests: 3 }],
    { accountIdToLabel: new Map([['7bf276847ae872aa', '张#f9c1dd4e']]) },
  )
  assert.equal(spends.get('张#f9c1dd4e\u0000deepseek-v4.1-flash'), 49.78)
})

test('calibrate reproduces the measured k = 2.567 for one matched account', () => {
  const calls = 60
  const spent = spentForK(2.567, calls)
  const result = calibrate({
    spendRows: [{ accountId: 'a1', model: 'deepseek-v4.1-flash', spent, requests: 3 }],
    usageEntries: usageEntryN(calls, { account: 'a1' }),
    rateFor,
    dayKey: DAY,
    timezone: TZ,
  })
  assert.ok(Math.abs(result.byModel['deepseek-v4.1-flash'] - 2.567) < 1e-3)
  assert.equal(result.samples['deepseek-v4.1-flash'].accounts, 1)
})

test('an unmatched account is EXCLUDED, not folded into the ratio', () => {
  // The regression this rule exists for: 聆听 has a charge row but no usage rows
  // (its calls are not in the ring buffer). Including it doubles k.
  const calls = 60
  const zhangSpent = spentForK(2.567, calls)
  const lingtingSpent = spentForK(2.9, 50)
  const result = calibrate({
    spendRows: [
      { accountId: 'zhang', model: 'deepseek-v4.1-flash', spent: zhangSpent, requests: 3 },
      { accountId: 'lingting', model: 'deepseek-v4.1-flash', spent: lingtingSpent, requests: 5 },
    ],
    usageEntries: usageEntryN(calls, { account: 'zhang' }),
    rateFor,
    dayKey: DAY,
    timezone: TZ,
  })
  assert.ok(Math.abs(result.byModel['deepseek-v4.1-flash'] - 2.567) < 1e-3)
  const inflated = (zhangSpent + lingtingSpent) / (SINGLE_WEIGHT * calls)
  assert.ok(result.byModel['deepseek-v4.1-flash'] < inflated / 1.3, 'must not be the inflated ratio')
  assert.equal(result.samples['deepseek-v4.1-flash'].accounts, 1)
})

test('two matched accounts are summed on both sides', () => {
  // Weight is credits-per-MILLION-token, so a 1-credit-per-token rate would
  // make one 22308-token call weigh 22308 credits. Use 1 credit per million
  // tokens instead so each call weighs 22308/1e6, the way the real table does.
  const rate = { input: 1, cache: 0, output: 0 }
  const perCall = 22308 / 1e6
  const a1Calls = 30
  const a2Calls = 90
  const result = calibrate({
    spendRows: [
      { accountId: 'a1', model: 'm', spent: 2 * perCall * a1Calls, requests: 1 },
      { accountId: 'a2', model: 'm', spent: 2 * perCall * a2Calls, requests: 2 },
    ],
    usageEntries: [
      ...usageEntryN(a1Calls, { account: 'a1', model: 'm' }),
      ...usageEntryN(a2Calls, { account: 'a2', model: 'm' }),
    ],
    rateFor: () => rate,
    dayKey: DAY,
    timezone: TZ,
  })
  // Both accounts are matched, so both sides sum: (2p·30 + 2p·90)/(p·30 + p·90) = 2.
  assert.ok(Math.abs(result.byModel.m - 2) < 1e-3)
  assert.equal(result.samples.m.accounts, 2)
})

test('a zero-charge day yields no factor (neutral, not zero)', () => {
  const result = calibrate({
    spendRows: [{ accountId: 'a1', model: 'deepseek-v4.1-flash', spent: 0, requests: 1 }],
    usageEntries: usageEntryN(4, { account: 'a1' }),
    rateFor,
    dayKey: DAY,
    timezone: TZ,
  })
  // The sample is recorded for the panel, but there is no k to apply.
  assert.equal(result.byModel['deepseek-v4.1-flash'], undefined)
  assert.equal(result.samples['deepseek-v4.1-flash'].spent, 0)
  assert.equal(kFor(result.byModel, 'deepseek-v4.1-flash'), K_NEUTRAL)
})

test('too little weight is not enough evidence for a ratio', () => {
  const result = calibrate({
    spendRows: [{ accountId: 'a1', model: 'm', spent: 100, requests: 1 }],
    usageEntries: [{ account: 'a1', model: 'm', at: AT, miss: 1, hit: 0, out: 0 }],
    rateFor: () => ({ input: 1, cache: 1, output: 1 }),
    dayKey: DAY,
    timezone: TZ,
  })
  // weight = 1 / 1e6, far below K_MIN_WEIGHT.
  assert.equal(result.byModel.m, undefined)
  assert.equal(weightByAccountModel([{ account: 'a1', model: 'm', at: AT, miss: 1, hit: 0, out: 0 }], () => ({ input: 1, cache: 1, output: 1 }), { dayKey: DAY, timezone: TZ }).get('a1\u0000m') < K_MIN_WEIGHT, true)
})

test('a ratio outside the clamp band is discarded', () => {
  const absurd = calibrate({
    spendRows: [{ accountId: 'a1', model: 'm', spent: 1_000_000, requests: 1 }],
    usageEntries: [usageEntry({ account: 'a1', model: 'm' })],
    rateFor,
    dayKey: DAY,
    timezone: TZ,
  })
  assert.equal(absurd.byModel.m, undefined, 'above K_MAX must not be used')

  const tiny = calibrate({
    spendRows: [{ accountId: 'a1', model: 'm', spent: 0.001, requests: 1 }],
    usageEntries: [usageEntry({ account: 'a1', model: 'm' })],
    rateFor,
    dayKey: DAY,
    timezone: TZ,
  })
  assert.equal(tiny.byModel.m, undefined, 'below K_MIN must not be used')
})

test('shouldReplaceK honours the deadband and the clamp', () => {
  assert.equal(shouldReplaceK(undefined, 2.5), true, 'first reading wins')
  assert.equal(shouldReplaceK(2.5, 2.5), false, 'no change, no work')
  // 1% move is inside the 2% deadband.
  assert.equal(shouldReplaceK(2.5, 2.525), false)
  // 4% move is outside it.
  assert.equal(shouldReplaceK(2.5, 2.6), true)
  assert.equal(shouldReplaceK(2.5, undefined), false, 'unusable reading keeps the old value')
  assert.equal(shouldReplaceK(2.5, K_MAX + 1), false)
  assert.equal(shouldReplaceK(2.5, K_MIN / 2), false)
  assert.equal(K_DEADBAND, 0.02)
})

test('mergeCalibration keeps stable models and updates moved ones', () => {
  const merged = mergeCalibration(
    { stable: 2.5, moved: 2.5 },
    { stable: 2.51, moved: 2.9, fresh: 1.4 },
  )
  assert.equal(merged.stable, 2.5, 'a 0.4% move stays put')
  assert.equal(merged.moved, 2.9)
  assert.equal(merged.fresh, 1.4)
})

test('kFor falls back to neutral for missing or invalid values', () => {
  assert.equal(kFor({ m: 2.5 }, 'm'), 2.5)
  assert.equal(kFor({}, 'm'), K_NEUTRAL)
  assert.equal(kFor(null, 'm'), K_NEUTRAL)
  assert.equal(kFor({ m: K_MAX + 1 }, 'm'), K_NEUTRAL)
  assert.equal(kFor({ m: K_MIN / 2 }, 'm'), K_NEUTRAL)
  assert.equal(kFor({ m: Number.NaN }, 'm'), K_NEUTRAL)
})

test('k is per model: one model never borrows another model ratio', () => {
  // glm-5.3 has different coefficients, so its per-call weight differs; the
  // charge has to be built from ITS weight or the ratio lands outside the clamp.
  const glmWeight = (22308 * 160 + 64 * 560) / 1e6
  const result = calibrate({
    spendRows: [
      { accountId: 'a1', model: 'deepseek-v4.1-flash', spent: spentForK(2.567, 60), requests: 3 },
      { accountId: 'a1', model: 'glm-5.3', spent: Math.round(1.5 * glmWeight * 60 * 1e4) / 1e4, requests: 1 },
    ],
    usageEntries: [
      ...usageEntryN(60, { account: 'a1', model: 'deepseek-v4.1-flash' }),
      ...usageEntryN(60, { account: 'a1', model: 'glm-5.3' }),
    ],
    rateFor,
    dayKey: DAY,
    timezone: TZ,
  })
  assert.ok(result.byModel['deepseek-v4.1-flash'] > 1)
  assert.ok(result.byModel['glm-5.3'] > 1)
  assert.notEqual(result.byModel['deepseek-v4.1-flash'], result.byModel['glm-5.3'])
})
