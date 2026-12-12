import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

/**
 * The amount animations are shared by both units. Credits reuse them with
 * `currency: null, decimals: 0`, which must yield a bare integer — no currency
 * symbol, no decimal point — while the money figures keep both.
 *
 * These modules are concatenated into one browser module body, so they are
 * evaluated together here with a minimal React stand-in. This is the only place
 * that exercises the REAL roll/smooth components against credit arguments.
 */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const FILES = ['60-cost.js', '61-cost-roll-engine.js', '61-cost-roll.js', '61-cost-smooth.js', '63-cost-units.js']

function loadAnimationComponents() {
  const body = 'const h = React.createElement\n'
    + FILES.map((name) => readFileSync(join(ROOT, 'client', 'src', name), 'utf8')).join('\n')
  const sandbox = {
    React: {
      createElement: (type, props, ...children) => (typeof type === 'function'
        ? type({ ...(props ?? {}), children })
        : { type, props: props ?? {}, children }),
      Fragment: 'fragment',
      useState: (value) => [typeof value === 'function' ? value() : value, () => {}],
      useEffect: () => {},
      useLayoutEffect: () => {},
      useRef: () => ({ current: null }),
      useMemo: (fn) => fn(),
      useCallback: (fn) => fn,
      useSyncExternalStore: (_store, get) => get(),
    },
    Intl, Number, Math, Array, Object, String, JSON, Date, console,
    requestAnimationFrame: undefined,
    cancelAnimationFrame: undefined,
    result: {},
  }
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(`${body}
result.roll = CostRollAmount;
result.smooth = CostSmoothAmount;
result.text = costText;
result.amountNodes = costAmountNodes;
result.pointsValue = costPointsValue;`, sandbox)
  return sandbox.result
}

const { roll, smooth, text, amountNodes, pointsValue } = loadAnimationComponents()

/** A createElement stand-in that keeps tag/props/children for inspection. */
const h = (tag, props, ...children) => ({ tag, props: props ?? {}, children })

/** Every text run in a rendered tree, concatenated. */
function flatText(node) {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string') return node
  return (node.children ?? []).map(flatText).join('')
}

/** Every className in a rendered tree. */
function classesOf(node, acc = []) {
  if (node === null || typeof node !== 'object') return acc
  if (node.props?.className) acc.push(node.props.className)
  for (const child of node.children ?? []) classesOf(child, acc)
  return acc
}

test('costText is the shared formatter both units go through', () => {
  assert.equal(text(269.49, null, 0), '269', 'a credit figure carries no symbol and no decimals')
  assert.equal(text(6.1159, 'CNY', 4), '\u00a56.1159', 'money keeps symbol + decimals')
  assert.equal(text(6.1159, 'USD', 4), '$6.1159')
  // A real-but-tiny credit cost is never flattened to a confident 0.
  assert.equal(text(0.32, null, 0), '<1')
})

test('the roll animation renders a bare integer for credits', () => {
  const node = roll({ value: 269.49, currency: null, decimals: 0, active: true })
  const rendered = flatText(node)
  assert.equal(rendered, '269')
  assert.ok(!rendered.includes('.'), 'no decimal point')
  assert.ok(!/\u00a5|\$/u.test(rendered), 'no currency symbol')
  const classes = classesOf(node)
  assert.ok(classes.includes('dsc-amount dsc-roll-amount'), 'it really is the wheel')
  assert.ok(classes.includes('dsc-sr-only'), 'and the accessible text is present')
})

test('the smooth animation renders a bare integer for credits', () => {
  const node = smooth({ value: 269.49, currency: null, decimals: 0, active: true })
  const rendered = flatText(node)
  assert.equal(rendered, '269')
  assert.ok(!rendered.includes('.'))
  assert.ok(!/\u00a5|\$/u.test(rendered))
  assert.ok(classesOf(node).includes('dsc-amount dsc-smooth-amount'))
})

test('money keeps its symbol and decimals under both animations', () => {
  for (const [name, component] of [['roll', roll], ['smooth', smooth]]) {
    const node = component({ value: 6.1159, currency: 'CNY', decimals: 4, active: true })
    const rendered = flatText(node)
    assert.equal(rendered, '\u00a56.1159', `${name} must keep the CNY symbol and 4 decimals`)
  }
})

test('credits animate from a fractional wire value without showing it', () => {
  // The wire keeps six decimals for calibration; only the display rounds.
  for (const component of [roll, smooth]) {
    const node = component({ value: 1234.99, currency: null, decimals: 0, active: true })
    assert.equal(flatText(node), '1235', 'rounded at display time, not truncated')
  }
})

test('every plotted value is an animated node, never static text', () => {
  // The user-visible rule: whatever number the cost UI prints — direct spend,
  // converted credits, the credit count, a hover row — moves with the
  // configured animation. A static figure next to an animated one reads as a
  // frozen value. `none` is the one mode that prints text, by design.
  const real = {
    points: { total: 269, requests: 217, unpriced: 0, free: 0, estimated: true, cny: 4.7161 },
    money: { requests: 422, cny: 7.0645 },
    cost: { cny: 11.7806 },
    display: 'mixed',
    gift: true,
  }
  const t = (key) => ({ 'cost.gift': '免', 'cost.pointsUnit': '积分' }[key] ?? key)
  const animatedClasses = ['dsc-smooth-amount', 'dsc-roll-amount']

  // `costMoneyFigure`/`costPointsFigure` emit `h(Animated, {...})`, so the test's
  // own `h` leaves the component FUNCTION as the tag — that is the signal that
  // the figure is animated. A real React render would expand it into
  // `.dsc-smooth-amount` / `.dsc-roll-amount`, which are checked too.
  const countAnimated = (root) => {
    let n = 0
    const walk = (node) => {
      if (node === null || typeof node !== 'object') return
      if (typeof node.tag === 'function') { n += 1; return }
      const className = typeof node.props?.className === 'string' ? node.props.className : ''
      if (animatedClasses.some((c) => className.includes(c))) n += 1
      for (const child of node.children ?? []) walk(child)
    }
    walk(root)
    return n
  }
  const staticNumericText = (root) => {
    const out = []
    const walk = (node) => {
      if (node === null || typeof node !== 'object') return
      const className = typeof node.props?.className === 'string' ? node.props.className : ''
      if (className === 'dsc-amount') {
        for (const child of node.children ?? []) {
          if (typeof child === 'string' && /\d/u.test(child)) out.push(child)
        }
      }
      for (const child of node.children ?? []) walk(child)
    }
    walk(root)
    return out
  }
  const tree = (nodes) => ({ props: {}, children: nodes })

  for (const mode of ['both', 'money', 'points']) {
    const setting = { display: mode, currency: 'CNY', decimals: 4, animation: 'smooth' }
    const rendered = tree(amountNodes(real, setting, t, h, real.cost, true))
    assert.ok(countAnimated(rendered) > 0, `${mode}: at least one animated figure`)
    assert.deepEqual(staticNumericText(rendered), [], `${mode}: no static numeric text under smooth`)

    // The credit count annotation is a value too.
    const counts = []
    const walkCount = (node) => {
      if (node === null || typeof node !== 'object') return
      if (node.props?.className === 'dsc-count') counts.push(node)
      for (const child of node.children ?? []) walkCount(child)
    }
    walkCount(rendered)
    if (counts.length > 0) assert.ok(countAnimated(counts[0]) > 0, `${mode}: the credit count animates`)

    // `roll` picks the wheel for the same figures.
    const rolling = { ...setting, animation: 'roll' }
    const rolled = tree(amountNodes(real, rolling, t, h, real.cost, true))
    assert.ok(countAnimated(rolled) > 0, `${mode}: roll renders animated figures`)
    assert.deepEqual(staticNumericText(rolled), [], `${mode}: roll leaves no static numeric text`)

    // `none` is the only mode that prints text, and it prints all of them.
    const off = { ...setting, animation: 'none' }
    const plain = tree(amountNodes(real, off, t, h, real.cost, true))
    assert.equal(countAnimated(plain), 0, `${mode}: none renders no animation`)
    assert.ok(staticNumericText(plain).length > 0, `${mode}: none still prints the values`)
  }

  // Hover rows go through the same figures.
  const rowSetting = { display: 'both', currency: 'CNY', decimals: 3, animation: 'smooth' }
  const hoverFigures = pointsValue(real, rowSetting, t)
  assert.ok(countAnimated(tree(hoverFigures)) > 0, 'a hover credit row animates its figure')
})
