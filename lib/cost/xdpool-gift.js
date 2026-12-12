/**
 * Gift-credit detection: did this account's credits come for free?
 *
 * WHY IT IS A HEURISTIC
 *
 * xdpool's HTTP payload carries no `price` and no `paid` flag — the package
 * object is `{packageName, remain, size, monthly, expiresAtMs}` and nothing
 * else. The only signal is the package NAME, so this module matches names
 * against two vocabularies and refuses to guess when neither fits.
 *
 * THE RULE THAT MATTERS
 *
 * The judgment is account-level, but a session is not: the plugin never learns
 * which WorkBuddy account served a given turn (session events carry only
 * provider and model). So the answer is pooled — **every** account in the pool
 * must look like gift credits before anything is labelled 免. One paid account
 * anywhere suppresses the label.
 *
 * That is a deliberate bias toward silence. Telling someone a paid turn was
 * free is worse than not telling them a free turn was free.
 */

/**
 * Package names that indicate credits which cost nothing.
 *
 * Observed on a real install: `Buddy AI个人拉新权益包` (referral grant),
 * `Buddy AI个人国内运营裂变包` (campaign grant), `Buddy AI个人体验版` (free
 * tier), plus the English `Bonus Pack` and `Buddy AI Check-in Bonus Credits`
 * (sign-up / daily check-in grants). The pattern stays broad because vendors
 * rename these often; `bonus` and `check-in` are the English grant vocabulary.
 */
export const GIFT_PATTERN = /体验版|拉新|裂变|赠送|新人|礼包|免费|权益包|活动|试用|gift|trial|free|bonus|check[\s-]?in/iu

/**
 * Package names that indicate a paid subscription.
 *
 * Kept separate from the gift pattern so a name matching both is treated as
 * paid: a package called "标准版体验" is a subscription that happens to be in a
 * trial, not a gift.
 */
export const PAID_PATTERN = /标准版|高级版|旗舰版|专业版|订阅|会员|付费|购买|pro\b|advanced|flagship|subscription|premium/iu

/** Reasons a `gift` verdict can carry. */
export const GIFT_REASONS = Object.freeze({
  /** Every package name looked like a grant. */
  PACKAGE_NAME: 'package-name',
  /** The user pinned `plan: free`, which overrides the heuristic. */
  PLAN_FREE: 'plan-free',
})

/**
 * Judge one account's packages.
 *
 * @param {Array<{name: string, monthly?: boolean}>} packages
 * @returns {'gift'|'paid'|'unknown'} `unknown` when there is nothing to judge
 */
export function judgeAccount(packages) {
  const list = Array.isArray(packages) ? packages.filter((entry) => typeof entry?.name === 'string') : []
  if (list.length === 0) return 'unknown'
  let sawGift = false
  for (const entry of list) {
    // Paid wins outright: a name matching both is a subscription in disguise.
    if (PAID_PATTERN.test(entry.name)) return 'paid'
    if (GIFT_PATTERN.test(entry.name)) sawGift = true
  }
  // A package that matched neither pattern is not evidence of a gift.
  return sawGift && list.every((entry) => GIFT_PATTERN.test(entry.name)) ? 'gift' : 'unknown'
}

/**
 * Decide whether the session's money should carry the 免 label.
 *
 * @param {object} input
 * @param {Array<{packages?: Array}>} input.accounts normalized `/status` accounts
 * @param {string} [input.plan] configured plan id
 * @param {string} [input.giftBadge] `auto` | `on` | `off`
 * @returns {{ gift: boolean, reason: string|null }}
 */
export function detectGift({ accounts, plan, giftBadge = 'auto' }) {
  // An explicit `off` beats everything, including `plan: free`.
  if (giftBadge === 'off') return { gift: false, reason: null }
  // An explicit `on` is the user asserting it; honour it without a heuristic.
  if (giftBadge === 'on') return { gift: true, reason: GIFT_REASONS.PACKAGE_NAME }
  // `plan: free` states that the credits cost nothing — no name matching needed.
  if (plan === 'free') return { gift: true, reason: GIFT_REASONS.PLAN_FREE }

  const list = Array.isArray(accounts) ? accounts : []
  if (list.length === 0) return { gift: false, reason: null }

  let judged = 0
  for (const account of list) {
    const verdict = judgeAccount(account?.packages)
    // Any paid account, or any account we cannot read, suppresses the label.
    if (verdict !== 'gift') return { gift: false, reason: null }
    judged += 1
  }
  if (judged === 0) return { gift: false, reason: null }
  return { gift: true, reason: GIFT_REASONS.PACKAGE_NAME }
}
