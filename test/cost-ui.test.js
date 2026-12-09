import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

import { readClientSource } from './helpers/client-source.js'
import vm from 'node:vm'

import { CURRENCY_CODES, LANGUAGE_CURRENCY } from '../lib/cost/currencies.js'

// The cost UI cannot be rendered in this zero-dependency suite, so these
// assertions guard the two integration points that broke on a real host:
// both settings entry points must expose the cost switch, and every fixed
// popover must escape transformed slot ancestors through a body portal.
const source = readClientSource()

test('all cost preferences live in the stay-awake settings panel only', () => {
  // Toggle, currency and subagent scope are edited in one place; the cost
  // panel is a read-only statistics view.
  assert.equal((source.match(/set-cost-enabled/g) ?? []).length, 1)
  // Panel select + automatic first-run language default (no settings UI).
  assert.equal((source.match(/set-currency/g) ?? []).length, 2)
  assert.equal((source.match(/set-cost-subagents/g) ?? []).length, 1)
  assert.equal((source.match(/t\('cost\.panelHint'\)/g) ?? []).length, 1)
  // The master switch hides cost UI and disables the cost switch in the panel.
  assert.equal((source.match(/t\('cost\.masterHint'\)/g) ?? []).length, 1)
  assert.ok(source.includes('masterEnabled && prefEnabled'))
  assert.ok(source.includes('setting.active'))
  const panelSource = source.slice(source.indexOf('function CostPanel('), source.indexOf('function CostDock('))
  assert.ok(panelSource.includes("refresh-pricing"))
  assert.ok(!panelSource.includes('set-cost-enabled'))
  assert.ok(!panelSource.includes('set-currency'))
  assert.ok(!panelSource.includes('set-cost-subagents'))
  assert.ok(panelSource.includes("t('cost.byModel')"))
  assert.ok(panelSource.includes("t('cost.cacheHit')"))
  assert.ok(panelSource.includes("t('cost.inputMiss')"))
  // The currency/subagent rows must stay mounted (only disabled) so toggling
  // the cost switch cannot change the fit-content panel height.
  assert.ok(!/costView\.enabled\s*\?\s*h\(React\.Fragment/u.test(source))
  assert.equal((source.match(/!costView\.enabled/g) ?? []).length, 3)
  // Hover subtotal, turn detail and session panel all show the per-bucket cost
  // composition (the peak/off-peak rows come from the same helper).
  assert.equal((source.match(/costCompositionRows\(/g) ?? []).length, 5) // definition + 4 call sites (turn rows, detail, session panel, dock hover)
  assert.ok(source.includes("t('cost.breakdown')"))
  assert.ok(source.includes('summary?.bucketCost'))
  // The composer cost pill mirrors the host StatsPills geometry instead of
  // sitting flush against its text (same font, line-height, 1px 8px padding,
  // 6px gap, tertiary label color and hover surface).
  assert.match(source, /\.dsc-pill\{[^}]*font-size:calc\(var\(--dsh-content-font-size-secondary,13px\) - 1px\)/u)
  assert.match(source, /\.dsc-pill \.dsc-trigger\{[^}]*padding:1px 8px/u)
  assert.match(source, /\.dsc-pill \.dsc-trigger\{[^}]*gap:6px/u)
  assert.match(source, /\.dsc-pill \.dsc-trigger\{[^}]*color:var\(--dsw-alias-label-tertiary\)/u)
  // Narrow docks keep the cost value intact: collapse the stay-awake label and
  // tighten both plugin pills before the host activity/usage text truncates.
  assert.match(source, /@media \(max-width:1180px\)\{[\s\S]*?\.dsa-label\{display:none\}/u)
  assert.match(source, /@media \(max-width:900px\)\{[\s\S]*?\.dsc-pill \.dsc-trigger\{[^}]*padding-inline:4px/u)
  // The cost pill is non-shrinking and nowrap: a squeezed dock used to make it
  // overflow its box (extra left whitespace plus overlap with stay-awake).
  assert.match(source, /\.dsc-pill\{[^}]*flex:0 0 auto/u)
  assert.match(source, /\.dsc-pill\{[^}]*min-width:max-content/u)
  assert.match(source, /@media \(max-width:1180px\)\{[\s\S]*?\.dsc-pill\{margin-inline:2px 4px\}/u)
  // The interface-language row carries a globe icon before its label.
  assert.match(source, /\.dsa-row-label\{display:inline-flex;align-items:center;gap:6px/u)
  assert.ok(source.includes("h('span', { className: 'dsa-grow dsa-row-label' }, h(LanguageIcon), t('panel.language'))"))
  assert.ok(source.includes('function LanguageIcon()'))
})

test('fixed popovers render through a react-dom portal with a fallback', () => {
  assert.ok(source.includes("require('react-dom')"))
  assert.ok(source.includes('typeof reactDom.createPortal'))
  assert.ok(source.includes('createPortal(node, target)'))
  // Tooltip, turn detail, settings panel and first-run notice all use the
  // viewport (body) portal.
  assert.equal((source.match(/inPortal\(/g) ?? []).length, 4)
})

test('the per-turn amount lives in the host action row next to the usage display', () => {
  assert.ok(source.includes("conversation.chat.assistant-actions"))
  assert.ok(source.includes("item.messageId === messageId"))
  assert.ok(source.includes('usage.after(slot)'))
  // The old standalone turn-tail line only remains for turns outside the wire
  // window (no closing message id to match the host footer with).
  assert.ok(source.includes("if (typeof summary.messageId === 'string' && summary.messageId !== '') return null"))
  assert.ok(source.includes("className: 'dsc-action'"))
  // The amount is plain text in the action row (no coin icon).
  assert.ok(!source.includes('CoinIcon'))
  assert.ok(!source.includes('dsc-action-icon'))
  // Full wire turns keep the total under `summary.cost`; passing the summary
  // itself made every turn render "—" instead of the amount.
  assert.ok(!source.includes('costAmountText(summary, currency'))
  assert.ok(source.includes('summary.cost ?? summary'))
  // Older host wire has no messageId: fall back to the host's turn wrapper.
  assert.ok(source.includes("closest('[data-turn-tail]')"))
  // The usage search must stop at the owning turn wrapper. Without the
  // boundary, a turn whose footer omits the usage trigger walked up to a later
  // turn's footer and piled several amounts into the newest action row.
  assert.ok(source.includes('const turnRoot = typeof placeholder.closest'))
  assert.ok(source.includes('const boundary = turnRoot === null ? row : turnRoot'))
  assert.ok(source.includes('if (node === boundary) break'))
  assert.ok(source.includes("endInfo.querySelectorAll('.dsc-inline-slot')"))
  // The action row claims its turn so the fallback line hides in the same paint.
  assert.ok(source.includes('inlineCostTurns'))
  assert.ok(source.includes('React.useLayoutEffect(() => {\n        if (!Number.isSafeInteger(turnNumber)'))
})

test('the bundled currency table matches the host catalog and language defaults', () => {
  const codesSource = /const COST_CURRENCY_CODES = \[[^\]]+\]/u.exec(source)[0]
  const codes = vm.runInNewContext(`${codesSource}; COST_CURRENCY_CODES`)
  assert.deepEqual(Array.from(codes), [...CURRENCY_CODES])
  const mapSource = /const COST_LANGUAGE_CURRENCY = \{[\s\S]*?\n    \}/u.exec(source)[0]
  const mapping = vm.runInNewContext(`${mapSource}; COST_LANGUAGE_CURRENCY`)
  assert.deepEqual({ ...mapping }, { ...LANGUAGE_CURRENCY })
})

test('cost triggers toggle their card instead of only reopening it', () => {
  // Three entry points: turn footer, message action row, composer cost pill.
  assert.equal((source.match(/'data-dsc-trigger': 'true'/g) ?? []).length, 3)
  assert.equal((source.match(/setDialog\(\(current\) => \(current === null/g) ?? []).length, 2)
  assert.equal((source.match(/setOpen\(\(current\) => \(current === null/g) ?? []).length, 1)
  // The outside-pointerdown handler ignores the owning trigger, so the click
  // handler owns the close transition (a second click closes, never flashes).
  assert.equal((source.match(/target\.closest\('\[data-dsc-trigger\]'\) === anchorElement/g) ?? []).length, 2)
})

test('dialog rects are read before setState so click cycles open → close → open', () => {
  // React may execute a functional state updater during a later render, when
  // event.currentTarget is already null. Reading it inside the updater made the
  // third click throw and removed the whole cost UI.
  assert.ok(!/set(?:Dialog|Open)\(\(current\) => [^\n]*\bevent\./u.test(source))
  assert.ok(source.includes('const rect = costTriggerRect(event)'))
  assert.ok(source.includes('const rect = dialogRect(event)'))
  assert.ok(source.includes('const rect = costDockRect(costTriggerRect(event))'))
})

test('cost hover cards can be entered and stay open while the pointer is over them', () => {
  assert.match(source, /\.dsc-tip\{[^}]*pointer-events:auto/u, 'the hover card must accept the pointer')
  assert.match(source, /\.dsc-tip\{[^}]*user-select:text/u, 'the hover card text must be selectable')
  assert.match(source, /\.dsc-tip::before\{[^}]*height:4px/u, 'the hit area must bridge the visual gap')
  assert.ok(source.includes('data-side'))
  assert.ok(source.includes("'data-side': rect.above ? 'above' : 'below'"))
  assert.ok(source.includes('function useCostTipHover()'))
  assert.ok(source.includes('COST_TIP_CLOSE_DELAY'))
  // Turn action row, composer pill and the legacy turn-tail fallback all use
  // the same grace timer; three cards receive the keep-open/close handlers.
  assert.equal((source.match(/const tipHover = useCostTipHover\(\)/g) ?? []).length, 3)
  assert.equal((source.match(/onMouseEnter: tipHover\.cancel/g) ?? []).length, 3)
  assert.equal((source.match(/onMouseLeave: tipHover\.scheduleClose/g) ?? []).length, 6)
})

test('the dock keeps every decimal and spins each wheel at its place rate', () => {
  // The wheel is geared to the value, not to the final digit: +100 turns the
  // units wheel ten full revolutions, the tens wheel one, and the hundreds
  // wheel one step. Small deltas therefore spin lower wheels visibly faster.
  const roll = readFileSync(new URL('../client/src/61-cost-roll.js', import.meta.url), 'utf8')
  assert.ok(roll.includes("const precise = Math.max(0, Math.min(8, Number.isFinite(decimals) ? Math.round(decimals) : 4))"))
  assert.ok(roll.includes("const text = numeric ? value.toFixed(precise) : ''"))
  assert.ok(roll.includes('const exactText = costText(numeric ? value : null, currency, precise)'))
  assert.ok(!/toFixed\(2\)/u.test(roll), 'the dock must not hard-code two decimals')
  // Each digit advances by the number of whole steps implied by the value
  // delta in its own decimal place: +100 turns the units wheel ten times, the
  // tens wheel once, and the hundreds wheel one step.
  assert.ok(roll.includes('function costRollSteps(deltaValue, place)'))
  assert.ok(roll.includes('let steps = costRollSteps(targetDelta, places[index])'))
  assert.ok(roll.includes('if (steps === 0 && target !== fromDigit) steps = 1'))
  const stepsSource = /    function costRollSteps\([\s\S]*?\n    \}/u.exec(roll)[0]
  const costRollSteps = vm.runInNewContext(`${stepsSource}; costRollSteps`)
  assert.equal(costRollSteps(100, 0), 100, 'units wheel: 10 revolutions for +100')
  assert.equal(costRollSteps(100, 1), 10, 'tens wheel: 1 revolution for +100')
  assert.equal(costRollSteps(100, 2), 1, 'hundreds wheel: 1 step for +100')
  assert.equal(costRollSteps(26, 1), 2, 'tens wheel uses floor carries for +26')
  assert.equal(costRollSteps(0.01, -4), 100, 'ten-thousandths wheel: 10 revolutions for +0.01')
  assert.equal(costRollSteps(0.001, -4), 10, 'ten-thousandths wheel: 1 revolution for +0.001')
  assert.equal(costRollSteps(0.001, -3), 1, 'thousandths wheel: 1 step for +0.001')
  const rangeSource = /    function costRollInRange\([\s\S]*?\n    \}/u.exec(roll)[0]
  const costRollInRange = vm.runInNewContext(`${rangeSource}; costRollInRange`)
  assert.equal(costRollInRange(100, 2), true, '+100 includes the hundreds wheel')
  assert.equal(costRollInRange(100, 0), true, '+100 includes the units wheel')
  assert.equal(costRollInRange(100, -1), false, '+100 must not spin lower decimal wheels')
  assert.equal(costRollInRange(0.01, -2), true, '+0.01 includes the hundredths wheel')
  assert.equal(costRollInRange(0.01, -4), true, '+0.01 includes the ten-thousandths wheel')
  assert.equal(costRollInRange(0.01, -1), false, '+0.01 must not spin the tenths wheel')
  // A full lower-wheel revolution triggers exactly one carry cell above.
  // +26 therefore moves the tens wheel twice: at units steps 10 and 20.
  assert.ok(roll.includes('function costRollCarryFrames'))
  const carrySource = /    function costRollCarryFrames\([\s\S]*?\n    \}/u.exec(roll)[0]
  const costRollCarryFrames = vm.runInNewContext(`${carrySource}; costRollCarryFrames`)
  assert.equal(JSON.stringify(costRollCarryFrames(0, 2, 100, 10, 0)), JSON.stringify([
    { t: 0, pos: 0 },
    { t: 100, pos: 0 },
    { t: 110, pos: 1 },
    { t: 200, pos: 1 },
    { t: 210, pos: 2 },
  ]))
  assert.ok(roll.includes('function costRollSample'))
  assert.ok(roll.includes('const baseCell = duration / basePlan.steps'))
  assert.ok(roll.includes('let interval = 10 * baseCell'))
  assert.ok(roll.includes('costRollCarryFrames(plan.from, plan.steps, interval, moveDuration, offset)'))
  assert.ok(roll.includes('interval *= 10'))
  // +26: units runs the full segment; tens carries at steps 10 and 20 and stops.
  assert.ok(costRollSteps(26, 0) === 26)
  assert.ok(costRollSteps(26, 1) === 2)
  // Playback is one confirmed sample behind. The first sample is held until
  // the next one establishes its duration; the final amount skips the queue.
  assert.ok(roll.includes('if (history.length < 3) return'))
  assert.ok(roll.includes('const targetSample = history[history.length - 2]'))
  assert.ok(roll.includes('const previousSample = history[history.length - 3]'))
  assert.ok(roll.includes('animateTo(targetSample.value, sampleDuration(targetSample.at - previousSample.at), false)'))
  assert.ok(roll.includes('const COST_ROLL_FINAL_MS = 1000'))
  // A later lower sample must never reverse a wheel that is already turning
  // upwards; cost is monotonic while the hold is active.
  assert.ok(roll.includes('Never animate (or snap) a'))
  assert.ok(roll.includes('wheel backwards just because a later sample'))
  assert.ok(roll.includes('Math.abs(value - target) <= 1e-12'))
  assert.ok(roll.includes('animateTo(value, COST_ROLL_FINAL_MS, true)'))
  assert.ok(roll.includes('if (!numeric || reduced)'))
  assert.ok(roll.includes('settleDigits()'))
  assert.ok(roll.includes('sampleHistoryRef.current = []'))
  assert.ok(roll.includes('const hasHistory = sampleHistoryRef.current.length > 0'))
  // A multi-revolution wheel has to wrap inside its eleven-cell strip.
  assert.ok(roll.includes('const wrapped = ((coordinate % 10) + 10) % 10'))
  // App passes the user's configured precision, not a display shortcut.
  assert.match(source, /decimals: setting\.decimals/u)
  // Every cell is a full line tall; clipping a reel would show a half glyph.
  assert.match(source, /\.dsc-roll-digit\{[^}]*height:1\.25em/u)
  // The cell clips its absolute reel; the reel is positioned with `top`
  // rather than transform so the clip is honoured during compositing.
  assert.match(source, /\.dsc-roll-digit\{[^}]*overflow:hidden/u)
  assert.match(source, /\.dsc-roll-cell\{[^}]*height:1\.25em/u)
  assert.match(source, /\.dsc-roll-visual\{[^}]*height:1\.25em/u)
})
