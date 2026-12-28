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
  // Toggle, currency, animation and subagent scope are edited in one place;
  // the cost panel is a read-only statistics view.
  assert.equal((source.match(/set-cost-enabled/g) ?? []).length, 1)
  // Panel select + automatic first-run language default (no settings UI).
  assert.equal((source.match(/set-currency/g) ?? []).length, 2)
  assert.equal((source.match(/set-cost-animation/g) ?? []).length, 1)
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
  assert.ok(!panelSource.includes('set-cost-animation'))
  assert.ok(!panelSource.includes('set-cost-subagents'))
  assert.ok(!panelSource.includes('set-display'))
  assert.ok(panelSource.includes("t('cost.byModel')"))
  assert.ok(panelSource.includes("t('cost.cacheHit')"))
  assert.ok(panelSource.includes("t('cost.inputMiss')"))
  // The animation/currency/subagent rows must stay mounted (only disabled) so
  // toggling the cost switch cannot change the fit-content panel height.
  assert.ok(!/costView\.enabled\s*\?\s*h\(React\.Fragment/u.test(source))
  // Every cost preference row is disabled (not unmounted) when the cost switch
  // is off: animation, display mode, currency and subagent scope.
  assert.equal((source.match(/!costView\.enabled/g) ?? []).length, 4 + 1)
  // The credit display mode is a preference, so it belongs to the settings
  // panel too — never to the read-only cost card.
  assert.equal((source.match(/set-display/g) ?? []).length, 1)
  // Hover subtotal, turn detail and session panel all show the per-bucket cost
  // composition (the peak/off-peak rows come from the same helper).
  assert.equal((source.match(/costCompositionRows\(/g) ?? []).length, 5) // definition + 4 call sites (turn rows, detail, session panel, dock hover)
  assert.ok(source.includes("t('cost.breakdown')"))
  assert.ok(source.includes('summary?.bucketCost'))
  // The amount animation follows the cost projection's turn state, not the
  // stay-awake hold: holding stays true for the 30s release delay.
  assert.ok(source.includes('view.busy'))
  assert.ok(source.includes("else if (view.running !== undefined) animating = view.running !== null"))
  // One renderer for both units; the live "still arriving" flag is forwarded
  // to it instead of being baked into a money-only branch.
  assert.ok(/costAmountNodes\(sessionSummary[^)]*animating/u.test(source))
  // The composer cost pill mirrors the host StatsPills geometry instead of
  // sitting flush against its text (same font, line-height, 1px 8px padding,
  // 6px gap, tertiary label color and hover surface).
  assert.match(source, /\.dsc-pill\{[^}]*font-size:calc\(var\(--dsh-content-font-size-secondary,13px\) - 1px\)/u)
  assert.match(source, /\.dsc-pill \.dsc-trigger\{[^}]*padding:1px 8px/u)
  assert.match(source, /\.dsc-pill \.dsc-trigger\{[^}]*gap:6px/u)
  assert.match(source, /\.dsc-pill \.dsc-trigger\{[^}]*color:var\(--dsw-alias-label-tertiary\)/u)
  // Narrow docks keep the cost value intact by tightening both plugin pills.
  // The stay-awake label ELLIPSIZES there — it is never hidden: hiding it made
  // the feature look broken ("I can see the moon but not the words"), and a
  // previous test asserted `display:none`, which is how the wrong behaviour kept
  // coming back after being fixed.
  // Only the BASE rule is checked here: the extreme media rule legitimately
  // hides it, so a bare `[^}]*` scan would match that one instead.
  const baseLabel = source.match(/\.dsa-label\{[^}]*\}/u)?.[0] ?? ''
  assert.notEqual(baseLabel, '', 'the base label rule must exist')
  assert.doesNotMatch(baseLabel, /display:none/u, 'the base label rule must not hide it')
  // It may only disappear at the EXTREME breakpoint, where the pill keeps the
  // icon alone. "Half a logo" and "half a word" are both worse than nothing.
  assert.doesNotMatch(source, /@media \(max-width:(?:1180|900)px\)\{[^@]*?\.dsa-label\{display:none/u,
    'mid-width breakpoints ellipsize, they do not hide')
  assert.match(source, /@media \(max-width:760px\)\{[^@]*?\.dsa-label\{display:none/u,
    'the extreme breakpoint drops the label and keeps the icon whole')
  // Ellipsis needs all three: a bounded box, clipping, and nowrap.
  assert.match(source, /\.dsa-label\{[^}]*text-overflow:ellipsis/u)
  assert.match(source, /\.dsa-label\{[^}]*overflow:hidden/u)
  assert.match(source, /\.dsa-label\{[^}]*white-space:nowrap/u)
  // A zero-width box cannot draw the ellipsis, so the label keeps a floor (just
  // enough for "…") and a ceiling instead of collapsing under flex pressure.
  // The label yields all the way to zero; the pill floor protects the icon.
  assert.match(source, /\.dsa-label\{[^}]*min-width:0/u)
  assert.match(source, /\.dsa-pill-main\{[^}]*min-width:14px/u, 'the icon must never be clipped in half')
  assert.match(source, /\.dsa-label\{[^}]*max-width:12em/u)
  assert.match(source, /\.dsa-label\{[^}]*flex:1 1 auto/u)
  // The label must not paint over the state dot or the sound-stop button beside
  // it: the row clips its own overflow, and the stop slot keeps its full width
  // (a negative start margin used to push the button into the text).
  assert.match(source, /\.dsa-pill-main\{[^}]*overflow:hidden/u)
  assert.doesNotMatch(source, /\.dsa-pill-slot\{[^}]*margin-inline-start:-/u, 'no negative slot margin')
  assert.match(source, /\.dsa-pill-slot\{[^}]*flex:none/u)
  assert.match(source, /\.dsa-dot\{[^}]*flex:none/u)
  // The ceiling must actually BITE at narrow widths. `7em` (~84px) sat right at
  // the width of "守夜 · 未保持" (~78px), so the text never truncated; the label
  // only ever vanished (display:none) or stayed whole. These caps are below the
  // text width, so the ellipsis is guaranteed.
  assert.match(source, /@media \(max-width:1180px\)\{[^@]*?\.dsa-label\{max-width:5em\}/u)
  assert.match(source, /@media \(max-width:900px\)\{[^@]*?\.dsa-label\{max-width:3\.5em\}/u)
  // The pill itself may shrink, or the row can only overflow instead of yielding.
  assert.match(source, /\.dsa-pill\{[^}]*min-width:0/u)
  assert.match(source, /\.dsa-pill\{[^}]*flex:0 1 auto/u)
  assert.match(source, /@media \(max-width:900px\)\{[\s\S]*?\.dsc-pill \.dsc-trigger\{[^}]*padding-inline:4px/u)
  // The cost pill NEVER shrinks: a clipped currency figure is unreadable, so
  // flex pressure must be absorbed by the optional state label and host pills.
  // The dock-fit states below collapse optional readings and tighten spacing.
  assert.match(source, /\.dsc-pill\{[^}]*flex:0 0 auto/u)
  assert.match(source, /\.dsc-pill\{[^}]*min-width:0/u)
  assert.doesNotMatch(source, /\.dsc-pill\{[^}]*min-width:max-content/u, 'do not pin a hand-computed width')
  assert.doesNotMatch(source, /\.dsc-pill\{[^}]*flex:0 1 auto/u, 'never let the billing figure shrink')
  // The trigger clips, and the figures ellipsize — the host's `.label` recipe.
  assert.match(source, /\.dsc-trigger\{[^}]*min-width:0/u)
  assert.match(source, /\.dsc-trigger\{[^}]*overflow:hidden/u)
  assert.match(source, /\.dsc-figures\{[^}]*text-overflow:ellipsis/u)
  assert.match(source, /\.dsc-figures\{[^}]*overflow:hidden/u)
  assert.match(source, /\.dsc-figures\{[^}]*white-space:nowrap/u)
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
  // Tooltip, turn detail, settings panel, first-run notice and the time-zone
  // picker all use the viewport (body) portal.
  assert.equal((source.match(/inPortal\(/g) ?? []).length, 5)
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

test('the dock keeps every decimal and queues confirmed samples one beat behind', () => {
  // The wheel itself is geared to confirmed cumulative samples. The pure
  // plan builder is exercised in test/cost-roll.test.js; here we guard the
  // component wiring that the zero-dependency suite can still inspect.
  const roll = readFileSync(new URL('../client/src/61-cost-roll.js', import.meta.url), 'utf8')
  const engine = readFileSync(new URL('../client/src/61-cost-roll-engine.js', import.meta.url), 'utf8')
  const smooth = readFileSync(new URL('../client/src/61-cost-smooth.js', import.meta.url), 'utf8')
  assert.ok(roll.includes("const precise = Math.max(0, Math.min(8, Number.isFinite(decimals) ? Math.round(decimals) : 4))"))
  assert.ok(roll.includes('const roundedValue = numeric ? costRollQuantize(value, precise) : null'))
  assert.ok(roll.includes('const exactText = costText(numeric ? value : null, currency, precise)'))
  assert.ok(!/toFixed\(2\)/u.test(roll), 'the dock must not hard-code two decimals')
  assert.ok(engine.includes('// ---- cost roll engine (pure) ----'))
  assert.ok(engine.includes('function costRollBasePlace(delta, precision)'))
  assert.ok(engine.includes('function costRollBuildPlan(from, to, precision, integerLength, duration)'))
  assert.ok(engine.includes('function costRollSample(frames, elapsed)'))
  assert.ok(engine.includes('function costRollSteps(from, to, place)'))
  // The figures pick the configured mode; both units share the same dispatch so
  // credits animate exactly like money.
  assert.ok(source.includes("const animation = setting?.animation"))
  assert.ok(source.includes("animation === 'roll' ? CostRollAmount : CostSmoothAmount"))
  assert.ok(source.includes('h(Animated, {'))
  assert.ok(source.includes('active: active === true'))
  assert.ok(source.includes("t('cost.animationSmooth')"))
  assert.ok(source.includes("t('cost.animationRoll')"))
  assert.ok(source.includes("t('cost.animationNone')"))
  // A new sample is queued, not played immediately. A single queued segment
  // waits for a reserve; after one full interval the lone segment starts by
  // itself so a single-fee turn cannot freeze until the end.
  assert.ok(roll.includes('state.queue.push({ from: state.lastQueuedValue, to: amount, duration, enqueuedAt: now })'))
  assert.ok(roll.includes('if (!force && state.queue.length < 2) return false'))
  assert.ok(roll.includes('enqueuedAt + item.duration'))
  assert.ok(roll.includes('startNext(current, true)'))
  assert.ok(roll.includes('function scheduleLoneTimer(state)'))
  // End-of-turn catch-up skips the queue and is bounded to one second.
  assert.ok(engine.includes('const COST_ROLL_FINAL_MS = 1000'))
  assert.ok(roll.includes('state.finalDeadline = now + COST_ROLL_FINAL_MS'))
  assert.ok(roll.includes('function beginFinal(state, target, now)'))
  assert.ok(roll.includes('state.queue = []'))
  // A queued/older amount can never pull a wheel backwards.
  assert.ok(roll.includes('Math.max(state.displayed, item.from)'))
  assert.ok(roll.includes('Math.max(target, state.finalTarget ?? 0, state.displayed)'))
  // The plan works in relative cells; the component must add the wheel's
  // starting digit or a segment starting at 100 would render as 000.
  assert.ok(roll.includes('const start = costRollDigit(plan.from, place)'))
  // Leading zero columns are collapsed at rest but kept visible through a
  // carry, so 99 -> 100 cannot look like 99 -> 0.
  assert.ok(roll.includes('updateLeading(false)'))
  assert.ok(roll.includes('updateLeading(true)'))
  // Reduced motion and tiny amounts settle on exact full digits.
  assert.ok(roll.includes('if (amount === null || tiny)'))
  assert.ok(roll.includes('settleAt(state, Math.max(amount, state.displayed, state.lastQueuedValue ?? 0))'))
  // App passes the user's configured precision, not a display shortcut.
  assert.match(source, /decimals: setting\.decimals/u)
  // Every cell is a full line tall; clipping a reel would show a half glyph.
  assert.match(source, /\.dsc-roll-digit\{[^}]*height:1\.25em/u)
  // The cell clips its absolute reel; the strip is positioned with `top`
  // rather than transform so the clip is honoured during compositing.
  assert.match(source, /\.dsc-roll-digit\{[^}]*overflow:hidden/u)
  assert.match(source, /\.dsc-roll-cell\{[^}]*height:1\.25em/u)
  assert.match(source, /\.dsc-roll-visual\{[^}]*height:1\.25em/u)
  // Smooth mode is plain text (no reels), chases the confirmed target at the
  // measured rate, never overshoots, and has a one-second settle deadline.
  assert.ok(smooth.includes('function CostSmoothAmount({ value, currency, decimals = 4, active = false })'))
  assert.ok(smooth.includes('state.rate * dt'))
  assert.ok(smooth.includes('gap * Math.min(1, dt * 0.35)'))
  assert.ok(smooth.includes('state.display > state.target'))
  assert.ok(smooth.includes('state.settleDeadline = now + COST_ROLL_FINAL_MS - COST_ROLL_FINAL_GUARD_MS'))
  assert.ok(smooth.includes('state.settling = true'))
  assert.ok(smooth.includes('state.settled = true'))
  assert.ok(smooth.includes('if (state.settled)'))
  assert.ok(smooth.includes("className: 'dsc-smooth-figure'"))
  assert.ok(smooth.includes("className: 'dsc-sr-only'"))
})

test('a known-zero (free / plan) amount is labelled, never drawn as a zero figure', () => {
  // The catalog keeps zero-price models as flagged rules; the client must turn
  // that state into a label. A `¥0.0000` reads as a broken meter, and "unpriced"
  // would be a false statement (the price is known: it is zero).
  assert.ok(source.includes('dsc-free'))
  assert.equal((source.match(/dsc-free/g) ?? []).length >= 1, true)
  assert.ok(source.includes("cost.freeHint"))
  // Three renderers consume the state: the pill/action amount, the turn hover
  // card, and the per-model panel row.
  const uses = source.match(/cost\.free['"]/g) ?? []
  assert.ok(uses.length >= 3, `expected >= 3 free-label renderers, got ${uses.length}`)
  // The state must not override a credit lane's own "all free" wording.
  assert.ok(source.includes('points'))
})
