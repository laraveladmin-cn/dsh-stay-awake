import assert from 'node:assert/strict'
import { test } from 'node:test'

import { GIFT_REASONS, PAID_PATTERN, GIFT_PATTERN, detectGift, judgeAccount } from '../lib/cost/xdpool-gift.js'

/** The three package names a real install carried on 2026-12-11. */
const REAL_PACKAGES = [
  { name: 'Buddy AI个人拉新权益包', monthly: false },
  { name: 'Buddy AI个人国内运营裂变包', monthly: false },
  { name: 'Buddy AI个人体验版', monthly: true },
]

test('the real package set reads as gift credits', () => {
  assert.equal(judgeAccount(REAL_PACKAGES), 'gift')
})

test('a paid subscription name wins over a gift-looking sibling', () => {
  assert.equal(judgeAccount([{ name: '标准版 月付' }]), 'paid')
  // "标准版体验" matches both vocabularies; paid must win.
  assert.equal(judgeAccount([{ name: '标准版体验' }]), 'paid')
  assert.equal(judgeAccount([{ name: 'Buddy AI个人体验版' }, { name: '高级版' }]), 'paid')
})

test('a package matching neither vocabulary is not evidence of a gift', () => {
  assert.equal(judgeAccount([{ name: '某个没说法的积分包' }]), 'unknown')
  assert.equal(judgeAccount([]), 'unknown')
  assert.equal(judgeAccount(null), 'unknown')
  assert.equal(judgeAccount([{ name: '' }]), 'unknown')
})

test('a mixed set where one package is unrecognised reads as unknown', () => {
  // Every package must look like a grant; one unknown is enough to abstain.
  assert.equal(judgeAccount([{ name: 'Buddy AI个人拉新权益包' }, { name: '莫名其妙的包' }]), 'unknown')
})

test('detectGift labels a fully-gift pool', () => {
  const verdict = detectGift({ accounts: [{ packages: REAL_PACKAGES }, { packages: [{ name: 'Buddy AI个人体验版' }] }] })
  assert.equal(verdict.gift, true)
  assert.equal(verdict.reason, GIFT_REASONS.PACKAGE_NAME)
})

test('ONE paid account anywhere suppresses the label', () => {
  // The session-level label cannot know which account served a turn, so a pool
  // with any paid account must stay silent.
  const verdict = detectGift({
    accounts: [{ packages: REAL_PACKAGES }, { packages: [{ name: '标准版 月付' }] }],
  })
  assert.equal(verdict.gift, false)
  assert.equal(verdict.reason, null)
})

test('an unreadable account also suppresses the label', () => {
  const verdict = detectGift({ accounts: [{ packages: REAL_PACKAGES }, { packages: [] }] })
  assert.equal(verdict.gift, false)
})

test('plan free forces the label without any name matching', () => {
  const verdict = detectGift({ accounts: [], plan: 'free' })
  assert.equal(verdict.gift, true)
  assert.equal(verdict.reason, GIFT_REASONS.PLAN_FREE)
})

test('giftBadge off beats everything, giftBadge on asserts it', () => {
  assert.deepEqual(detectGift({ accounts: [{ packages: REAL_PACKAGES }], giftBadge: 'off' }), { gift: false, reason: null })
  assert.deepEqual(detectGift({ accounts: [], plan: 'free', giftBadge: 'off' }), { gift: false, reason: null })
  assert.equal(detectGift({ accounts: [], giftBadge: 'on' }).gift, true)
})

test('no accounts means no claim', () => {
  assert.deepEqual(detectGift({ accounts: [] }), { gift: false, reason: null })
  assert.deepEqual(detectGift({}), { gift: false, reason: null })
  assert.deepEqual(detectGift({ accounts: null }), { gift: false, reason: null })
})

test('the two vocabularies are exported for the panel to explain itself', () => {
  assert.ok(GIFT_PATTERN.test('拉新权益包'))
  assert.ok(GIFT_PATTERN.test('free credits'))
  assert.ok(PAID_PATTERN.test('旗舰版'))
  assert.ok(PAID_PATTERN.test('subscription'))
  assert.ok(!PAID_PATTERN.test('Buddy AI个人体验版'))
})
