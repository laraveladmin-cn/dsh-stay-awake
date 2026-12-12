import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { readdirSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { MODULES } from '../scripts/build-client.mjs'
import { CLIENT_MODULES } from './helpers/client-source.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const MAX_LINES = 800

function walk(directory) {
  const out = []
  for (const entry of readdirSync(directory)) {
    const absolute = join(directory, entry)
    const info = statSync(absolute)
    if (info.isDirectory()) {
      if (entry === 'node_modules' || entry.startsWith('.git')) continue
      out.push(...walk(absolute))
    } else if (/\.(?:js|mjs)$/u.test(entry)) {
      out.push(absolute)
    }
  }
  return out
}

test('hand-written code files stay below 800 lines', () => {
  // Generated files are exempt: they are rebuilt from i18n/*.json, and their
  // size is a property of the translation catalog, not of hand-written code.
  const GENERATED = new Set([
    join(ROOT, 'client', 'src', '01-i18n.js'),
    join(ROOT, 'client.js'),
  ])
  const files = [
    join(ROOT, 'index.js'),
    ...walk(join(ROOT, 'client', 'src')),
    ...walk(join(ROOT, 'lib')),
    ...walk(join(ROOT, 'scripts')),
    ...walk(join(ROOT, 'test')),
    join(ROOT, 'client.js'),
  ].filter((file) => !GENERATED.has(file))
  const tooLong = []
  for (const file of files) {
    const lines = readFileSync(file, 'utf8').split('\n').length
    if (lines > MAX_LINES) tooLong.push(`${relative(ROOT, file)} (${lines})`)
  }
  assert.deepEqual(tooLong, [], `files over ${MAX_LINES} lines`)
})

test('the browser client build is reproducible from client/src', () => {
  execFileSync(process.execPath, [join(ROOT, 'scripts', 'build-client.mjs'), '--check'], { stdio: 'pipe' })
  assert.deepEqual(CLIENT_MODULES, MODULES, 'test helper and build script must use the same module order')
})

test('the generated browser bundle loads as a DSH client module', () => {
  const React = {
    createElement: () => null,
    Fragment: 'fragment',
    useState: (value) => [value, () => {}],
    useEffect: () => {},
    useLayoutEffect: () => {},
    useRef: () => ({ current: null }),
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
    useSyncExternalStore: (_store, get) => get(),
  }
  const requireModule = (name) => name === 'react' ? React : undefined
  let plugin = null
  const context = {
    window: { __ModuleLoader__: { load: (meta) => { plugin = meta.factory(requireModule) } } },
    require: requireModule,
    console,
  }
  context.globalThis = context
  vm.runInNewContext(readFileSync(join(ROOT, 'client.js'), 'utf8'), context)
  assert.equal(typeof plugin?.apply, 'function')
  assert.equal(Array.from(plugin.inject).join(','), 'slots,locale')
})

test('cost and stay-awake slot components can execute against a host projection', () => {
  // The bundle-level smoke test only proves that the module loads. When the
  // client sources were split, `const COST_KEY` was left behind in the old
  // bundled file; every cost component then threw a ReferenceError at render
  // time while the bundle itself still loaded, so this executes the registered
  // slots with a fake React and a projection.
  const React = {
    createElement(type, props, ...children) {
      const input = { ...(props ?? {}), children }
      return typeof type === 'function' ? type(input) : { type, props: input }
    },
    Fragment: 'fragment',
    useState: (value) => [typeof value === 'function' ? value() : value, () => {}],
    useEffect: () => {},
    useLayoutEffect: () => {},
    useRef: () => ({ current: null }),
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
    useSyncExternalStore: (_store, get) => get(),
  }
  const requireModule = (name) => name === 'react' ? React : undefined
  let plugin = null
  const context = {
    window: { __ModuleLoader__: { load: (meta) => { plugin = meta.factory(requireModule) } } },
    require: requireModule,
    console,
  }
  context.globalThis = context
  vm.runInNewContext(readFileSync(join(ROOT, 'client.js'), 'utf8'), context)

  const registrations = []
  plugin.apply({
    effect: () => () => {},
    locale: { getLocale: () => ({ active: 'en' }), subscribe: () => () => {} },
    slots: {
      inject: (_name, register) => register(),
      register: (config, Component) => { registrations.push({ config, Component }); return () => {} },
    },
  })
  const view = {
    turns: [{
      turn: 1,
      messageId: 'message-1',
      cost: { cny: 1.25, usd: 0.18 },
      selfCost: { cny: 1.1, usd: 0.16 },
      subCost: { cny: 0.15, usd: 0.02 },
      tokens: { miss: 10, hit: 20, write: 0, out: 5 },
      bucketCost: {
        cny: { miss: 0.1, hit: 0.2, write: 0, out: 0.3 },
        usd: { miss: 0.01, hit: 0.02, write: 0, out: 0.03 },
      },
      converted: { cny: true, usd: true },
      peak: { cny: 0, usd: 0, requests: 0 },
      offpeak: { cny: 0, usd: 0, requests: 0 },
    }],
    totals: {
      cost: { cny: 1.25, usd: 0.18 },
      selfCost: { cny: 1.1, usd: 0.16 },
      subCost: { cny: 0.15, usd: 0.02 },
      turns: 1,
      requests: 1,
      bucketCost: {
        cny: { miss: 0.1, hit: 0.2, write: 0, out: 0.3 },
        usd: { miss: 0.01, hit: 0.02, write: 0, out: 0.03 },
      },
    },
  }
  const useProjection = () => view
  for (const { config, Component } of registrations) {
    const props = config.id === 'stay-awake-cost'
      ? { messageId: 'message-1', turn: 1, sessionId: 'session-1', useProjection }
      : config.id === 'cost'
        ? { sessionId: 'session-1', useProjection }
        : {}
    assert.doesNotThrow(() => Component(props), `${config.name}:${config.id}`)
  }
})

test('the client protocol gate reports a host that was not reloaded', () => {
  // Requirement §8: the credit display changed the HOST wire, so the protocol
  // had to move (9 → 10). The client compares its own constant with the host's
  // and turns the mismatch into `panel.staleHost` — without the bump an
  // un-reloaded host produced a silently credit-less UI with no hint at all.
  const clientSource = readFileSync(join(ROOT, 'client', 'src', '00-entry.js'), 'utf8')
  const panelSource = readFileSync(join(ROOT, 'client', 'src', '50-panel.js'), 'utf8')
  const serverSource = readFileSync(join(ROOT, 'lib', 'server.js'), 'utf8')
  const source = clientSource + panelSource
  // The invariant that matters is the MATCH, not a pinned number: the two halves
  // ship together, and a mismatch is what produces the stale-host warning.
  const clientProtocol = Number(/const PROTOCOL = (\d+)/u.exec(clientSource)?.[1])
  const serverProtocol = Number(/protocol: (\d+)/u.exec(serverSource)?.[1])
  assert.ok(Number.isSafeInteger(clientProtocol), 'the client must declare its protocol')
  assert.ok(Number.isSafeInteger(serverProtocol), 'the host payload must declare its protocol')
  assert.equal(clientProtocol, serverProtocol, 'client and host must agree on the protocol')
  // The gate itself: a mismatch (either direction) must surface the warning.
  assert.ok(
    /status\.protocol !== PROTOCOL/u.test(source),
    'the panel must compare the host protocol against the client constant',
  )
  const bundle = readFileSync(join(ROOT, 'client.js'), 'utf8')
  assert.ok(bundle.includes('10'), 'the built bundle carries the protocol')
})

test('the client build stamp matches the package version', () => {
  // `data-dsa-build` is the only way to tell "the host did not reload
  // client.js" apart from "the fix did nothing" — both look identical on
  // screen. A hand-maintained constant drifted (it said 0.18.8 while the
  // package said 0.19.0), so the build script derives it from package.json
  // and this test pins the result.
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
  const bundle = readFileSync(join(ROOT, 'client.js'), 'utf8')
  const source = readFileSync(join(ROOT, 'client', 'src', '00-entry.js'), 'utf8')
  assert.match(source, /const CLIENT_BUILD = '[^']*'/u, 'the stamp placeholder must stay greppable')
  assert.ok(bundle.includes(`"${pkg.version}"`), `client.js must carry the package version ${pkg.version}`)
  // Every released version string in the bundle must be the current one.
  for (const stale of bundle.match(/0\.(?:1[0-8]|[0-9])\.[0-9]+/gu) ?? []) {
    if (stale === pkg.version) continue
    assert.fail(`client.js still references the old build ${stale}`)
  }
})

test('the shipped bundle renders credits and 免 from a real projection view', () => {
  // The smoke test above feeds a MONEY-ONLY view, so it can never prove that
  // credits render: every credit field was absent and the components happily
  // produced money-only output. This drives the real bundle with the wire shape
  // `buildView()` actually emits for an xdpool session.
  const created = []
  const React = {
    createElement(type, props, ...children) {
      const input = { ...(props ?? {}), children }
      const node = typeof type === 'function' ? type(input) : { type, props: input }
      created.push({ type: typeof type === 'string' ? type : 'component', props: input, node })
      return node
    },
    Fragment: 'fragment',
    useState: (value) => [typeof value === 'function' ? value() : value, () => {}],
    useEffect: () => {},
    useLayoutEffect: () => {},
    useRef: () => ({ current: null }),
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
    useSyncExternalStore: (_store, get) => get(),
  }
  const requireModule = (name) => name === 'react' ? React : undefined
  let plugin = null
  const context = {
    window: { __ModuleLoader__: { load: (meta) => { plugin = meta.factory(requireModule) } } },
    require: requireModule,
    console,
  }
  context.globalThis = context
  vm.runInNewContext(readFileSync(join(ROOT, 'client.js'), 'utf8'), context)

  const registrations = []
  plugin.apply({
    effect: () => () => {},
    locale: { getLocale: () => ({ active: 'zh' }), subscribe: () => () => {} },
    slots: {
      inject: (_name, register) => register(),
      register: (config, Component) => { registrations.push({ config, Component }); return () => {} },
    },
  })
  // A mixed session exactly as `buildView()` reports it: two credit turns and
  // one money turn, gift-funded, uncalibrated (k = 1).
  const points = { total: 266.2049, requests: 2, unpriced: 0, free: 0, estimated: true, cny: 4.658586 }
  const view = {
    turns: [{
      turn: 1,
      messageId: 'message-1',
      unit: 'points',
      points,
      gift: true,
      cost: { cny: 4.281618, usd: 0.642243 },
      selfCost: { cny: 4.281618, usd: 0.642243 },
      subCost: { cny: 0, usd: 0 },
      tokens: { miss: 12000, hit: 0, write: 0, out: 900 },
      requests: 1,
      incomplete: 0,
      unpriced: 0,
      estimated: 1,
      converted: { cny: false, usd: true },
      peak: { cny: 0, usd: 0, requests: 0 },
      offpeak: { cny: 0, usd: 0, requests: 0 },
    }],
    costByTurn: {
      1: { cny: 4.281618, usd: 0.642243, self: { cny: 4.281618, usd: 0.642243 }, sub: { cny: 0, usd: 0 }, requests: 1, incomplete: 0, unpriced: 0, estimated: 1, points, gift: true, unit: 'points' },
    },
    totals: {
      cost: { cny: 4.658586, usd: 0.698788 },
      selfCost: { cny: 4.658586, usd: 0.698788 },
      subCost: { cny: 0, usd: 0 },
      turns: 1,
      requests: 3,
      byModel: {
        'xdpool/kimi-k3.1-pro': { requests: 2, unit: 'points', points: { total: 266.2049, requests: 2, unpriced: 0, free: 0 }, cost: { cny: 4.658586, usd: 0.698788 }, priced: true },
      },
    },
    unitMix: { points, money: { requests: 0 }, display: 'points', gift: true },
    currentRoute: { provider: 'xdpool', model: 'kimi-k3.1-pro', unit: 'points' },
    meta: {
      xdpool: {
        available: true, probed: true, plan: 'standard', planLabel: '标准版 连续包月（7 折）',
        cnyPerCredit: 0.0175, calibrationDay: null, calibrated: 0, calibration: {}, samples: {},
        gift: true, giftReason: 'package-name', coverage: { models: 34, priced: 11 },
        lastError: null, timezone: 'Asia/Shanghai',
      },
    },
  }
  const useProjection = () => view
  const settings = { status: null, enabled: true, active: true, currency: 'CNY', decimals: 4, animation: 'none', display: 'both', subagents: 'aggregate', info: null, noticeShown: true, fx: null }
  const store = { get: () => ({ status: { cost: { enabled: true, currency: 'CNY', animation: 'none', decimals: 4, xdpool: { display: 'both' } } }, inlineCostTurns: new Set() }), set: () => {}, toggle: () => {} }

  for (const { config, Component } of registrations) {
    const props = config.id === 'stay-awake-cost'
      ? { messageId: 'message-1', turn: 1, sessionId: 'session-1', useProjection, store }
      : config.id === 'cost'
        ? { sessionId: 'session-1', useProjection, store }
        : { store }
    assert.doesNotThrow(() => Component(props), `${config.name}:${config.id}`)
  }
  // The rendered tree must actually contain credit output — the point of the
  // whole exercise is that the figure reaches the screen.
  const flat = JSON.stringify(created.map((entry) => entry.node ?? entry.props), (key, value) => {
    if (typeof value === 'function') return undefined
    return value
  })
  // Credits are drawn as a MONEY reading (converted at the plan rate) with the
  // credit count in parentheses — two amounts side by side would otherwise mix
  // dimensions in a row that reads as a sum.
  const moneyNodes = created.filter((entry) => entry.props?.className === 'dsc-money')
  // This view is a pure-credit session, so only the converted credit amount is
  // drawn; the ordering test lives where a direct spend also exists.
  assert.ok(moneyNodes.length >= 1, 'the credit amount must be drawn as money')
  assert.equal(moneyNodes[0].props['data-unit'], 'credit', 'and it is the converted credit reading')
  const counts = created.filter((entry) => entry.props?.className === 'dsc-count')
  assert.ok(counts.length > 0, 'the credit count rides along as its own node')
  // The count is `(` + an animated integer + ` 积分)` — a value, so it animates
  // too, which means the unit lives in a later child than the opening paren.
  const countText = (counts[0].props.children ?? []).filter((child) => typeof child === 'string').join('')
  assert.ok(countText.includes('积分'), 'and names the unit')
  assert.ok(!flat.includes('\u2726'), 'the ✦ icon must be gone')
  assert.ok(!flat.includes('dsc-points-icon'), 'and so must its class')
  // 266.2049 → 266: the count is a whole number.
  assert.ok(!countText.includes('266.2049'), 'never with the wire decimals')
  // The badge must be a real ELEMENT, not the CSS rule that styles it: the
  // stylesheet text is part of the same tree and made a bare `includes` pass
  // even when no badge node existed.
  const badges = created.filter((entry) => entry.props?.className === 'dsc-gift-badge')
  assert.ok(badges.length > 0, 'the 免 badge must be an actual element on an all-gift credit session')
  assert.ok(badges[0].props['aria-label'] !== undefined, 'and it must carry its screen-reader label')
  assert.ok(
    badges.every((badge) => (badge.props.children ?? []).every((child) => typeof child !== 'string' || !child.includes('\u2726'))),
    'the badge must never carry the credit icon',
  )
  // 免 must never be rendered inside a credit node (A15/A23).
  // A15/A23: the badge lives on the money node, never inside the credit node.
  const pointNodes = created.filter((entry) => entry.props?.className === 'dsc-points')
  for (const node of pointNodes) {
    const kids = (node.props.children ?? []).filter(Boolean)
    assert.ok(!kids.some((child) => child?.props?.className === 'dsc-gift-badge'), '免 must not sit in a credit node')
  }
})

test('the shipped bundle suppresses 免 when the money includes real spend', () => {
  // §3.7.3 rule 2, asserted on the BUILT bundle: a mixed session whose amount
  // includes paid money must not wear the inline label. This is the case that
  // a naive "gift === true → show badge" would get wrong.
  const created = []
  const React = {
    createElement(type, props, ...children) {
      const input = { ...(props ?? {}), children }
      const node = typeof type === 'function' ? type(input) : { type, props: input }
      created.push({ props: input })
      return node
    },
    Fragment: 'fragment',
    useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
    useEffect: () => {}, useLayoutEffect: () => {},
    useRef: () => ({ current: null }),
    useMemo: (f) => f(), useCallback: (f) => f,
    useSyncExternalStore: (_s, g) => g(),
  }
  const requireModule = (n) => n === 'react' ? React : undefined
  let plugin = null
  const context = { window: { __ModuleLoader__: { load: (m) => { plugin = m.factory(requireModule) } } }, require: requireModule, console }
  context.globalThis = context
  vm.runInNewContext(readFileSync(join(ROOT, 'client.js'), 'utf8'), context)
  const regs = []
  plugin.apply({
    effect: () => () => {},
    locale: { getLocale: () => ({ active: 'zh' }), subscribe: () => () => {} },
    slots: { inject: (_n, r) => r(), register: (c, C) => { regs.push({ c, C }); return () => {} } },
  })
  const points = { total: 266.2049, requests: 2, unpriced: 0, free: 0, estimated: true, cny: 4.658586 }
  const view = {
    turns: [], costByTurn: {},
    totals: { cost: { cny: 4.658586, usd: 0.698788 }, selfCost: { cny: 4.658586, usd: 0.698788 }, subCost: { cny: 0, usd: 0 }, turns: 1, requests: 3, byModel: {} },
    // Mixed: the host now splits the two billing kinds, so the money reading can
    // be the direct spend — which is never labelled 免.
    unitMix: {
      points,
      money: { requests: 1, cny: 3.4415, usd: 0.516 },
      display: 'mixed',
      gift: true,
    },
    currentRoute: { provider: 'xdpool', model: 'kimi-k3.1-pro', unit: 'points' },
    meta: { xdpool: null },
  }
  const useProjection = () => view
  const store = { get: () => ({ status: { cost: { enabled: true, currency: 'CNY', animation: 'none', decimals: 4, xdpool: { display: 'both' } } }, inlineCostTurns: new Set() }), set: () => {}, toggle: () => {} }
  for (const { c, C } of regs) {
    const props = c.id === 'stay-awake-cost' ? { messageId: 'm', turn: 1, sessionId: 's1', useProjection, store }
      : c.id === 'cost' ? { sessionId: 's1', useProjection, store } : { store }
    assert.doesNotThrow(() => C(props), `${c.name}:${c.id}`)
  }
  // The DIRECT spend is never labelled free; the credit-derived amount is — it
  // is unambiguous now that the two sit in separate nodes.
  const moneyNodes = created.filter((entry) => entry.props?.className === 'dsc-money')
  const direct = moneyNodes.find((entry) => entry.props['data-unit'] === 'money')
  const credit = moneyNodes.find((entry) => entry.props['data-unit'] === 'credit')
  assert.ok(direct !== undefined && credit !== undefined, 'both readings render')
  const hasBadge = (entry) => (entry.props.children ?? []).some((child) => child?.props?.className === 'dsc-gift-badge')
  assert.equal(hasBadge(direct), false, 'the direct spend is never labelled 免')
  assert.equal(hasBadge(credit), true, 'the gift-funded credits are')
  // The credits still render — as the converted amount plus their count.
  const counts = created.filter((entry) => entry.props?.className === 'dsc-count')
  assert.equal(counts.length, 1, 'the credit count is annotated beside the converted amount')
  const flat = JSON.stringify(created.map((e) => e.props), (k, v) => typeof v === 'function' ? undefined : v)
  assert.ok(!flat.includes('✦'), 'and no star icon anywhere')
})

test('the stylesheet template literal holds no stray backticks', () => {
  // `client/src/10-styles.js` keeps the whole stylesheet inside ONE template
  // literal. A backtick in a CSS comment therefore ends the literal early and
  // the bundle dies far away from the cause — this has happened three times,
  // always from a comment that quoted a property name in backticks.
  const source = readFileSync(join(ROOT, 'client', 'src', '10-styles.js'), 'utf8')
  const ticks = (source.match(/`/gu) ?? []).length
  assert.equal(ticks, 2, `10-styles.js must contain exactly the 2 template delimiters (found ${ticks})`)
  // And the literal must be closed on its own line.
  assert.match(source, /const CSS = `\n/u, 'the stylesheet must open as its own template literal')
  assert.match(source, /\n`\n?$/u, 'and close at the end of the file')
})
