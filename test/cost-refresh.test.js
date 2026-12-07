import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, rmSync, existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

import { DEFAULTS } from '../lib/config.js'
import { createPricingService } from '../lib/cost/service.js'

const deepseek = `| 模型细节 | 模型 | 模型 | deepseek-flash(1) | deepseek-v4-pro |
| --- | --- | --- | --- | --- |
| 价格(2) | 百万tokens输入 / （缓存命中） | 空闲时段 | 0.02元 | 0.15元 |
| 价格(2) | 百万tokens输入 / （缓存命中） | 高峰时段 | 0.04元 | 0.30元 |
| 价格(2) | 百万tokens输入 / （缓存未命中） | 空闲时段 | 1元 | 4.5元 |
| 价格(2) | 百万tokens输入 / （缓存未命中） | 高峰时段 | 2元 | 9.0元 |
| 价格(2) | 百万tokens输出 | 空闲时段 | 4元 | 13.5元 |
| 价格(2) | 百万tokens输出 | 高峰时段 | 8元 | 27.0元 |`
const deepseekUsd = deepseek
  .replace('0.02元', '$0.003').replace('0.15元', '$0.022').replace('0.04元', '$0.006').replace('0.30元', '$0.044')
  .replace('1元', '$0.15').replace('4.5元', '$0.66').replace('2元', '$0.3').replace('9.0元', '$1.32')
  .replace('4元', '$0.6').replace('13.5元', '$1.98').replace('8元', '$1.2').replace('27.0元', '$3.96')
const ecb = `<?xml version="1.0"?><Envelope><Cube><Cube time='2026-12-04'><Cube currency='USD' rate='1.0801'/><Cube currency='CNY' rate='7.2049'/></Cube></Cube></Envelope>`
const notice = `<html><body><p>经国务院批准，现将2026年元旦、春节、清明节放假调休日期的具体安排通知如下。</p><p>一、元旦：1月1日（周四）至3日（周六）放假调休，共3天。1月4日（周日）上班。</p><p>二、春节：2月15日（周日）至23日（周一）放假调休，共9天。2月14日、2月28日上班。</p><p>三、清明节：4月4日（周六）至6日（周一）放假，共3天。</p><p>国务院办公厅 2025年11月4日</p></body></html>`
const holidayCn = (year) => JSON.stringify({ days: [{ date: `${year}-01-01`, isOffDay: true }, { date: `${year}-01-04`, isOffDay: false }], papers: [`https://www.gov.cn/notice-${year}`] })
const litellm = JSON.stringify({ 'openai/gpt-5': { mode: 'chat', litellm_provider: 'openai', input_cost_per_token: 0.000002, output_cost_per_token: 0.000008 } })
const communityFx = JSON.stringify({
  date: '2026-12-06',
  usd: { cny: 6.67, twd: 33.068, sar: 3.75, aed: 3.6725, vnd: 26_207.7, eur: 0.9233, jpy: 160.69 },
})
const deepseekUsdUrl = 'https://api-docs.deepseek.com/quick_start/pricing.md'

function fakeFetch(url) {
  const text = url.includes('pricing.md') ? (url === deepseekUsdUrl ? deepseekUsd : deepseek)
    : url.includes('eurofxref') ? ecb
      : url.includes('holiday-cn') ? holidayCn(url.match(/(\d{4})\.json/)[1])
        : url.includes('gov.cn') ? notice
          : url.includes('litellm') ? litellm
            : url.includes('currency-api') ? communityFx
              : null
  if (text === null) return Promise.resolve(new Response('not found', { status: 404 }))
  return Promise.resolve(new Response(text, { status: 200, headers: { 'content-type': 'text/plain' } }))
}

test('refresh assembles official prices, FX, calendar and community prices with cache', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsc-refresh-'))
  try {
    const service = createPricingService({ config: DEFAULTS, log: { warn() {} }, dataDir: dir, now: () => Date.parse('2026-12-07T00:00:00Z'), fetchImpl: fakeFetch })
    const result = await service.refresh()
    assert.equal(result.ok, true)
    const rule = service.resolveRule('deepseek', 'deepseek-flash', '2026-12-07')
    assert.equal(rule.source, 'official')
    assert.equal(rule.peak.rule, 'legal')
    assert.equal(service.fxAt('2026-12-07').usdPerCny, 1.0801 / 7.2049)
    assert.ok(service.calendar.isWorkday('2026-01-04', 'official') === false)
    assert.equal(service.status().sources.community.ok, true)
    assert.equal(service.status().fx.communityDate, '2026-12-06')
    assert.ok(Math.abs(service.status().fx.rates.TWD - 1 / 33.068) < 1e-9)
    assert.ok(service.status().fx.rates.JPY > 0)
    assert.ok(service.calendar.isWorkday('2026-01-04', 'legal') === true)
    assert.equal(service.resolveRule('openai', 'gpt-5', '2026-12-07')?.source, 'community')
    assert.ok(existsSync(join(dir, 'pricing-cache.json')))
    const reloaded = createPricingService({ config: DEFAULTS, log: { warn() {} }, dataDir: dir, now: () => Date.parse('2026-12-07T00:00:00Z'), fetchImpl: fakeFetch })
    assert.equal(reloaded.resolveRule('deepseek', 'deepseek-flash', '2026-12-07')?.source, 'official')
    // Cache round-trip must preserve peak windows (numeric minutes) and the
    // refreshed official calendar, and produce the same advertised revision.
    assert.deepEqual(reloaded.resolveRule('deepseek', 'deepseek-flash', '2026-12-07').peak.windows, [{ start: 540, end: 720 }, { start: 840, end: 1080 }])
    assert.equal(reloaded.calendar.isWorkday('2026-01-04', 'legal'), true)
    assert.equal(reloaded.status().fx.communityDate, '2026-12-06')
    assert.equal(reloaded.status().revision, service.status().revision)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a failed source keeps the previous/built-in rules and records the error', async () => {
  const service = createPricingService({
    config: DEFAULTS,
    log: { warn() {} },
    dataDir: null,
    now: () => Date.parse('2026-12-07T00:00:00Z'),
    fetchImpl: async () => { throw new Error('offline') },
  })
  const result = await service.refresh()
  assert.equal(result.ok, true)
  const status = service.status()
  assert.equal(status.sources.deepseek.ok, false)
  assert.equal(status.sources.ecb.ok, false)
  assert.ok(status.sources.deepseek.error.includes('offline'))
  assert.ok(service.resolveRule('deepseek', 'deepseek-flash', '2026-12-07'))
})

test('refreshed calendar is restored from the cache without a network refresh', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsc-calendar-cache-'))
  try {
    writeFileSync(join(dir, 'pricing-cache.json'), JSON.stringify({
      format: 1,
      fetchedAt: Date.parse('2026-12-07T00:00:00Z'),
      snapshots: [],
      fx: [{ date: '2026-12-04', usdPerCny: 0.14991, source: 'ecb' }],
      calendar: { holidays: ['2030-01-01'], workdays: ['2030-01-05'] },
    }), 'utf8')
    const service = createPricingService({ config: DEFAULTS, log: { warn() {} }, dataDir: dir, now: () => Date.parse('2026-12-07T00:00:00Z') })
    assert.ok(service.calendar.coveredYears().includes(2030))
    assert.equal(service.calendar.isWorkday('2030-01-01', 'legal'), false)
    assert.equal(service.calendar.isWorkday('2030-01-05', 'legal'), true)
    assert.equal(service.status().stale, false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
