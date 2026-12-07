/**
 * Public price/FX/calendar source adapters.
 *
 * All fetches are bounded: HTTPS only (unless the local debug switch is on),
 * a hard timeout, a per-source byte cap, and an abortable body read. Parsers
 * are pure and return normalized rules/facts; the service owns cache and
 * carry-forward semantics.
 */

import { normalizeRule } from './pricing.js'

export const DEEPSEEK_CNY_URL = 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing.md'
export const DEEPSEEK_USD_URL = 'https://api-docs.deepseek.com/quick_start/pricing.md'
export const DEEPSEEK_HTML_URL = 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing/'
export const ECB_URL = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml'
export const COMMUNITY_FX_URL = 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json'
export const HOLIDAY_CN_BASE = 'https://cdn.jsdelivr.net/gh/NateScarlet/holiday-cn@master'
export const LITELLM_URL = 'https://cdn.jsdelivr.net/gh/BerriAI/litellm@main/model_prices_and_context_window.json'
export const OPENROUTER_URL = 'https://openrouter.ai/api/v1/models'

export function beijingDate(ms = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(ms))
  const map = Object.fromEntries(parts.filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]))
  return `${map.year}-${map.month}-${map.day}`
}

/**
 * Fetch text with a timeout and a byte cap. Throws on non-2xx, wrong type,
 * oversized payload, or abort.
 */
export async function fetchText(url, {
  fetchImpl = globalThis.fetch,
  timeoutMs = 15_000,
  maxBytes = 1_000_000,
  allowInsecure = false,
  signal = null,
} = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('fetch-unavailable')
  if (!(allowInsecure ? /^https?:\/\//u.test(url) : /^https:\/\//u.test(url))) throw new Error('insecure-url')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('timeout')), timeoutMs)
  const onAbort = () => controller.abort(new Error('cancelled'))
  signal?.addEventListener?.('abort', onAbort, { once: true })
  try {
    const response = await fetchImpl(url, {
      signal: controller.signal,
      credentials: 'omit',
      headers: { accept: 'text/html,application/xhtml+xml,application/json,text/plain;q=0.9,*/*;q=0.5' },
    })
    if (!response.ok) throw new Error(`http-${response.status}`)
    const declared = Number(response.headers.get('content-length') ?? 0)
    if (Number.isFinite(declared) && declared > maxBytes) throw new Error('too-large')
    const buffer = await response.arrayBuffer()
    if (buffer.byteLength > maxBytes) throw new Error('too-large')
    return new TextDecoder('utf-8').decode(buffer)
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener?.('abort', onAbort)
  }
}

function numberFromCell(value) {
  if (typeof value !== 'string') return undefined
  const cleaned = value.replace(/<[^>]+>/gu, '').replace(/[$,\s元]/gu, '')
  const match = /-?\d+(?:\.\d+)?/u.exec(cleaned)
  return match === null ? undefined : Number(match[0])
}

function tableRows(markdown) {
  const rows = []
  for (const line of String(markdown).split('\n')) {
    if (!line.trim().startsWith('|')) continue
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim())
    if (cells.length >= 2) rows.push(cells)
  }
  return rows
}

const FLASH_MODELS = ['deepseek-flash', 'deepseek-v4-flash', 'deepseek-v4-flash-vision-exp', 'deepseek-chat', 'deepseek-v3*']
const PRO_MODELS = ['deepseek-v4-pro', 'deepseek-reasoner', 'deepseek-r1*']

/**
 * Parse the official DeepSeek markdown price table. The table has one column
 * per model and rows for cache hit/miss/output × off-peak/peak.
 * @returns {{ rows: Record<string, Record<string, Record<string, number>>>, error?: string }}
 */
export function parseDeepSeekMarkdown(markdown, currency) {
  const rows = tableRows(markdown)
  const header = rows.find((cells) => cells.some((cell) => cell.includes('deepseek-flash')))
  if (header === undefined) return { rows: {}, error: 'no-model-header' }
  const flashIndex = header.findIndex((cell) => cell.includes('deepseek-flash'))
  const proIndex = header.findIndex((cell) => cell.includes('deepseek-v4-pro'))
  if (flashIndex < 0 || proIndex < 0) return { rows: {}, error: 'no-model-columns' }
  const result = {
    flash: { miss: {}, hit: {}, out: {} },
    pro: { miss: {}, hit: {}, out: {} },
  }
  for (const cells of rows) {
    const text = cells.join(' ').toLowerCase()
    if (!/缓存命中|cache hit|缓存未命中|cache miss|缓存写|输出|output/u.test(text)) continue
    const period = /空闲|off-peak|off peak/u.test(text) ? 'offpeak' : /高峰|peak/u.test(text) ? 'peak' : null
    if (period === null) continue
    const kind = /缓存命中|cache hit/u.test(text) ? 'hit'
      : /缓存未命中|cache miss/u.test(text) ? 'miss'
        : /输出|output/u.test(text) ? 'out'
          : null
    if (kind === null) continue
    const flash = numberFromCell(cells[flashIndex])
    const pro = numberFromCell(cells[proIndex])
    if (flash !== undefined) result.flash[kind][period] = flash
    if (pro !== undefined) result.pro[kind][period] = pro
  }
  const valid = result.flash.miss.peak !== undefined && result.pro.miss.peak !== undefined
  return valid ? { rows: result, currency } : { rows: {}, error: 'missing-prices' }
}

/**
 * Build normalized DeepSeek rules from the CNY and USD tables (either may be
 * missing; an explicit other-currency table is optional).
 */
export function deepseekRules(cny, usd, { effectiveFrom, timezone = 'Asia/Shanghai', workdayRule = 'official' }) {
  const rules = []
  const build = (models, key, label) => {
    if (key === 'flash' && cny?.rows?.flash === undefined) return
    const c = cny?.rows?.[key]
    const u = usd?.rows?.[key]
    const peak = c?.miss?.peak ?? u?.miss?.peak
    if (peak === undefined) return
    rules.push(normalizeRule({
      match: { provider: 'deepseek', model: models },
      currency: 'CNY',
      unitSize: 1_000_000,
      prices: {
        inputMiss: c?.miss?.peak,
        inputHit: c?.hit?.peak,
        cacheWrite: 0,
        output: c?.out?.peak,
      },
      pricesUsd: u === undefined ? undefined : {
        inputMiss: u?.miss?.peak,
        inputHit: u?.hit?.peak,
        cacheWrite: 0,
        output: u?.out?.peak,
      },
      peak: {
        windows: [{ start: '09:00', end: '12:00' }, { start: '14:00', end: '18:00' }],
        rule: workdayRule,
        timezone,
        offPeakFactor: 0.5,
      },
      source: 'official',
      effectiveFrom,
      label,
      officialUrl: DEEPSEEK_CNY_URL,
    }, { timezone, workdayRule, source: 'official', effectiveFrom }))
  }
  build(FLASH_MODELS, 'flash', 'DeepSeek Flash')
  build(PRO_MODELS, 'pro', 'DeepSeek V4 Pro')
  return rules.filter(Boolean)
}

/**
 * Parse the ECB daily XML and derive USD per CNY from EUR crosses.
 * @returns {{ date: string, usdPerCny: number, usd: number, cny: number, source: string }}
 */
export function parseEcbXml(xml) {
  const text = String(xml)
  const dateMatch = /<Cube[^>]*time=['"](\d{4}-\d{2}-\d{2})['"]/u.exec(text)
  const usdMatch = /<Cube[^>]*currency=['"]USD['"][^>]*rate=['"]([\d.]+)['"]/u.exec(text)
  const cnyMatch = /<Cube[^>]*currency=['"]CNY['"][^>]*rate=['"]([\d.]+)['"]/u.exec(text)
  if (usdMatch === null || cnyMatch === null) throw new Error('ecb-currency-missing')
  const usd = Number(usdMatch[1])
  const cny = Number(cnyMatch[1])
  const date = dateMatch?.[1]
  if (!Number.isFinite(usd) || !Number.isFinite(cny) || usd <= 0 || cny <= 0 || !date) throw new Error('ecb-invalid')
  const usdPerCny = usd / cny
  if (!(usdPerCny >= 0.01 && usdPerCny <= 10)) throw new Error('ecb-out-of-range')
  // Every ECB quote is "1 EUR = rate X", so USD per one unit is
  // usdRate / rate; EUR itself is usdRate and USD is 1 by construction.
  const rates = { USD: 1, EUR: usd }
  for (const match of text.matchAll(/<Cube[^>]*currency=['"]([A-Z]{3})['"][^>]*rate=['"]([\d.]+)['"]/gu)) {
    const code = match[1]
    const rate = Number(match[2])
    if (code === 'USD' || code === 'EUR' || !Number.isFinite(rate) || rate <= 0) continue
    const perUsd = usd / rate
    if (perUsd > 0 && perUsd < 100_000) rates[code] = perUsd
  }
  return { date, usdPerCny, usd, cny, rates, source: 'ecb' }
}

/** Parse the community currency-api payload (`{date, usd:{code: unitsPerUsd}}`). */
export function parseCurrencyApi(json) {
  const rates = { USD: 1 }
  const table = json !== null && typeof json === 'object' && json.usd !== null && typeof json.usd === 'object' ? json.usd : null
  if (table === null) throw new Error('currency-api-invalid')
  for (const [code, value] of Object.entries(table)) {
    if (!/^[a-z]{3}$/u.test(code)) continue
    const rate = Number(value)
    if (!Number.isFinite(rate) || rate <= 0) continue
    const perUsd = 1 / rate
    if (perUsd > 0 && perUsd < 100_000) rates[code.toUpperCase()] = perUsd
  }
  if (Object.keys(rates).length < 2) throw new Error('currency-api-empty')
  const date = typeof json.date === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(json.date) ? json.date : null
  return { date, rates, source: 'community' }
}

/** Parse holiday-cn's annual JSON (community fallback / official URL index). */
export function parseHolidayCn(json, year) {
  const days = Array.isArray(json?.days) ? json.days : []
  const holidays = []
  const workdays = []
  for (const day of days) {
    if (typeof day?.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(day.date)) continue
    if (day.isOffDay === true) holidays.push(day.date)
    else if (day.isOffDay === false) workdays.push(day.date)
  }
  const papers = Array.isArray(json?.papers) ? json.papers.filter((url) => typeof url === 'string' && /^https:\/\//u.test(url)) : []
  return { year, holidays, workdays, papers }
}

/** Extract readable text from a gov.cn HTML notice. */
function noticeText(html) {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/giu, ' ')
    .replace(/<style[\s\S]*?<\/style>/giu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&nbsp;/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
}

/**
 * Parse a State Council holiday notice. Sentences containing 放假 contribute
 * holidays (single days and ranges); sentences containing 上班 contribute
 * make-up workdays. The year comes from the notice title/body.
 * @returns {{ year: number, holidays: string[], workdays: string[] }}
 */
export function parseGovNotice(html) {
  const full = noticeText(html)
  const bodyStart = full.indexOf('经国务院批准')
  const signature = bodyStart >= 0 ? full.indexOf('国务院办公厅', bodyStart) : -1
  const body = bodyStart >= 0
    ? full.slice(bodyStart, signature > bodyStart ? signature : undefined)
    : full
  const yearMatch = /(20\d{2})年/u.exec(full)
  const year = yearMatch === null ? null : Number(yearMatch[1])
  if (year === null) throw new Error('gov-year-missing')
  const holidays = new Set()
  const workdays = new Set()
  const key = (month, day) => `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  const dateRe = /(\d{1,2})月(\d{1,2})日/gu
  const sentences = body.split(/[。；;]/u)
  for (const sentence of sentences) {
    if (!sentence.includes('放假') && !sentence.includes('上班')) continue
    dateRe.lastIndex = 0
    const matches = [...sentence.matchAll(dateRe)].map((match) => [Number(match[1]), Number(match[2])])
    if (matches.length === 0) continue
    if (sentence.includes('上班')) {
      for (const [month, day] of matches) workdays.add(key(month, day))
      continue
    }
    const rangeMatch = /(\d{1,2})月(\d{1,2})日[^至]{0,40}?至\s*(?:(\d{1,2})月)?(\d{1,2})日/u.exec(sentence)
    if (rangeMatch === null) {
      for (const [month, day] of matches) holidays.add(key(month, day))
      continue
    }
    const startMonth = Number(rangeMatch[1])
    const startDay = Number(rangeMatch[2])
    const endMonth = rangeMatch[3] === undefined ? startMonth : Number(rangeMatch[3])
    const endDay = Number(rangeMatch[4])
    const startDate = Date.UTC(year, startMonth - 1, startDay)
    const endDate = Date.UTC(year, endMonth - 1, endDay)
    if (!(endDate >= startDate)) continue
    for (let time = startDate; time <= endDate; time += 86_400_000) {
      const date = new Date(time)
      holidays.add(key(date.getUTCMonth() + 1, date.getUTCDate()))
    }
  }
  return {
    year,
    holidays: [...holidays].sort(),
    workdays: [...workdays].sort(),
  }
}

/**
 * Parse LiteLLM's public model table into normalized USD rules. Only chat
 * models are considered; tiers come from the `*_above_*_tokens` fields.
 */
export function parseLiteLlm(json, { effectiveFrom } = {}) {
  if (json === null || typeof json !== 'object') throw new Error('litellm-invalid')
  const rules = []
  for (const [key, value] of Object.entries(json)) {
    if (value === null || typeof value !== 'object' || value.mode !== 'chat') continue
    const inputMiss = value.input_cost_per_token
    const output = value.output_cost_per_token
    if (typeof inputMiss !== 'number' || typeof output !== 'number') continue
    const inputHit = typeof value.cache_read_input_token_cost === 'number' ? value.cache_read_input_token_cost : inputMiss
    const cacheWrite = typeof value.cache_creation_input_token_cost === 'number' ? value.cache_creation_input_token_cost : 0
    if (inputMiss < 0 || output < 0 || inputMiss > 1e6 || output > 1e6) continue
    const provider = typeof value.litellm_provider === 'string' && value.litellm_provider.trim() !== ''
      ? value.litellm_provider.trim() : '*'
    const model = key.includes('/') ? key.slice(key.indexOf('/') + 1) : key
    rules.push(normalizeRule({
      match: { provider, model: [model] },
      currency: 'USD',
      unitSize: 1_000_000,
      prices: { inputMiss: inputMiss * 1e6, inputHit: inputHit * 1e6, cacheWrite: cacheWrite * 1e6, output: output * 1e6 },
      source: 'community',
      effectiveFrom,
      label: key,
    }, { timezone: 'Asia/Shanghai', workdayRule: 'official', source: 'community', effectiveFrom }))
  }
  if (rules.length === 0) throw new Error('litellm-empty')
  return rules
}

/** Fetch holiday-cn for one year, including its official notice URLs. */
export async function fetchHolidayCn(year, options) {
  const text = await fetchText(`${HOLIDAY_CN_BASE}/${year}.json`, { maxBytes: 1_000_000, timeoutMs: 10_000, ...options })
  return parseHolidayCn(JSON.parse(text), year)
}
