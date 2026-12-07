import assert from 'node:assert/strict'
import test from 'node:test'

import {
  parseDeepSeekMarkdown, deepseekRules, parseEcbXml, parseHolidayCn,
  parseGovNotice, parseLiteLlm, parseCurrencyApi, fetchText,
} from '../lib/cost/sources.js'

const deepseekMd = `
| 模型细节 | 模型 | 模型 | deepseek-flash(1) | deepseek-v4-pro |
| --- | --- | --- | --- | --- |
| 价格(2) | 百万tokens输入 / （缓存命中） | 空闲时段 | 0.02元 | 0.15元 |
| 价格(2) | 百万tokens输入 / （缓存命中） | 高峰时段 | 0.04元 | 0.30元 |
| 价格(2) | 百万tokens输入 / （缓存未命中） | 空闲时段 | 1元 | 4.5元 |
| 价格(2) | 百万tokens输入 / （缓存未命中） | 高峰时段 | 2元 | 9.0元 |
| 价格(2) | 百万tokens输出 | 空闲时段 | 4元 | 13.5元 |
| 价格(2) | 百万tokens输出 | 高峰时段 | 8元 | 27.0元 |
`

const deepseekUsdMd = deepseekMd
  .replace('0.02元', '$0.003').replace('0.15元', '$0.022').replace('0.04元', '$0.006').replace('0.30元', '$0.044')
  .replace('1元', '$0.15').replace('4.5元', '$0.66').replace('2元', '$0.3').replace('9.0元', '$1.32')
  .replace('4元', '$0.6').replace('13.5元', '$1.98').replace('8元', '$1.2').replace('27.0元', '$3.96')

const ecbXml = `<?xml version="1.0" encoding="UTF-8"?><gesmes:Envelope><Cube><Cube time='2026-12-04'><Cube currency='USD' rate='1.0801'/><Cube currency='CNY' rate='7.2049'/></Cube></Cube></gesmes:Envelope>`

test('DeepSeek markdown tables parse into CNY/USD built-in-shaped rules', () => {
  const cny = parseDeepSeekMarkdown(deepseekMd, 'CNY')
  const usd = parseDeepSeekMarkdown(deepseekUsdMd, 'USD')
  const rules = deepseekRules(cny, usd, { effectiveFrom: '2026-12-07' })
  assert.equal(rules.length, 2)
  assert.deepEqual(rules[0].prices, { inputMiss: 2, inputHit: 0.04, cacheWrite: 0, output: 8 })
  assert.deepEqual(rules[0].pricesUsd, { inputMiss: 0.3, inputHit: 0.006, cacheWrite: 0, output: 1.2 })
  assert.equal(rules[0].peak.rule, 'official')
  assert.equal(rules[0].source, 'official')
  assert.equal(rules[1].prices.output, 27)
})

test('ECB XML derives USD per CNY from EUR crosses', () => {
  const rate = parseEcbXml(ecbXml)
  assert.equal(rate.date, '2026-12-04')
  assert.equal(rate.usd, 1.0801)
  assert.equal(rate.cny, 7.2049)
  assert.ok(Math.abs(rate.usdPerCny - 1.0801 / 7.2049) < 1e-12)
  assert.equal(rate.rates.USD, 1)
  assert.equal(rate.rates.EUR, 1.0801)
  assert.ok(Math.abs(rate.rates.CNY - 1.0801 / 7.2049) < 1e-12)
  assert.throws(() => parseEcbXml('<xml/>'), /ecb-currency-missing/)
})

test('holiday-cn JSON maps days/papers', () => {
  const value = parseHolidayCn({ days: [{ date: '2026-01-01', isOffDay: true }, { date: '2026-01-04', isOffDay: false }], papers: ['https://www.gov.cn/x'] }, 2026)
  assert.deepEqual(value.holidays, ['2026-01-01'])
  assert.deepEqual(value.workdays, ['2026-01-04'])
  assert.deepEqual(value.papers, ['https://www.gov.cn/x'])
})

test('a State Council notice parses ranges, single days and make-up workdays', () => {
  const html = `<html><body><h1>国务院办公厅关于2026年部分节假日安排的通知</h1><p>经国务院批准，现将2026年元旦、春节、清明节、劳动节、端午节、中秋节和国庆节放假调休日期的具体安排通知如下。</p><p>一、元旦：1月1日（周四）至3日（周六）放假调休，共3天。1月4日（周日）上班。</p><p>二、春节：2月15日（农历腊月二十八、周日）至23日（农历正月初七、周一）放假调休，共9天。2月14日（周六）、2月28日（周六）上班。</p><p>三、清明节：4月4日（周六）至6日（周一）放假，共3天。</p><p>四、国庆节：10月1日（周四）至7日（周三）放假调休，共7天。9月20日（周日）、10月10日（周六）上班。</p><p>国务院办公厅 2025年11月4日</p></body></html>`
  const value = parseGovNotice(html)
  assert.equal(value.year, 2026)
  assert.deepEqual(value.holidays.slice(0, 4), ['2026-01-01', '2026-01-02', '2026-01-03', '2026-02-15'])
  assert.ok(value.holidays.includes('2026-02-23'))
  assert.ok(value.holidays.includes('2026-10-07'))
  assert.ok(!value.holidays.includes('2026-11-04'))
  assert.deepEqual(value.workdays, ['2026-01-04', '2026-02-14', '2026-02-28', '2026-09-20', '2026-10-10'])
})

test('LiteLLM chat entries become USD rules and skip non-chat/non-token entries', () => {
  const rules = parseLiteLlm({
    'openai/gpt-5': { mode: 'chat', litellm_provider: 'openai', input_cost_per_token: 0.000002, output_cost_per_token: 0.000008, cache_read_input_token_cost: 0.0000002 },
    'embedding': { mode: 'embedding', litellm_provider: 'openai', input_cost_per_token: 0.0000001, output_cost_per_token: 0 },
    'bad': { mode: 'chat', litellm_provider: 'x' },
  }, { effectiveFrom: '2026-12-07' })
  assert.equal(rules.length, 1)
  assert.equal(rules[0].match.provider, 'openai')
  assert.equal(rules[0].match.model[0], 'gpt-5')
  assert.equal(rules[0].prices.inputMiss, 2)
  assert.equal(rules[0].prices.output, 8)
  assert.ok(Math.abs(rules[0].prices.inputHit - 0.2) < 1e-9)
})

test('fetchText enforces HTTPS, timeout and max bytes', async () => {
  const calls = []
  const fake = async (url) => {
    calls.push(url)
    return new Response('hello', { status: 200, headers: { 'content-type': 'text/plain' } })
  }
  assert.equal(await fetchText('https://example.com/a', { fetchImpl: fake }), 'hello')
  await assert.rejects(fetchText('http://example.com/a', { fetchImpl: fake }), /insecure-url/)
  await assert.rejects(fetchText('https://example.com/a', { fetchImpl: async () => new Response('x', { status: 500 }) }), /http-500/)
  await assert.rejects(fetchText('https://example.com/a', { fetchImpl: async () => new Response('abcdef', { status: 200 }), maxBytes: 2 }), /too-large/)
  assert.equal(calls.length, 1)
})

test('community currency-api fills the currencies the ECB does not publish', () => {
  const rates = parseCurrencyApi({
    date: '2026-12-06',
    usd: { cny: 7.2, twd: 32, sar: 3.75, aed: 3.6725, vnd: 26_000, eur: 0.92, notacode: 1 },
  })
  assert.equal(rates.date, '2026-12-06')
  assert.equal(rates.rates.USD, 1)
  assert.ok(Math.abs(rates.rates.CNY - 1 / 7.2) < 1e-12)
  assert.ok(Math.abs(rates.rates.TWD - 1 / 32) < 1e-12)
  assert.ok(Math.abs(rates.rates.SAR - 1 / 3.75) < 1e-12)
  assert.equal(rates.rates.NOTACODE, undefined)
  assert.throws(() => parseCurrencyApi({}), /currency-api-invalid/)
  assert.throws(() => parseCurrencyApi({ usd: {} }), /currency-api-empty/)
})
