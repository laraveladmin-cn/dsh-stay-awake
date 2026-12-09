import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

import { readClientSource } from './helpers/client-source.js'
import vm from 'node:vm'

const source = readClientSource()

/** Extract one top-level function body from the shipped client bundle. */
function extractFunction(name) {
  const start = source.indexOf(`function ${name}(`)
  assert.ok(start >= 0, `client.js is missing ${name}()`)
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

/** Run the real popover placement helpers with a fake viewport. */
function layout(width, height) {
  const context = vm.createContext({ innerWidth: width, innerHeight: height })
  vm.runInContext(`${extractFunction('costTipRect')}\n${extractFunction('costPanelStyle')}\nthis.__layout = { costTipRect, costPanelStyle }`, context)
  return context.__layout
}

const trigger = (left, top, bottom) => ({ currentTarget: { getBoundingClientRect: () => ({ left, top, bottom }) } })

test('the settings panel opens below a top dock trigger and stays inside the viewport', () => {
  const { costPanelStyle } = layout(1242, 843)
  const style = costPanelStyle({ left: 644, top: 227, bottom: 247 })
  assert.equal(style.left, 644)
  assert.equal(style.width, 360)
  assert.equal(style.top, 251) // bottom 247 + host gap 4
  assert.equal(style.bottom, undefined)
  assert.equal(style.maxHeight, 560)
  assert.ok(style.top + style.maxHeight <= 843)
})

test('a low-right trigger flips the panel above and clamps it to the right margin', () => {
  const { costPanelStyle } = layout(1242, 843)
  const style = costPanelStyle({ left: 1100, top: 800, bottom: 820 })
  assert.equal(style.left, 870) // 1242 - 360 - 12 (host margin)
  assert.equal(style.bottom, 47) // 843 - (800 - 4)
  assert.equal(style.maxHeight, 560)
  assert.ok(style.bottom + style.maxHeight <= 843)
})

test('a narrow viewport shrinks the panel instead of overflowing', () => {
  const { costPanelStyle } = layout(260, 200)
  const style = costPanelStyle({ left: 250, top: 60, bottom: 70 })
  assert.equal(style.width, 236) // 260 - 2 * 12 (host margin)
  assert.equal(style.left, 12)
  assert.ok(style.top + style.maxHeight <= 200)
})

test('the hover tooltip flips above only when the trigger is near the bottom', () => {
  const { costTipRect } = layout(1242, 843)
  const below = costTipRect(trigger(400, 100, 120))
  assert.equal(below.above, false)
  assert.equal(below.top, 124) // bottom 120 + 4
  assert.equal(below.left, 400)
  const above = costTipRect(trigger(400, 820, 840))
  assert.equal(above.above, true)
  assert.equal(above.top, 816) // top 820 - 4
})

test('cost visibility follows the stay-awake master switch while the preference is kept', () => {
  const context = vm.createContext({})
  const codes = /const COST_CURRENCY_CODES = \[[^\]]+\]/u.exec(source)[0]
  const animations = /const COST_ANIMATIONS = \[[^\]]+\]/u.exec(source)[0]
  const defaultAnimation = /const COST_ANIMATION_DEFAULT = '[^']+'/u.exec(source)[0]
  vm.runInContext(`let activeDisplayFx = null\n${codes}\n${animations}\n${defaultAnimation}\n${extractFunction('costSetting')}\nthis.__costSetting = costSetting`, context)
  const setting = (status) => context.__costSetting({ get: () => ({ status }) })
  const base = {
    enabled: true,
    cost: { enabled: true, currency: 'USD', decimals: 4, subagents: 'aggregate', noticeShown: false, status: null },
  }
  assert.equal(setting(base).active, true)
  assert.equal(setting(base).currency, 'USD')
  assert.equal(setting(base).animation, 'smooth')
  const smooth = { ...base, cost: { ...base.cost, animation: 'smooth' } }
  assert.equal(setting(smooth).animation, 'smooth')
  const bad = { ...base, cost: { ...base.cost, animation: 'spiral' } }
  assert.equal(setting(bad).animation, 'smooth')
  const masterOff = { ...base, enabled: false }
  assert.equal(setting(masterOff).active, false)
  assert.equal(setting(masterOff).enabled, true) // preference survives the master switch
  const preferenceOff = { ...base, cost: { ...base.cost, enabled: false } }
  assert.equal(setting(preferenceOff).active, false)
  assert.equal(setting(null).active, true)
})

test('non-CNY/USD amounts convert from the request-time CNY value and are marked approximate', () => {
  const context = vm.createContext({})
  const symbols = /const COST_SYMBOLS = \{[\s\S]*?\n    \}/u.exec(source)[0]
  const functions = ['formatCost', 'displayFx', 'approximateCurrency', 'costValue', 'costText', 'costAmountText']
    .map((name) => extractFunction(name)).join('\n')
  vm.runInContext(`let activeDisplayFx = null\n${symbols}\n${functions}\nthis.__currency = { setFx(currency, usdPerCny, rates) { activeDisplayFx = { currency, usdPerCny, rates } }, costValue, costAmountText }`, context)
  const currency = context.__currency
  currency.setFx('EUR', 0.15, { EUR: 0.9 })
  assert.ok(Math.abs(currency.costValue({ cny: 10 }, 'EUR') - (10 * 0.15) / 0.9) < 1e-12)
  assert.equal(currency.costValue({ cny: 10 }, 'CNY'), 10)
  assert.equal(currency.costAmountText({ cny: 10 }, 'CNY', 4), '¥10.0000')
  assert.equal(currency.costAmountText({ cny: 10 }, 'EUR', 4), '≈€1.6667')
  currency.setFx('JPY', 0.15, { JPY: 0.0065 })
  assert.ok(currency.costValue({ usd: 2 }, 'JPY') > 300) // fallback from the USD figure
  currency.setFx('SAR', 0.15, {})
  assert.equal(currency.costValue({ cny: 10 }, 'SAR'), null) // no rate → never guess
})
