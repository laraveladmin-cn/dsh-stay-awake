import assert from 'node:assert/strict'
import test from 'node:test'
import { readdirSync } from 'node:fs'

import { CURRENCIES, CURRENCY_CODES, LANGUAGE_CURRENCY, currencyForLanguage, isCurrency } from '../lib/cost/currencies.js'

test('the currency catalog never lacks a symbol and validates codes', () => {
  assert.equal(CURRENCY_CODES.length, 18)
  for (const code of CURRENCY_CODES) {
    assert.match(code, /^[A-Z]{3}$/u)
    assert.ok(typeof CURRENCIES[code].symbol === 'string' && CURRENCIES[code].symbol !== '', code)
    assert.equal(isCurrency(code), true)
  }
  assert.equal(isCurrency('XYZ'), false)
  assert.equal(isCurrency(''), false)
  assert.equal(isCurrency(null), false)
})

test('every shipped interface language maps to a selectable currency', () => {
  const locales = readdirSync(new URL('../i18n', import.meta.url))
    .filter((file) => file.endsWith('.json') && file !== 'language-names.json')
    .map((file) => file.slice(0, -5))
  assert.equal(locales.length, 19)
  for (const locale of locales) {
    assert.ok(Object.prototype.hasOwnProperty.call(LANGUAGE_CURRENCY, locale), locale)
    assert.equal(isCurrency(LANGUAGE_CURRENCY[locale]), true, locale)
  }
})

test('language aliases collapse to the country default', () => {
  assert.equal(currencyForLanguage('zh-CN'), 'CNY')
  assert.equal(currencyForLanguage('zh-TW'), 'TWD')
  assert.equal(currencyForLanguage('zh-HK'), 'TWD')
  assert.equal(currencyForLanguage('zh-Hant'), 'TWD')
  assert.equal(currencyForLanguage('en-US'), 'USD')
  assert.equal(currencyForLanguage('pt-BR'), 'EUR')
  assert.equal(currencyForLanguage('ja-JP'), 'JPY')
  assert.equal(currencyForLanguage('ar'), 'SAR')
  assert.equal(currencyForLanguage('xx'), null)
  assert.equal(currencyForLanguage(null), null)
})
