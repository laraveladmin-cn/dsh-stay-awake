import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const BUNDLE = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

/**
 * Render the main settings panel out of the shipped bundle with a fake React.
 * The first `useState` is `useStore`'s snapshot; every later state is local to
 * the panel and can keep its initial value because no effect runs.
 */
function renderPanel(status, { language = 'en' } = {}) {
  const calls = []
  let first = true
  const snapshot = { open: true, support: false, sounds: false, status, failures: 0, notice: null, localeRevision: 0 }
  const React = {
    createElement(type, props, ...children) {
      const input = { ...(props ?? {}), children }
      return typeof type === 'function' ? type(input) : { type, props: input }
    },
    Fragment: 'fragment',
    useState: (value) => {
      if (first) {
        first = false
        return [snapshot, () => {}]
      }
      return [typeof value === 'function' ? value() : value, () => {}]
    },
    useEffect: () => {},
    useLayoutEffect: () => {},
    useRef: (value) => ({ current: value }),
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
    useSyncExternalStore: (_store, get) => get(),
  }
  const requireModule = (name) => (name === 'react' ? React : undefined)
  const fetch = async (_url, init) => {
    if (typeof init?.body === 'string') calls.push(JSON.parse(init.body))
    return { ok: true, status: 200, json: async () => status }
  }
  let plugin = null
  const context = {
    window: { __ModuleLoader__: { load: (meta) => { plugin = meta.factory(requireModule) } } },
    require: requireModule,
    fetch,
    console,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
  }
  context.globalThis = context
  vm.runInNewContext(BUNDLE, context)
  let overlay = null
  plugin.apply({
    effect: () => () => {},
    locale: { getLocale: () => ({ active: language }), subscribe: () => () => {} },
    slots: {
      inject: (_name, register) => register(),
      register: (config, Component) => {
        if (config.name === 'shell.overlay') overlay = Component
        return () => {}
      },
    },
  })
  assert.ok(overlay !== null, 'the panel slot must be registered')
  return { tree: overlay({}), calls }
}

function textOf(node) {
  if (node === null || node === undefined || node === false || node === true) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  return textOf(node.props?.children)
}

function walk(node, visit) {
  if (node === null || node === undefined || typeof node !== 'object') return
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit)
    return
  }
  if (node.type !== undefined) visit(node)
  const children = node.props?.children
  if (Array.isArray(children)) {
    for (const child of children) walk(child, visit)
  } else if (children !== undefined) {
    walk(children, visit)
  }
}

function findButtons(tree) {
  const buttons = []
  walk(tree, (node) => {
    if (node.type === 'button') buttons.push(node)
  })
  return buttons
}

function button(tree, label) {
  const match = findButtons(tree).find((node) => textOf(node) === label)
  assert.ok(match !== undefined, `missing button "${label}"`)
  return match
}

function baseStatus(overrides = {}) {
  return {
    protocol: 13,
    version: '0.23.1',
    enabled: true,
    state: 'idle',
    holding: false,
    scope: 'system',
    sources: { agents: 0, maintenance: 0, jobs: 0 },
    counts: { agents: 0, maintenance: 0, jobs: 0 },
    backend: 'caffeinate',
    sound: true,
    autoResume: true,
    language: 'en',
    manualUntil: null,
    manualForever: false,
    ...overrides,
  }
}

function rowValue(tree, key) {
  const keys = []
  const values = []
  walk(tree, (node) => {
    if (node.type === 'dt') keys.push(textOf(node))
    if (node.type === 'dd') values.push(textOf(node))
  })
  const index = keys.indexOf(key)
  assert.ok(index >= 0, `missing status row "${key}"`)
  return values[index]
}

test('the hold section offers 30 min, 2 h, 4 h, 8 h and always', () => {
  const { tree } = renderPanel(baseStatus())
  const labels = findButtons(tree).map(textOf)
  for (const label of ['30 min', '2 h', '4 h', '8 h', 'Always']) {
    assert.ok(labels.includes(label), `the hold section must offer ${label}`)
  }
  assert.ok(labels.includes('Cancel'), 'cancel stays mounted so the button row never wraps or resizes')
  assert.equal(button(tree, 'Cancel').props.disabled, true, 'cancel is disabled while no manual hold is active')
  assert.equal(button(tree, 'Always').props.disabled, false)
})

test('the Chinese panel labels the new holds', () => {
  const { tree } = renderPanel(baseStatus({ language: 'zh' }), { language: 'zh' })
  const labels = findButtons(tree).map(textOf)
  for (const label of ['30 分钟', '2 小时', '4 小时', '8 小时', '一直保持']) {
    assert.ok(labels.includes(label), `the zh hold section must offer ${label}`)
  }
})

test('an always hold shows its status and can be cancelled', () => {
  const { tree } = renderPanel(baseStatus({ state: 'holding', holding: true, manualForever: true }))
  assert.equal(rowValue(tree, 'Hold for'), 'Always')
  assert.equal(button(tree, 'Cancel').props.disabled, false)
})

test('an active timed hold still shows its countdown and cancel action', () => {
  const { tree } = renderPanel(baseStatus({
    state: 'holding',
    holding: true,
    manualUntil: Date.now() + 4 * 3_600_000,
  }))
  assert.match(rowValue(tree, 'Hold for'), /^left (?:04:00:00|03:59:\d{2})$/u)
  assert.equal(button(tree, 'Cancel').props.disabled, false)
  assert.equal(findButtons(tree).filter((node) => textOf(node) === 'Cancel').length, 1)
})

test('hold and cancel state changes keep the status grid and buttons identical', () => {
  const rowKeys = (tree) => {
    const keys = []
    walk(tree, (node) => {
      if (node.type === 'dt') keys.push(textOf(node))
    })
    return keys
  }
  const buttonLabels = (tree) => findButtons(tree).map(textOf)
  const idle = renderPanel(baseStatus())
  const timed = renderPanel(baseStatus({
    state: 'holding',
    holding: true,
    since: Date.now() - 1000,
    manualUntil: Date.now() + 30 * 60_000,
  }))
  const forever = renderPanel(baseStatus({
    state: 'holding',
    holding: true,
    since: Date.now() - 1000,
    manualForever: true,
  }))

  for (const state of [timed, forever]) {
    assert.deepEqual(rowKeys(state.tree), rowKeys(idle.tree), 'the status grid must keep the same rows')
    assert.deepEqual(buttonLabels(state.tree), buttonLabels(idle.tree), 'the button row must keep the same buttons')
  }
  assert.equal(rowValue(idle.tree, 'Held for'), 'none')
  assert.equal(rowValue(idle.tree, 'Hold for'), 'none')
  assert.equal(button(idle.tree, 'Cancel').props.disabled, true)
  assert.equal(button(forever.tree, 'Cancel').props.disabled, false)
})

test('the ResizeObserver repositions synchronously instead of waiting a frame', () => {
  const panelSource = readFileSync(new URL('../client/src/50-panel.js', import.meta.url), 'utf8')
  assert.match(
    panelSource,
    /new globalThis\.ResizeObserver\(\(\) => placePanel\(panel\)\)/u,
    'deferring through requestAnimationFrame paints one frame at the stale position',
  )
})

test('the hold buttons send the matching action bodies', async () => {
  const { tree, calls } = renderPanel(baseStatus())
  for (const [label, expected] of [
    ['30 min', { action: 'hold', minutes: 30 }],
    ['2 h', { action: 'hold', minutes: 120 }],
    ['4 h', { action: 'hold', minutes: 240 }],
    ['8 h', { action: 'hold', minutes: 480 }],
    ['Always', { action: 'hold-forever' }],
  ]) {
    await button(tree, label).props.onClick()
    assert.deepEqual(calls.at(-1), expected, `${label} must post its own hold`)
  }

  const held = renderPanel(baseStatus({ state: 'holding', holding: true, manualForever: true }))
  await button(held.tree, 'Cancel').props.onClick()
  assert.deepEqual(held.calls.at(-1), { action: 'cancel-hold' })
})

test('hold controls are disabled for a disabled plugin or a stale host', () => {
  const disabled = renderPanel(baseStatus({ enabled: false }))
  for (const label of ['30 min', '2 h', '4 h', '8 h', 'Always']) {
    assert.equal(button(disabled.tree, label).props.disabled, true, `${label} must be disabled when the plugin is off`)
  }
  assert.equal(button(disabled.tree, 'Cancel').props.disabled, true)

  const stale = renderPanel(baseStatus({ protocol: 12 }))
  for (const label of ['30 min', '2 h', '4 h', '8 h', 'Always']) {
    assert.equal(button(stale.tree, label).props.disabled, true, `${label} must be disabled against an un-restarted host`)
  }
  const staleForever = renderPanel(baseStatus({ protocol: 12, manualForever: true, holding: true, state: 'holding' }))
  assert.equal(button(staleForever.tree, 'Cancel').props.disabled, true)
})
