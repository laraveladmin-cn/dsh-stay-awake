/**
 * Display currencies and their language defaults.
 *
 * Pricing rules stay in CNY/USD; every other display currency is converted
 * from the request-time/base amount with FX rates (ECB official first,
 * community fallback, built-in snapshot last). The client labels options with
 * `Intl.DisplayNames`, so this table only owns codes and symbols.
 */

export const CURRENCIES = Object.freeze({
  CNY: { symbol: '\u00a5', ecb: true },
  TWD: { symbol: 'NT$', ecb: false },
  HKD: { symbol: 'HK$', ecb: true },
  USD: { symbol: '$', ecb: true },
  EUR: { symbol: '\u20ac', ecb: true },
  GBP: { symbol: '\u00a3', ecb: true },
  JPY: { symbol: '\u00a5', ecb: true },
  KRW: { symbol: '\u20a9', ecb: true },
  INR: { symbol: '\u20b9', ecb: true },
  IDR: { symbol: 'Rp', ecb: true },
  THB: { symbol: '\u0e3f', ecb: true },
  VND: { symbol: '\u20ab', ecb: false },
  RUB: { symbol: '\u20bd', ecb: false },
  TRY: { symbol: '\u20ba', ecb: true },
  PLN: { symbol: 'z\u0142', ecb: true },
  SAR: { symbol: 'SR', ecb: false },
  AED: { symbol: '\u062f.\u0625', ecb: false },
  BRL: { symbol: 'R$', ecb: true },
})

export const CURRENCY_CODES = Object.freeze(Object.keys(CURRENCIES))

/** Default display currency for each shipped interface language. */
export const LANGUAGE_CURRENCY = Object.freeze({
  zh: 'CNY',
  'zh-Hant': 'TWD',
  en: 'USD',
  ar: 'SAR',
  de: 'EUR',
  es: 'EUR',
  fr: 'EUR',
  hi: 'INR',
  id: 'IDR',
  it: 'EUR',
  ja: 'JPY',
  ko: 'KRW',
  nl: 'EUR',
  pl: 'PLN',
  pt: 'EUR',
  ru: 'RUB',
  th: 'THB',
  tr: 'TRY',
  vi: 'VND',
})

/** Whether a currency code is served by the display layer. */
export function isCurrency(code) {
  return typeof code === 'string' && Object.prototype.hasOwnProperty.call(CURRENCIES, code)
}

/**
 * Collapse a language tag (`zh-TW`, `pt-BR`, `en-US`…) onto our 19 locales and
 * return its default display currency.
 */
export function currencyForLanguage(language) {
  if (typeof language !== 'string') return null
  const tag = language.trim().toLowerCase().replaceAll('_', '-')
  if (tag === '') return null
  if (tag === 'zh-tw' || tag === 'zh-hk' || tag === 'zh-hant' || tag === 'zh-mo') return LANGUAGE_CURRENCY['zh-Hant']
  if (tag === 'zh' || tag.startsWith('zh-')) return LANGUAGE_CURRENCY.zh
  const base = tag.split('-')[0]
  return LANGUAGE_CURRENCY[base] ?? null
}
