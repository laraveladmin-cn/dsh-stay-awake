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
  const files = [
    join(ROOT, 'index.js'),
    ...walk(join(ROOT, 'client', 'src')),
    ...walk(join(ROOT, 'lib')),
    ...walk(join(ROOT, 'scripts')),
    ...walk(join(ROOT, 'test')),
    join(ROOT, 'client.js'),
  ]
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
