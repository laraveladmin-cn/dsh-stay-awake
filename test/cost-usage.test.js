import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

import { readClientSource } from './helpers/client-source.js'
import { DEFAULTS } from '../lib/config.js'
import { createCostProjectionDefinition } from '../lib/cost/projection.js'
import { createPricingService } from '../lib/cost/service.js'

const source = readClientSource()
const turnSource = readFileSync(new URL('../client/src/61-cost-turn.js', import.meta.url), 'utf8')
const panelSource = readFileSync(new URL('../client/src/62-cost-panel.js', import.meta.url), 'utf8')

/** Extract one top-level function body from the client sources. */
function extractFunction(name) {
  const start = source.indexOf(`function ${name}(`)
  assert.ok(start >= 0, `client sources are missing ${name}()`)
  let depth = 0
  let index = source.indexOf('{', start)
  const open = index
  for (; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1
    else if (source[index] === '}') {
      depth -= 1
      if (depth === 0) break
    }
  }
  assert.ok(index > open, `could not find the end of ${name}()`)
  return source.slice(start, index + 1)
}

function loadCostHasUsage() {
  const context = vm.createContext({})
  vm.runInContext(`${extractFunction('costHasUsage')}\nthis.__costHasUsage = costHasUsage`, context)
  return context.__costHasUsage
}

// A stopped turn that never billed anything must not claim an amount. The
// host renders no usage for such a turn either; showing `¥0.0000` would assert
// a price for a request that never produced token counts.
test('usage is only assumed when an attempt reported token counts', () => {
  const costHasUsage = loadCostHasUsage()
  // Fresh session, or a turn stopped before the request was sent.
  assert.equal(costHasUsage(null), false)
  assert.equal(costHasUsage(undefined), false)
  assert.equal(costHasUsage({ requests: 0, incomplete: 0 }), false)
  // The host recorded the attempt but never received usage for it (a stopped
  // stream, or an aborted request) — recorded counters, no billable usage.
  assert.equal(costHasUsage({ requests: 1, incomplete: 1 }), false)
  assert.equal(costHasUsage({ requests: 4, incomplete: 4 }), false)
  // At least one attempt reported token counts.
  assert.equal(costHasUsage({ requests: 1 }), true)
  assert.equal(costHasUsage({ requests: 1, incomplete: 0 }), true)
  assert.equal(costHasUsage({ requests: 3, incomplete: 1 }), true)
  // Older hosts and the compact fallback omit the counters; an unknown count
  // must never hide a real amount.
  assert.equal(costHasUsage({}), true)
  assert.equal(costHasUsage({ cny: 0, usd: 0 }), true)
})

/** Slice one top-level component out of its module (destructured props defeat brace counting). */
function segment(text, startMarker, endMarker) {
  const start = text.indexOf(startMarker)
  const end = endMarker === undefined ? text.length : text.indexOf(endMarker, start)
  assert.ok(start >= 0, `missing ${startMarker}`)
  assert.ok(end === undefined || end > start, `missing ${endMarker}`)
  return text.slice(start, end)
}

test('every amount surface is gated on reported usage', () => {
  const tail = segment(turnSource, 'function CostTurnTail(', 'function CostMessageAction(')
  assert.ok(tail.includes('if (summary === null || !costHasUsage(summary)) return null'))
  const action = segment(turnSource, 'function CostMessageAction(')
  assert.ok(action.includes('!costHasUsage(summary)'))
  const dock = segment(panelSource, 'function CostDock(')
  assert.ok(dock.includes('if (!costHasUsage(totals)) return null'))
  // React calls every hook before the gate can return early, so the dock keeps
  // its hook order even when the projection has not arrived yet.
  assert.ok(dock.indexOf('if (!setting.active) return null') < dock.indexOf('if (!costHasUsage(totals)) return null'))
  assert.equal((source.match(/function costHasUsage\(/g) ?? []).length, 1)
})

function make() {
  const pricing = createPricingService({ config: DEFAULTS, log: { warn() {} }, dataDir: null, now: () => Date.parse('2026-01-05T00:00:00Z') })
  return { pricing, definition: createCostProjectionDefinition({ pricing, config: DEFAULTS }) }
}

function ev(type, seq, time, data) {
  return { type, seq, time: Date.parse(time), data }
}

function applyAll(definition, events) {
  let state = definition.init({}, 0)
  for (const event of events) state = definition.apply(state, event)
  return state
}

test('a stopped turn records no usage and tells the client no amount exists', () => {
  const { definition } = make()
  // Mirrors the real event log of a turn the user stopped: the host opens the
  // turn, sends a request, ends the attempt with an empty stream and closes the
  // turn with reason aborted. No usage ever reaches the projection.
  const state = applyAll(definition, [
    ev('turn/start', 0, '2026-12-10T09:05:40+08:00', { turn: 6 }),
    ev('step/start', 1, '2026-12-10T09:05:40+08:00', { turn: 6, step: 1 }),
    ev('request/header', 2, '2026-12-10T09:05:40+08:00', { header: { config: { provider: 'deepseek', model: 'deepseek-flash' } } }),
    ev('assistant/attempt', 3, '2026-12-10T09:05:40+08:00', { turn: 6, step: 1, stream: [] }),
    ev('step/end', 4, '2026-12-10T09:05:40+08:00', { turn: 6, step: 1 }),
    ev('turn/end', 5, '2026-12-10T09:05:40+08:00', { turn: 6, reason: { kind: 'aborted', reason: { kind: 'user' } } }),
  ])
  const view = definition.wire.view(state)
  assert.equal(view.turns.length, 1)
  assert.equal(view.turns[0].requests, 0)
  assert.equal(view.turns[0].incomplete, 0)
  assert.deepEqual(view.turns[0].cost, { cny: 0, usd: 0 })
  assert.equal(view.totals.requests, 0)
  assert.equal(view.totals.turns, 1)
  // The old-turn fallback must answer the same, or the gate would leak on turns
  // that scrolled out of the wire window.
  assert.equal(view.costByTurn[6].requests, 0)
  assert.equal(view.costByTurn[6].incomplete, 0)
})

test('the compact fallback still carries the counters of a billed turn', () => {
  const { definition } = make()
  const state = applyAll(definition, [
    ev('turn/start', 0, '2026-01-05T09:29:00+08:00', { turn: 1 }),
    ev('step/start', 1, '2026-01-05T09:30:00+08:00', { turn: 1, step: 1 }),
    ev('request/header', 2, '2026-01-05T09:30:00+08:00', { header: { config: { provider: 'deepseek', model: 'deepseek-flash' } } }),
    ev('assistant/message', 3, '2026-01-05T09:31:00+08:00', {
      turn: 1, step: 1, usage: { inputTokens: 12_000, cacheReadTokens: 48_000, outputTokens: 2_000 },
      message: { id: 'message-1', source: { provider: 'deepseek', model: 'deepseek-flash' } },
    }),
    ev('turn/end', 4, '2026-01-05T09:32:00+08:00', { turn: 1, reason: { kind: 'completed' } }),
  ])
  const view = definition.wire.view(state)
  assert.equal(view.costByTurn[1].requests, 1)
  assert.equal(view.costByTurn[1].incomplete, 0)
  assert.equal(view.totals.requests, 1)
})

/**
 * Load the shipped client bundle with a fake React and return the three cost
 * slot components. The fake `createElement` runs function components inline,
 * which is enough to prove a gate fires before any amount is built.
 */
function loadCostSlots() {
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
  const requireModule = (name) => (name === 'react' ? React : undefined)
  let plugin = null
  const context = {
    window: { __ModuleLoader__: { load: (meta) => { plugin = meta.factory(requireModule) } } },
    require: requireModule,
    console,
  }
  context.globalThis = context
  vm.runInNewContext(readFileSync(new URL('../client.js', import.meta.url), 'utf8'), context)
  const registrations = []
  plugin.apply({
    effect: () => () => {},
    locale: { getLocale: () => ({ active: 'en' }), subscribe: () => () => {} },
    slots: {
      inject: (_name, register) => register(),
      register: (config, Component) => { registrations.push({ config, Component }); return () => {} },
    },
  })
  const pick = (name, id) => {
    const entry = registrations.find((item) => item.config.name === name && item.config.id === id)
    assert.ok(entry !== undefined, `missing slot ${name}:${id}`)
    return entry.Component
  }
  return {
    turnTail: pick('conversation.chat.turnTail', 'stay-awake-cost'),
    action: pick('conversation.chat.assistant-actions', 'stay-awake-cost'),
    dock: pick('conversation.composer.dock', 'cost'),
  }
}

function stoppedView() {
  const zero = { cny: 0, usd: 0 }
  return {
    turns: [{
      turn: 1,
      messageId: 'message-1',
      cost: zero,
      selfCost: zero,
      subCost: zero,
      tokens: { miss: 0, hit: 0, write: 0, out: 0 },
      requests: 0,
      incomplete: 0,
      unpriced: 0,
      estimated: 0,
      converted: { cny: false, usd: false },
      peak: { ...zero, requests: 0 },
      offpeak: { ...zero, requests: 0 },
    }],
    totals: {
      cost: zero,
      selfCost: zero,
      subCost: zero,
      turns: 1,
      requests: 0,
      incomplete: 0,
      unpriced: { requests: 0, models: [] },
      peak: { ...zero, requests: 0 },
      offpeak: { ...zero, requests: 0 },
    },
  }
}

test('the registered slots render no amount for a stopped turn', () => {
  const slots = loadCostSlots()
  const useProjection = () => stoppedView()
  assert.equal(slots.turnTail({ turn: 1, sessionId: 'session-1', useProjection }), null, 'turn tail must not render')
  assert.equal(slots.dock({ sessionId: 'session-1', useProjection }), null, 'session pill must not render')
  const action = slots.action({ messageId: 'message-1', sessionId: 'session-1', useProjection })
  assert.ok(action !== null, 'the slot still mounts its hidden placeholder')
  assert.equal(JSON.stringify(action).includes('dsc-amount'), false, 'no amount text may leak into the action row')
})

test('a billed turn still renders both amounts after the gate', () => {
  const slots = loadCostSlots()
  const view = stoppedView()
  delete view.turns[0].messageId
  view.turns[0].cost = { cny: 1.25, usd: 0.18 }
  view.turns[0].selfCost = { cny: 1.25, usd: 0.18 }
  view.turns[0].requests = 1
  view.totals.cost = { cny: 1.25, usd: 0.18 }
  view.totals.selfCost = { cny: 1.25, usd: 0.18 }
  view.totals.requests = 1
  const useProjection = () => view
  const tail = slots.turnTail({ turn: 1, sessionId: 'session-1', useProjection })
  assert.ok(tail !== null)
  const tailText = JSON.stringify(tail)
  assert.ok(tailText.includes('dsc-turn'))
  assert.ok(tailText.includes('\u00a51.2500'), 'the turn amount must survive the gate')
  const dock = slots.dock({ sessionId: 'session-1', useProjection })
  assert.ok(dock !== null)
  const dockText = JSON.stringify(dock)
  assert.ok(dockText.includes('dsc-pill'))
  assert.ok(dockText.includes('\u00a51.2500'), 'the session amount must survive the gate')
})

test('a failed request that reports an all-zero usage chunk records no usage', () => {
  const { definition } = make()
  // Mirrors a real provider rejection (Xiaomi returns 400 "Unsupported model"):
  // the host still emits an `assistant/attempt` whose usage chunk has every
  // bucket at zero. That is not a billed zero-cost request, so no amount may be
  // asserted for the turn.
  const state = applyAll(definition, [
    ev('turn/start', 0, '2026-12-11T11:35:00+08:00', { turn: 2 }),
    ev('step/start', 1, '2026-12-11T11:35:00+08:00', { turn: 2, step: 1 }),
    ev('request/header', 2, '2026-12-11T11:35:00+08:00', { header: { config: { provider: 'xiaomi', model: 'mimo-v2.5' } } }),
    ev('assistant/attempt', 3, '2026-12-11T11:35:00+08:00', {
      turn: 2, step: 1,
      stream: [
        { type: 'chunk', chunk: { type: 'usage', usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 } } },
        { type: 'chunk', chunk: { type: 'finish', reason: { kind: 'error' } } },
      ],
    }),
    ev('turn/end', 4, '2026-12-11T11:35:00+08:00', { turn: 2, reason: { kind: 'error' } }),
  ])
  const view = definition.wire.view(state)
  assert.equal(view.turns.length, 1)
  assert.equal(view.turns[0].requests, 0)
  assert.equal(view.turns[0].incomplete, 0)
  assert.deepEqual(view.turns[0].cost, { cny: 0, usd: 0 })
  assert.equal(view.totals.requests, 0)
  assert.equal(view.costByTurn[2].requests, 0)
})

test('a usage chunk that reports only cached input is still billable usage', () => {
  const { definition } = make()
  const state = applyAll(definition, [
    ev('turn/start', 0, '2026-12-11T11:36:00+08:00', { turn: 3 }),
    ev('step/start', 1, '2026-12-11T11:36:00+08:00', { turn: 3, step: 1 }),
    ev('request/header', 2, '2026-12-11T11:36:00+08:00', { header: { config: { provider: 'deepseek', model: 'deepseek-flash' } } }),
    ev('assistant/attempt', 3, '2026-12-11T11:36:00+08:00', {
      turn: 3, step: 1,
      stream: [
        { type: 'chunk', chunk: { type: 'usage', usage: { inputTokens: 0, cacheReadTokens: 500, outputTokens: 10 } } },
        { type: 'chunk', chunk: { type: 'finish', reason: { kind: 'stop' } } },
      ],
    }),
    ev('turn/end', 4, '2026-12-11T11:36:00+08:00', { turn: 3, reason: { kind: 'completed' } }),
  ])
  const view = definition.wire.view(state)
  assert.equal(view.turns[0].requests, 1)
  assert.equal(view.turns[0].incomplete, 0)
  assert.equal(view.totals.requests, 1)
})
