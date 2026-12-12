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
const FILES = ['60-cost.js', '61-cost-roll-engine.js', '61-cost-roll.js', '61-cost-smooth.js']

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
result.text = costText;`, sandbox)
  return sandbox.result
}

const { roll, smooth, text } = loadAnimationComponents()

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
