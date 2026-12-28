import assert from 'node:assert/strict'
import test from 'node:test'
import vm from 'node:vm'

import { readClientSource } from './helpers/client-source.js'

const source = readClientSource()

/** Extract one top-level function body from the shipped client source. */
function extractFunction(name) {
  const start = source.indexOf(`function ${name}(`)
  assert.ok(start >= 0, `client source is missing ${name}()`)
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

const constants = (() => {
  const match = /const DOCK_FIT_ICON = [\s\S]*?const DOCK_FIT_COMPACT = \d+/u.exec(source)
  assert.ok(match !== null, 'dock fit thresholds must exist')
  return match[0]
})()

function fitModel() {
  const context = vm.createContext({})
  vm.runInContext(`${constants}\n${extractFunction('dockFitFor')}\nthis.__fit = dockFitFor`, context)
  return context.__fit
}

test('dock fit thresholds follow the measured content width, not the viewport', () => {
  const fit = fitModel()
  assert.equal(fit(0), null)
  assert.equal(fit(-100), null)
  assert.equal(fit(Number.NaN), null)
  assert.equal(fit(419), 'icon')
  assert.equal(fit(420), 'tight')
  assert.equal(fit(559), 'tight')
  assert.equal(fit(560), 'compact')
  assert.equal(fit(719), 'compact')
  assert.equal(fit(720), 'wide')
  assert.equal(fit(2000), 'wide')
})

function mountHook(parentWidth, options = {}) {
  const attrs = new Map()
  const events = []
  let observer = null
  let cleanup = null
  const dock = {
    parentElement: null,
    closest(selector) {
      events.push(`closest:${selector}`)
      return selector === '[data-composer-dock]' ? dock : null
    },
    setAttribute(name, value) { attrs.set(name, value) },
    removeAttribute(name) { attrs.delete(name) },
    getAttribute(name) { return attrs.has(name) ? attrs.get(name) : null },
    getBoundingClientRect() { return { width: parentWidth } },
  }
  const parent = options.parent ?? {
    getBoundingClientRect() { return { width: parentWidth } },
  }
  dock.parentElement = parent
  const pillRef = { current: { closest: dock.closest } }
  const context = vm.createContext({
    React: { useLayoutEffect(fn) { cleanup = fn() } },
    Number,
  })
  context.globalThis = context
  context.getComputedStyle = options.getComputedStyle
    ?? (() => ({ paddingLeft: '16px', paddingRight: '16px' }))
  context.ResizeObserver = class {
    constructor(callback) { this.callback = callback; observer = this }
    observe(element) { events.push(`observe:${element === parent ? 'parent' : 'other'}`) }
    disconnect() { events.push('disconnect') }
  }
  if (options.noObserver === true) delete context.ResizeObserver
  context.addEventListener = (name) => { events.push(`add:${name}`) }
  context.removeEventListener = (name) => { events.push(`remove:${name}`) }
  vm.runInContext(
    `${constants}\n${extractFunction('dockFitFor')}\n${extractFunction('useDockFit')}\nthis.__hook = useDockFit`,
    context,
  )
  context.__hook(pillRef)
  return { attrs, events, observer, cleanup, clean: () => cleanup?.() }
}

test('the indicator observes its own dock parent and publishes compact states', () => {
  const first = mountHook(652) // 652 - 32 = 620px content → compact
  assert.equal(first.attrs.get('data-dsa-fit'), 'compact')
  assert.ok(first.events.includes('observe:parent'), 'observe the dock parent, not a global node')
  assert.ok(!first.events.some((entry) => entry.startsWith('observe:other')))

  first.observer.callback([{ contentRect: { width: 500 } }])
  assert.equal(first.attrs.get('data-dsa-fit'), 'tight')

  first.observer.callback([{ contentRect: { width: 400 } }])
  assert.equal(first.attrs.get('data-dsa-fit'), 'icon')

  first.observer.callback([{ contentRect: { width: 800 } }])
  assert.equal(first.attrs.get('data-dsa-fit'), 'wide', 'wide docks restore the full reading')

  first.observer.callback([{ contentRect: { width: 620 } }])
  assert.equal(first.attrs.get('data-dsa-fit'), 'compact')
  first.clean()
  assert.equal(first.attrs.has('data-dsa-fit'), false, 'unmount restores the host dock')
  assert.ok(first.events.includes('disconnect'))
  assert.ok(first.events.includes('remove:resize'))
})

test('dock fit degrades safely when the dock or observers are unavailable', () => {
  const noResizeObserver = mountHook(800, { noObserver: true })
  assert.equal(noResizeObserver.attrs.get('data-dsa-fit'), 'wide')
  assert.ok(noResizeObserver.events.includes('add:resize'), 'window resize stays as the fallback')
  noResizeObserver.clean()
  assert.ok(noResizeObserver.events.includes('remove:resize'))

  const context = vm.createContext({
    React: { useLayoutEffect(fn) { fn() } },
    Number,
  })
  context.globalThis = context
  vm.runInContext(
    `${constants}\n${extractFunction('dockFitFor')}\n${extractFunction('useDockFit')}\nthis.__hook = useDockFit`,
    context,
  )
  assert.doesNotThrow(() => context.__hook({ current: null }))
  assert.doesNotThrow(() => context.__hook({ current: { closest: () => null } }))
})

test('dock-fit stylesheet protects the amount and gives back the moon gutter', () => {
  assert.match(source, /\.dsc-pill\{[^}]*flex:0 0 auto/u)
  assert.match(source, /\.dsc-pill \.dsc-trigger\{[^}]*flex:none/u)
  // The wide state is the measured layout too: it restores the full padding,
  // label cap, count and split reading when a small viewport has a wide dock.
  assert.match(source, /\[data-dsa-fit="wide"\] \.dsc-pill\{margin-inline:8px 0\}/u)
  assert.match(source, /\[data-dsa-fit="wide"\] \.dsa-label\{display:inline-block;max-width:12em\}/u)
  assert.match(source, /\[data-dsa-fit="wide"\] \.dsc-figures\.dsc-figures-total\{display:none\}/u)
  // All compact states tighten the plugin spacing and remove the reserved
  // empty stop slot; the common rules cover compact/tight/icon together.
  assert.match(source, /\[data-composer-dock\]\[data-dsa-fit="compact"\],\[data-composer-dock\]\[data-dsa-fit="tight"\],\[data-composer-dock\]\[data-dsa-fit="icon"\]\{gap:6px\}/u)
  assert.match(source, /\[data-dsa-fit="compact"\] \.dsc-pill,\[data-dsa-fit="tight"\] \.dsc-pill,\[data-dsa-fit="icon"\] \.dsc-pill\{margin-inline:0\}/u)
  assert.match(source, /\[data-dsa-fit="compact"\] \.dsa-pill-slot:empty,[^{]*\{display:none\}/u)
  assert.match(source, /\[data-dsa-fit="compact"\] \.dsc-figures\.dsc-figures-split,[^{]*\{display:none\}/u)
  assert.match(source, /\[data-dsa-fit="compact"\] \.dsc-figures\.dsc-figures-total,[^{]*\{display:inline-block\}/u)
  // The icon-only state hides the label at the real dock width and keeps the
  // moon + dot capsule from being shrunk below its fixed chrome.
  assert.match(source, /\[data-dsa-fit="icon"\] \.dsa-label\{display:none\}/u)
  assert.match(source, /\[data-dsa-fit="compact"\] \.dsa-pill\{min-width:37px\}/u)
  assert.match(source, /\[data-dsa-fit="tight"\] \.dsa-pill\{min-width:35px\}/u)
  assert.match(source, /\[data-dsa-fit="icon"\] \.dsa-pill\{min-width:31px\}/u)
})
