import assert from 'node:assert/strict'
import test from 'node:test'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'

import { readClientSource } from './helpers/client-source.js'

/**
 * The client modules share one module body (concatenated by the build), so the
 * unit helpers can be evaluated in a sandbox with the few globals they touch.
 * This is the same approach `cost-layout.test.js` uses: no React, just the
 * pure functions extracted from the bundle.
 */
function loadUnitHelpers() {
  // Slice by the module's own comment banner rather than by a neighbouring
  // function: `63-cost-units.js` is concatenated AFTER `62-cost-panel.js`, so
  // any "must come before CostPanel" assumption would be wrong.
  const moduleSource = readFileSync(new URL('../client/src/63-cost-units.js', import.meta.url), 'utf8')
  assert.ok(moduleSource.includes('function costUnitMode('), 'the unit module must define its helpers')
  const body = moduleSource
  // `63-cost-units.js` uses the module-body `h` alias; the single-module slice
  // needs the same shape the test's own `h` produces.
  const sandboxH = (tag, props, ...children) => ({ tag, props: props ?? {}, children })
  const sandbox = {
    h: sandboxH,
    // Calling a component stand-in directly keeps its `type` observable; a
    // plain element records type/props/children like a real React node.
    React: {
      createElement: (type, props, ...children) => (typeof type === 'function'
        ? type({ ...(props ?? {}), children })
        : { type, props: props ?? {}, children }),
    },
    // `costMoneyNode` delegates formatting to `60-cost.js`, which is out of
    // scope for this slice; a deterministic stand-in is enough to assert the
    // node STRUCTURE (badge placement, separators, which unit is shown).
    costAmountText: (row, currency, decimals) => {
      const value = row !== null && typeof row === 'object' ? row[currency.toLowerCase()] : null
      return typeof value === 'number' ? `${currency} ${value.toFixed(decimals)}` : '\u2014'
    },
    // Stand-ins that keep the dispatch observable without React.
    // Named so a test can assert WHICH component the dispatch picked.
    CostSmoothAmount: function CostSmoothAmount(props) { return { type: 'smooth-node', props } },
    CostRollAmount: function CostRollAmount(props) { return { type: 'roll-node', props } },
    costValue: (row, currency) => (row !== null && typeof row === 'object' ? row[currency.toLowerCase()] : null),
    result: {},
  }
  vm.createContext(sandbox)
  vm.runInContext(`${body}\nresult.costUnitMode = costUnitMode;
result.costHasPoints = costHasPoints;
result.costPointsText = costPointsText;
result.costPointsIntegerText = costPointsIntegerText;
result.costPointsFigure = costPointsFigure;
result.costMoneyFigure = costMoneyFigure;
result.costPointsNode = costPointsNode;
result.costPointsValue = costPointsValue;
result.costGiftBadge = costGiftBadge;
result.costAmountNodes = costAmountNodes;
result.CostSmoothAmount = CostSmoothAmount;
result.CostRollAmount = CostRollAmount;
result.costUnitMixedNote = costUnitMixedNote;
result.costAllFree = costAllFree;`, sandbox)
  return sandbox.result
}

const helpers = loadUnitHelpers()

/** A minimal `t` that echoes the key so assertions can see which string was used. */
const t = (key) => key
/** A minimal `h` that records tag/class so structure is assertable. */
const h = (tag, props, ...children) => ({ tag, props: props ?? {}, children })

/** A setting with the given display mode and CNY currency. */
function setting(display = 'both') {
  return { display, currency: 'CNY', decimals: 4 }
}

/** The nodes inside the wide-window split wrapper (narrow renders a total). */
function splitNodes(nodes) {
  const wrap = (nodes ?? []).find((node) => node?.props?.className?.includes('dsc-figures-split'))
  return wrap === undefined ? (nodes ?? []) : (wrap.children ?? [])
}

/** A summary carrying credits and/or money. */
function summary(overrides = {}) {
  return {
    cost: { cny: 0.0056, usd: 0.0008 },
    points: { total: 0.3224, requests: 1, unpriced: 0, cny: 0.005643 },
    money: { requests: 0 },
    display: 'points',
    gift: false,
    ...overrides,
  }
}

test('the display mode falls back to both for an unknown value', () => {
  assert.equal(helpers.costUnitMode({ display: 'money' }), 'money')
  assert.equal(helpers.costUnitMode({ display: 'points' }), 'points')
  assert.equal(helpers.costUnitMode({ display: 'both' }), 'both')
  assert.equal(helpers.costUnitMode({}), 'both')
  assert.equal(helpers.costUnitMode(null), 'both')
  assert.equal(helpers.costUnitMode({ display: 'nonsense' }), 'both')
})

test('costHasPoints distinguishes "spent credits" from "none"', () => {
  assert.equal(helpers.costHasPoints(summary()), true)
  assert.equal(helpers.costHasPoints(summary({ points: { requests: 0, total: 0 } })), false)
  assert.equal(helpers.costHasPoints(summary({ points: null })), false)
  assert.equal(helpers.costHasPoints(null), false)
})

test('credits render as whole numbers with the unit as a separate node', () => {
  // Whole numbers only (the wire keeps 6 decimals for calibration).
  assert.equal(helpers.costPointsText(summary(), t), '<1')
  assert.equal(helpers.costPointsText(summary({ points: { total: 269.49, requests: 1 } }), t), '269')
  // Plain-text rows get the same pieces as nodes (used by hover cards).
  const valueNodes = helpers.costPointsValue(summary({ points: { total: 269.49, requests: 1 } }), setting('both'), t)
  // Arrays built inside the vm realm fail a cross-realm deepEqual; join instead.
  assert.equal(valueNodes.map((node) => node?.props?.className).join(','), 'dsc-amount,dsc-unit')
  // Unknown credits read as a word, never as 0.
  assert.equal(helpers.costPointsText(summary({ points: { total: null, requests: 1 } }), t), 'cost.pointsUnknown')

  // The rendered node is <approx?> <number> <unit>: three separate children so
  // the animations can rewrite the figure without touching the unit.
  const node = helpers.costPointsNode(
    summary({ points: { total: 269.49, requests: 1, estimated: true } }),
    setting('points'), t, h, false,
  )
  assert.equal(node.props.className, 'dsc-points')
  const classes = node.children.filter(Boolean).map((child) => child?.props?.className)
  assert.deepEqual(classes, ['dsc-approx', 'dsc-amount', 'dsc-unit'])
  assert.equal(node.children[2].children[0], 'cost.pointsUnit')
  // No icon anywhere.
  assert.ok(!JSON.stringify(node).includes('\u2726'), 'the ✦ icon is gone')
})

test('the 免 badge only appears for a gift session', () => {
  assert.equal(helpers.costGiftBadge(summary({ gift: false }), t, h), null)
  const badge = helpers.costGiftBadge(summary({ gift: true }), t, h)
  assert.ok(badge !== null)
  assert.equal(badge.props.className, 'dsc-gift-badge')
  assert.equal(badge.children[0], 'cost.gift')
  // The screen-reader label is a full sentence, not the bare badge text.
  assert.equal(badge.props['aria-label'], 'cost.giftAria')
})

test('the 免 badge is attached to MONEY, never to credits', () => {
  // The regression this guards: credits really were spent, so labelling them
  // 免 would claim they were not. Only the money figure carries the badge.
  const nodes = helpers.costAmountNodes(summary({ gift: true }), setting('both'), t, h, summary().cost)
  const moneyNode = nodes.find((node) => node?.props?.className === 'dsc-money')
  assert.ok(moneyNode !== undefined, 'a money node must exist')
  const badge = moneyNode.children.find((child) => child?.props?.className === 'dsc-gift-badge')
  assert.ok(badge !== undefined, 'the money node carries the badge')

  // No credit node may contain the badge.
  for (const node of nodes) {
    if (node?.props?.className !== 'dsc-points') continue
    const nested = (node.children ?? []).filter((child) => child?.props?.className === 'dsc-gift-badge')
    assert.equal(nested.length, 0, 'the credit node must not carry the badge')
  }
})

test('both mode shows the direct spend and the credit amount as two money readings', () => {
  // Two AMOUNTS, not an amount beside a credit count: mixing a currency figure
  // with a bare credit figure in a `+` row reads as a sum of the same quantity.
  const both = summary({
    display: 'mixed',
    gift: true,
    money: { requests: 2, cny: 1, usd: 0.15 },
    points: { total: 100, requests: 5, unpriced: 0, cny: 1.75, usd: 0.26 },
    cost: { cny: 2.75, usd: 0.41 },
  })
  const nodes = splitNodes(helpers.costAmountNodes(both, setting('both'), t, h, both.cost))
  assert.equal(nodes.length, 3, 'money + separator + credit amount')
  assert.equal(nodes[0].props.className, 'dsc-money')
  assert.equal(nodes[0].props['data-unit'], 'money', 'the direct spend comes first')
  assert.equal(nodes[1].props.className, 'dsc-unit-sep')
  assert.equal(nodes[2].props['data-unit'], 'credit', 'then the converted credits')

  const amountOf = (node) => node.children.find((child) => child?.props?.className?.includes('dsc-amount'))?.children[0]
  assert.equal(amountOf(nodes[0]), 'CNY 1.0000', 'direct spend')
  assert.equal(amountOf(nodes[2]), 'CNY 1.7500', 'credits converted at the plan rate')

  // `both` annotates the credit count; `money` is pure money.
  const countIn = (list) => list.some((node) => (node?.children ?? []).some((c) => c?.props?.className === 'dsc-count'))
  assert.equal(countIn(nodes), true, 'both mode carries the credit count')
  const moneyMode = helpers.costAmountNodes(both, setting('money'), t, h, both.cost)
  assert.equal(countIn(moneyMode), false, 'money mode leaves it out')
})

test('money mode drops the credit node entirely', () => {
  const nodes = helpers.costAmountNodes(summary(), setting('money'), t, h, summary().cost)
  assert.equal(nodes.length, 1)
  assert.equal(nodes[0].props.className, 'dsc-money')
})

test('points mode shows credits and falls back to money for a money-only session', () => {
  const credits = helpers.costAmountNodes(summary(), setting('points'), t, h, summary().cost)
  assert.equal(credits.length, 1)
  assert.equal(credits[0].props.className, 'dsc-points')

  // A session that spent only money has no credit figure to show; showing
  // nothing would hide a real cost.
  const moneyOnly = summary({ points: { requests: 0, total: 0 }, display: 'money' })
  const fallback = helpers.costAmountNodes(moneyOnly, setting('points'), t, h, moneyOnly.cost)
  assert.equal(fallback.length, 1)
  assert.equal(fallback[0].props.className, 'dsc-money')
})

test('a mixed session is flagged so the panel can explain the two units', () => {
  assert.equal(helpers.costUnitMixedNote({ display: 'mixed' }), true)
  assert.equal(helpers.costUnitMixedNote({ display: 'points' }), false)
  assert.equal(helpers.costUnitMixedNote(null), false)
})

test('the built client carries the unit helpers', () => {
  // Guard the integration point: the module must be in the bundle, or the
  // helpers silently disappear at build time.
  const source = readClientSource()
  assert.ok(source.includes('function costAmountNodes('))
  assert.ok(source.includes('dsc-gift-badge'))
  assert.ok(source.includes('dsc-unit'), 'the unit node replaces the old icon')
  assert.ok(!source.includes('dsc-points-icon'), 'the ✦ icon must be gone')
})


test('an all-free session reads "free", not a zero amount', () => {
  // The session that reported "all 0" ran 13 calls on a free-tier model. A
  // `0.0000` reading looks like a broken meter; the truth is "nothing charged".
  const free = {
    cost: { cny: 0, usd: 0 },
    points: { total: 0, requests: 13, unpriced: 0, free: 13 },
    money: { requests: 0 },
    display: 'points',
    gift: false,
  }
  assert.equal(helpers.costAllFree(free), true)
  assert.equal(helpers.costPointsText(free, t), 'cost.pointsFree')

  // A mixed session with some paid turns is NOT all-free.
  const mixed = { ...free, points: { total: 0.5, requests: 13, unpriced: 0, free: 10 } }
  assert.equal(helpers.costAllFree(mixed), false)
  assert.equal(helpers.costPointsText(mixed, t), '1')
})

test('an all-free session shows no money node at all', () => {
  const free = {
    cost: { cny: 0, usd: 0 },
    points: { total: 0, requests: 13, unpriced: 0, free: 13 },
    money: { requests: 0 },
    display: 'points',
    gift: false,
  }
  // `both` must show the credit reading but NOT a `¥0.0000` beside it.
  const both = helpers.costAmountNodes(free, setting('both'), t, h, free.cost)
  assert.equal(both.length, 1, 'no money node, no separator')
  assert.equal(both[0].props.className, 'dsc-points')
  // And the credit reading itself says "free".
  const pointsOnly = helpers.costAmountNodes(free, setting('points'), t, h, free.cost)
  assert.equal(pointsOnly.length, 1)
  assert.equal(pointsOnly[0].props.className, 'dsc-points')
  // A paid session with a non-zero amount still gets its money node.
  const paid = { ...free, points: { total: 0.32, requests: 1, unpriced: 0, free: 0 }, cost: { cny: 0.0056, usd: 0.0008 } }
  const paidNodes = helpers.costAmountNodes(paid, setting('both'), t, h, paid.cost)
  assert.ok(paidNodes.some((node) => node.props.className === 'dsc-money'))
})

test('costAllFree requires real usage, not just zeros', () => {
  // A fresh session has no requests: it is not "free", it is empty.
  assert.equal(helpers.costAllFree({ points: { requests: 0, free: 0 } }), false)
  assert.equal(helpers.costAllFree({ points: null }), false)
  assert.equal(helpers.costAllFree(null), false)
  // A session whose credits are merely unknown is not free either.
  assert.equal(helpers.costAllFree({ points: { requests: 5, free: 0, unpriced: 5 } }), false)
})

test('money mode never renders nothing for an all-free session', () => {
  // A free-tier session has no money figure by design (¥0.0000 reads as
  // broken). `money` mode must still show the credit reading instead of a
  // blank slot.
  const free = {
    cost: { cny: 0, usd: 0 },
    points: { total: 0, requests: 13, unpriced: 0, free: 13 },
    money: { requests: 0 },
    display: 'points',
    gift: false,
  }
  const nodes = helpers.costAmountNodes(free, setting('money'), t, h, free.cost)
  assert.equal(nodes.length, 1, 'money mode must not be blank for an all-free session')
  assert.equal(nodes[0].props.className, 'dsc-points')
})

test('money mode SPLITS the two billing kinds instead of summing them', () => {
  // A single merged total hides how much of it was real money. In `money` mode
  // the two kinds are shown side by side, and only the credit-derived part can
  // wear 免 — that is the part that cost nothing when the pool is gift-funded.
  const mixed = summary({
    display: 'mixed',
    gift: true,
    money: { requests: 2, cny: 5, usd: 0.75 },
    points: { total: 1000, requests: 40, unpriced: 0, cny: 17.5, usd: 2.62 },
    cost: { cny: 22.5, usd: 3.37 },
  })
  const nodes = splitNodes(helpers.costAmountNodes(mixed, setting('money'), t, h, mixed.cost))
  assert.equal(nodes.length, 3, 'two money readings joined by a separator')
  assert.equal(nodes[0].props.className, 'dsc-money')
  assert.equal(nodes[1].props.className, 'dsc-unit-sep')
  assert.equal(nodes[2].props.className, 'dsc-money')

  const amountOf = (node) => node.children.find((child) => child?.props?.className?.includes('dsc-amount'))?.children[0]
  assert.equal(amountOf(nodes[0]), 'CNY 5.0000', 'the direct spend comes first')
  assert.equal(amountOf(nodes[2]), 'CNY 17.5000', 'then the credit equivalent')

  const badgeOf = (node) => node.children.find((child) => child?.props?.className === 'dsc-gift-badge')
  assert.equal(badgeOf(nodes[0]), undefined, 'real money is never labelled free')
  assert.ok(badgeOf(nodes[2]) !== undefined, 'the gift-funded credits are')
})

test('money mode shows a single reading when only one kind exists', () => {
  const pureCredit = summary({
    display: 'points', gift: true,
    money: { requests: 0, cny: 0, usd: 0 },
    points: { total: 1000, requests: 40, unpriced: 0, cny: 17.5, usd: 2.62 },
    cost: { cny: 17.5, usd: 2.62 },
  })
  const creditOnly = helpers.costAmountNodes(pureCredit, setting('money'), t, h, pureCredit.cost)
  assert.equal(creditOnly.length, 1)
  assert.equal(creditOnly[0].props.className, 'dsc-money')

  const pureMoney = summary({
    display: 'money',
    money: { requests: 12, cny: 5, usd: 0.75 },
    points: { total: 0, requests: 0, unpriced: 0, free: 0, cny: 0, usd: 0 },
    cost: { cny: 5, usd: 0.75 },
  })
  const moneyOnly = helpers.costAmountNodes(pureMoney, setting('money'), t, h, pureMoney.cost)
  assert.equal(moneyOnly.length, 1)
  assert.equal(moneyOnly[0].props.className, 'dsc-money')
})

test('免 is suppressed on the direct-spend reading', () => {
  // §3.7.3 rule 2: real money is never labelled free. In `both` mode the money
  // node is the DIRECT spend, so it carries no badge; the credit half lives in
  // its own node and is not a money reading at all.
  const mixed = summary({
    gift: true,
    display: 'mixed',
    money: { requests: 2, cny: 5, usd: 0.75 },
    points: { total: 1000, requests: 40, unpriced: 0, cny: 17.5, usd: 2.62 },
    cost: { cny: 22.5, usd: 3.37 },
  })
  const nodes = splitNodes(helpers.costAmountNodes(mixed, setting('both'), t, h, mixed.cost))
  const moneyNode = nodes.find((node) => node?.props?.className === 'dsc-money')
  assert.ok(moneyNode !== undefined)
  const badge = moneyNode.children.find((child) => child?.props?.className === 'dsc-gift-badge')
  assert.equal(badge, undefined, 'the direct spend must not be labelled 免')
  const amount = moneyNode.children.find((child) => child?.props?.className?.includes('dsc-amount'))
  assert.equal(amount.children[0], 'CNY 5.0000', 'and it is the direct spend, not the total')
})

test('免 never appears on a credit node', () => {
  const giftPoints = summary({ gift: true })
  const nodes = helpers.costAmountNodes(giftPoints, setting('points'), t, h, giftPoints.cost)
  assert.equal(nodes.length, 1)
  assert.equal(nodes[0].props.className, 'dsc-points')
  for (const node of nodes) {
    const nested = (node.children ?? []).filter((child) => child?.props?.className === 'dsc-gift-badge')
    assert.equal(nested.length, 0, 'the credit node must never carry 免')
  }
})

test('the dock renders the session mix through the unit renderer', () => {
  // The dock used to call `costAmountText(totals.cost)` directly, so credits
  // could never appear in the composer pill no matter what the wire carried.
  const source = readClientSource()
  const dock = source.slice(source.indexOf('function CostDock('), source.indexOf('function costUnitMode('))
  assert.ok(dock.includes('costAmountNodes'), 'the dock must render through the unit helper')
  assert.ok(dock.includes('unitMix'), 'and it must read the session unit mix')
})

test('the cost panel lists credits in their own section', () => {
  const source = readClientSource()
  const panel = source.slice(source.indexOf('function CostPanel('), source.indexOf('function CostDock('))
  assert.ok(panel.includes("t('cost.points')"), 'credits need their own titled section')
  assert.ok(panel.includes('costPointsValue'), 'the section states the credit figure with its unit')
  assert.ok(panel.includes('meta?.xdpool'), 'and the plan/calibration facts beside it')
  // The panel is read-only: no preference actions live here (see cost-ui.test).
  assert.ok(!panel.includes('set-display'))
})

test('the turn footer and detail rows carry credits', () => {
  const source = readClientSource()
  const turn = source.slice(source.indexOf('function CostTurnTail('), source.indexOf('function CostMessageAction('))
  assert.ok(turn.includes('costAmountNodes'), 'the turn footer is unit-aware')
  // `turnCostRows` feeds both the hover card and the detail dialog.
  assert.ok(source.includes("t('cost.points')"), 'the rows state the credit figure')
  assert.ok(source.includes("attempt.unit === 'points'"), 'detail rows price credits on their own branch')
})

test('the settings panel owns the three display modes', () => {
  const source = readClientSource()
  const panel = source.slice(source.indexOf('function Panel('), source.indexOf('function CostPanel('))
  assert.ok(panel.includes("action: 'set-display'"), 'the settings panel must expose the switch')
  for (const mode of ['both', 'money', 'points']) {
    assert.ok(panel.includes(`'${mode}'`), `mode ${mode} must be offered`)
  }
})

test('the dock animates BOTH units through one renderer', () => {
  // One call site now serves money and credits, and it forwards the live
  // "still arriving" flag so both animate together. A separate money-only
  // animation branch used to exist; keeping two branches is how the credit half
  // ended up without any movement.
  const source = readClientSource()
  const dock = source.slice(source.indexOf('function CostDock('), source.indexOf('function costUnitMode('))
  assert.ok(dock.includes('costAmountNodes(sessionSummary'), 'the dock renders through the unit helper')
  assert.ok(/costAmountNodes\(sessionSummary[^)]*animating/u.test(dock), 'and forwards the animation state')
  assert.ok(!dock.includes('CostSmoothAmount'), 'no money-only animation branch remains in the dock')
  assert.ok(!dock.includes('CostRollAmount'), 'no money-only animation branch remains in the dock')
})

test('an all-unpriced session reads unknown, never 0 (A5)', () => {
  // A5: a model with no coefficient must read as unknown. The wire carries
  // `total: 0` for an all-unpriced session (0 is a legitimate number there), so
  // the request counts — not the total — have to decide. Showing `✦ 0.0000`
  // would claim the turn was free, which is the one thing "unknown" must not say.
  const allUnpriced = {
    points: { total: 0, requests: 14, unpriced: 14, free: 0 },
    money: { requests: 0 },
    display: 'points',
    gift: true,
  }
  assert.equal(helpers.costPointsText(allUnpriced, t), 'cost.pointsUnknown')
  const nodes = helpers.costAmountNodes(allUnpriced, setting('points'), t, h, { cny: 0, usd: 0 })
  assert.equal(nodes.length, 1)
  assert.equal(nodes[0].props.className, 'dsc-points')

  // A partially priced session still reports the figure it does know.
  const partial = { ...allUnpriced, points: { total: 0.32, requests: 3, unpriced: 1, free: 0 } }
  assert.equal(helpers.costPointsText(partial, t), '<1')

  // A genuinely zero-cost session (all free-tier models) is still "free".
  const free = { ...allUnpriced, points: { total: 0, requests: 13, unpriced: 0, free: 13 } }
  assert.equal(helpers.costPointsText(free, t), 'cost.pointsFree')
})

test('the inline action row is unit-aware, not money-only', () => {
  // This is the element a real session actually shows: the host supplies a
  // `messageId`, which makes `CostTurnTail` return null and leaves the action
  // row as the only per-turn amount on screen. It rendered money only, so the
  // per-turn credits were invisible even after the footer was fixed.
  const source = readClientSource()
  // Bound the slice at the next module: reading to EOF would include every
  // later `costAmountNodes` call and make the count meaningless.
  const action = source.slice(
    source.indexOf('function CostMessageAction('),
    source.indexOf('function CostPanel('),
  )
  assert.ok(action.includes('costAmountNodes'), 'the inline action row must render through the unit helper')
  assert.ok(
    /costAmountNodes\(summary, setting, t, h, summary\.cost \?\? summary, false\)/u.test(action),
    'and it must pass the turn summary (not a bare amount) with animation inactive',
  )
  // Computed once: two calls would mount two animation instances.
  assert.equal((action.match(/costAmountNodes\(/gu) ?? []).length, 1)
})

test('the dock hover card lists credits beside the money total', () => {
  // Third place a session total appears (pill, hover, panel). The hover listed
  // money only, so a credit session's hover omitted the credits silently.
  const source = readClientSource()
  const dock = source.slice(source.indexOf('function CostDock('), source.indexOf('function costUnitMode('))
  assert.ok(dock.includes('hoverCredits'), 'the hover rows must include a credit row')
  assert.ok(
    /t\('cost\.points'\), h\('span', null, \.\.\.costPointsValue\(view\.unitMix, setting, t\)\)/u.test(dock),
    'and that row must render the credit figure as animatable nodes with its unit',
  )
})

test('the reset cost converts for a USD display too', () => {
  // The panel used to pass `{ cny }` only, so a USD display read `row.usd`
  // (absent) and rendered an em dash instead of the figure.
  const source = readClientSource()
  assert.ok(source.includes('function resetCostRow('), 'the panel needs a two-leg money row')
  assert.ok(
    /resetCostRow\(mix\.points\.cny, info\)/u.test(source),
    'and it must be used for the reset-cost row',
  )
  assert.ok(
    /usd: usdPerCny === null \? null : cny \* usdPerCny/u.test(source),
    'the USD leg is derived from the live FX rate',
  )
})

test('credits render as own-node number + own-node unit, with no icon', () => {
  // The markup contract that makes animation possible: the figure is ONE text
  // node the animation can rewrite; the unit is a sibling it never touches.
  const node = helpers.costPointsNode(
    summary({ points: { total: 269.49, requests: 1, estimated: true } }),
    setting('points'), t, h, false,
  )
  const kids = node.children.filter(Boolean)
  assert.deepEqual(kids.map((child) => child?.props?.className), ['dsc-approx', 'dsc-amount', 'dsc-unit'])
  // The unit is a translated word, not glued to the figure.
  assert.equal(kids[2].children[0], 'cost.pointsUnit')
  assert.ok(!kids[1].children[0].includes('cost.pointsUnit'), 'the number node must not carry the unit')
  // No star icon anywhere in the row.
  assert.ok(!JSON.stringify(node).includes('\u2726'))
  assert.ok(!JSON.stringify(node).includes('dsc-points-icon'))
  // The estimate marker stays in the accessible text: money announces its ≈
  // through the currency string, so hiding this one would make credits look
  // exact to a screen reader.
  const approx = kids[0]
  assert.equal(approx.props['aria-hidden'], undefined, '≈ must not be hidden from assistive tech')
  assert.equal(approx.props.title, 'cost.pointsEstimate', 'and it explains itself on hover')
})

test('credits are whole numbers, and a tiny real cost reads <1', () => {
  // The wire keeps 6 decimals for calibration; only the display rounds.
  assert.equal(helpers.costPointsIntegerText(269.49), '269')
  assert.equal(helpers.costPointsIntegerText(1234.99), '1235')
  assert.equal(helpers.costPointsIntegerText(0), '0')
  // Never a confident 0 for a real-but-tiny cost.
  assert.equal(helpers.costPointsIntegerText(0.32), '<1')
  assert.equal(helpers.costPointsIntegerText(0.5), '1')
  // An unusable number stays an em dash.
  assert.equal(helpers.costPointsIntegerText(null), '\u2014')
})

test('both units animate through the same dispatch', () => {
  // The user-facing requirement: money AND credits support the movement modes.
  // Credits pass `currency: null / decimals: 0` so the money engine emits a
  // bare integer; the dispatch itself is shared, not duplicated.
  // `costSetting()` always supplies the mode; the shared `setting()` helper
  // omits it, so this case states it explicitly.
  const animated = { ...setting('both'), animation: 'smooth' }
  // The helpers take `h` as a parameter, so the returned node is the test's own
  // element shape; the props are what prove the dispatch chose an animated
  // component (a static node would carry `className: 'dsc-amount'` and no value).
  const money = helpers.costMoneyFigure({ cny: 6.1159, usd: 0.9 }, animated, h, true)
  assert.equal(money.tag, helpers.CostSmoothAmount, 'money uses the configured animation')
  assert.equal(money.props.currency, 'CNY')
  assert.equal(money.props.decimals, 4)
  assert.equal(money.props.value, 6.1159)
  assert.equal(money.props.active, true)

  const credits = helpers.costPointsFigure(269.49, animated, h, true)
  assert.equal(credits.tag, helpers.CostSmoothAmount, 'credits use the SAME component')
  assert.equal(credits.props.currency, null, 'no currency symbol on a credit figure')
  assert.equal(credits.props.decimals, 0, 'and no decimals')
  assert.equal(credits.props.value, 269.49, 'the unrounded value drives the interpolation')
  assert.equal(credits.props.active, true, 'and it follows the live turn state')

  // `roll` picks the wheel for both units as well.
  const rolling = { ...setting('both'), animation: 'roll' }
  assert.equal(helpers.costMoneyFigure({ cny: 6.1159, usd: 0.9 }, rolling, h, true).tag, helpers.CostRollAmount)
  assert.equal(helpers.costPointsFigure(269.49, rolling, h, true).tag, helpers.CostRollAmount)

  // `none` falls back to a plain text node for both.
  const none = { ...setting('both'), animation: 'none' }
  assert.equal(helpers.costPointsFigure(269.49, none, h, true).children[0], '269')
  assert.equal(helpers.costMoneyFigure({ cny: 6.1159, usd: 0.9 }, none, h, true).props.className, 'dsc-amount')
})

test('both mode shows the DIRECT spend, not the merged total', () => {
  // The double-count regression: `totals.cost` already includes the converted
  // credits, so printing it beside ✦ counted them twice. In `both`/`points` the
  // money row must be the direct-API spend only.
  const mixed = summary({
    display: 'mixed',
    money: { requests: 2, cny: 3.441454, usd: 0.516 },
    points: { total: 269.49, requests: 5, unpriced: 0, cny: 4.716085, usd: 0.707 },
    cost: { cny: 8.157539, usd: 1.223 },
  })
  const nodes = splitNodes(helpers.costAmountNodes(mixed, setting('both'), t, h, mixed.cost))
  const moneyNode = nodes.find((node) => node?.props?.className === 'dsc-money')
  assert.ok(moneyNode !== undefined)
  const amount = moneyNode.children.find((child) => child?.props?.className?.includes('dsc-amount'))
  assert.ok(amount !== undefined)
  assert.equal(amount.children[0], 'CNY 3.4415', 'the money half is the direct spend')
  assert.ok(!amount.children[0].includes('8.157'), 'never the merged total')

  // `money` mode splits the halves rather than summing them into one number.
  const split = splitNodes(helpers.costAmountNodes(mixed, setting('money'), t, h, mixed.cost))
  const amounts = split
    .filter((node) => node?.props?.className === 'dsc-money')
    .map((node) => node.children.find((child) => child?.props?.className?.includes('dsc-amount'))?.children[0])
  assert.equal(amounts.length, 2, 'two readings, not one sum')
  assert.equal(amounts[0], 'CNY 3.4415', 'direct spend first')
  assert.equal(amounts[1], 'CNY 4.7161', 'then the credit equivalent')
})

test('a pure-credit session still shows its value as the money reading', () => {
  // No direct spend exists, so the money row falls back to the credit
  // equivalent — that is the `免 ¥…` / reset-cost reading.
  const pureCredit = summary({
    display: 'points',
    gift: true,
    money: { requests: 0, cny: 0, usd: 0 },
    points: { total: 269.49, requests: 5, unpriced: 0, cny: 4.716085, usd: 0.707 },
    cost: { cny: 4.716085, usd: 0.707 },
  })
  const nodes = helpers.costAmountNodes(pureCredit, setting('both'), t, h, pureCredit.cost)
  const moneyNode = nodes.find((node) => node?.props?.className === 'dsc-money')
  assert.ok(moneyNode !== undefined, 'the gift money reading must still render')
  const amount = moneyNode.children.find((child) => child?.props?.className?.includes('dsc-amount'))
  assert.equal(amount.children[0], 'CNY 4.7161')
})

test('the amount reading degrades in steps as the dock narrows', () => {
  // Two amounts + a credit count do not fit a narrow dock, and clipping a number
  // is unreadable — so the reading drops parts instead of characters:
  //   wide      ¥7.0645 + 免 ≈¥4.7161 (269 积分)
  //   <=1180px  ¥7.0645 + 免 ≈¥4.7161        (count dropped)
  //   <=900px   ¥11.7806                      (merged total)
  const real = summary({
    display: 'mixed',
    gift: true,
    money: { requests: 422, cny: 7.0645, usd: 1.06 },
    points: { total: 269, requests: 217, unpriced: 0, cny: 4.7161, usd: 0.71, estimated: true },
    cost: { cny: 11.7806, usd: 1.77 },
  })
  const nodes = helpers.costAmountNodes(real, setting('both'), t, h, real.cost)
  // Two sibling variants are rendered; the stylesheet shows exactly one.
  assert.equal(nodes.length, 2, 'both variants are rendered')
  assert.ok(nodes[0].props.className.includes('dsc-figures-split'), 'the split comes first')
  assert.ok(nodes[1].props.className.includes('dsc-figures-total'), 'the merged total second')

  // The count sits inside the credit money node, not directly under the wrapper.
  const findByClass = (node, className, acc = []) => {
    if (node === null || typeof node !== 'object') return acc
    if (node.props?.className === className) acc.push(node)
    for (const child of node.children ?? []) findByClass(child, className, acc)
    return acc
  }
  assert.equal(findByClass(nodes[0], 'dsc-count').length, 1, 'the split carries the credit count')

  // The merged total is direct + converted credits — same dimension, so adding
  // is legitimate here. It never carries 免 (it mixes paid and gift money).
  const totalNode = nodes[1].children.find((n) => n?.props?.className === 'dsc-money')
  const totalAmount = totalNode.children.find((n) => n?.props?.className?.includes('dsc-amount'))
  assert.equal(totalAmount.children[0], 'CNY 11.7806')
  assert.equal(totalNode.children.some((n) => n?.props?.className === 'dsc-gift-badge'), false)

  // A single-amount session has nothing to merge, so no twin is added.
  const onlyDirect = summary({ display: 'money', money: { requests: 3, cny: 1, usd: 0.15 }, points: { total: 0, requests: 0, unpriced: 0, free: 0, cny: 0 }, cost: { cny: 1 } })
  const plainNodes = helpers.costAmountNodes(onlyDirect, setting('both'), t, h, onlyDirect.cost)
  assert.equal(plainNodes.length, 1, 'no split/total pair without both kinds')
  assert.equal(plainNodes[0].props.className, 'dsc-money')
})

test('the stylesheet swaps the variants at the breakpoints', () => {
  const source = readClientSource()
  // Default: split visible, total hidden.
  assert.match(source, /\.dsc-figures-total\{display:none\}/u)
  // <=1180: drop the credit count.
  assert.match(source, /@media \(max-width:1180px\)\{[^@]*?\.dsc-count\{display:none\}/u)
  // <=900: swap to the single merged amount.
  //
  // The overrides MUST be compound selectors. The stylesheet keeps its media
  // queries ABOVE the component rules, and the base `.dsc-figures` rule sets
  // `display:inline-flex` with the SAME specificity as a plain
  // `.dsc-figures-split` — a later single-class rule wins regardless of the
  // media query, so the swap silently did nothing at every width.
  assert.match(source, /@media \(max-width:900px\)\{[^@]*?\.dsc-figures\.dsc-figures-split\{display:none\}/u)
  assert.match(source, /@media \(max-width:900px\)\{[^@]*?\.dsc-figures\.dsc-figures-total\{display:inline-block\}/u)
  // Hiding is what keeps the hidden twin out of the accessibility tree.
  assert.match(source, /\.dsc-figures-total\{display:none\}/u)
})

test('a known-zero money turn renders the free label, never a zero amount', () => {
  const zero = { cny: 0, usd: 0 }
  const nodes = helpers.costAmountNodes(
    { free: 1, requests: 1, incomplete: 0, cost: zero },
    setting('both'),
    t,
    h,
    zero,
  )
  assert.equal(nodes.length, 1)
  assert.equal(nodes[0].props.className, 'dsc-free')
  assert.equal(nodes[0].props['data-unit'], 'free')
  assert.equal(nodes[0].props.title, 'cost.freeHint')
  assert.equal(nodes[0].children[0], 'cost.free')

  // One non-free request in the same summary is enough to keep real money on
  // screen: the label must never hide a figure that exists.
  const mixed = helpers.costAmountNodes(
    { free: 1, requests: 2, incomplete: 0, cost: { cny: 1, usd: 0.14 } },
    setting('both'),
    t,
    h,
    { cny: 1, usd: 0.14 },
  )
  assert.notEqual(mixed[0]?.props?.className, 'dsc-free')

  // A credit lane keeps its own "all free" wording (points.free), not this one.
  const credits = helpers.costAmountNodes(
    { free: 1, requests: 1, incomplete: 0, cost: zero, points: { total: 0, requests: 1, unpriced: 0, free: 1 } },
    setting('both'),
    t,
    h,
    zero,
  )
  assert.notEqual(credits[0]?.props?.className, 'dsc-free')
})

test('a mixed session keeps its money reading when the credit half is all free', () => {
  // Real shape of session-aecf9071: 219 paid deepseek-account requests plus 11
  // xdpool/auto requests that the gateway served from the free lane. The dock
  // collapsed the whole pill to 免费 because `costMoneyNodes` returned [] as
  // soon as the CREDIT half was all free, hiding the real ¥5.16 spend.
  const mixed = {
    cost: { cny: 5.157792, usd: 0.773675 },
    money: { requests: 219, cny: 5.157792, usd: 0.773675 },
    points: { total: 0, requests: 11, unpriced: 0, free: 11, estimated: false, cny: 0, usd: 0 },
    display: 'mixed',
    gift: false,
  }
  const nodes = helpers.costAmountNodes(mixed, setting('both'), t, h, mixed.cost)
  const text = JSON.stringify(nodes)
  assert.ok(!text.includes('cost.pointsFree'), 'a paid session must never read 免费 just because its credits were free')
  assert.ok(text.includes('CNY 5.1578'), `expected the money reading, got ${text.slice(0, 200)}`)
})
