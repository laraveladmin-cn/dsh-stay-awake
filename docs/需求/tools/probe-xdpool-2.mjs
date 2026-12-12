#!/usr/bin/env node
/**
 * xdpool 计费合并规则探针（第二轮）
 *
 * 第一轮发现：3 次 1.2 秒间隔的调用 → spend/report 只 +1 条 requests、扣费 0。
 * 本轮区分三种可能：
 *
 *   A. 时间窗聚合   → 拉开间隔后 requests 应按调用数增长
 *   B. 按 turn 聚合 → 无论间隔都按逻辑轮聚合
 *   C. 只记首条     → 永远只 +1
 *
 * 方法：同样的调用次数，两轮对照 —— 一轮紧凑（1.2s），一轮松散（--spacing 35s）。
 *
 * 用法：
 *   node probe-xdpool-2.mjs --calls 3 --spacing 35 --wait 200
 *   node probe-xdpool-2.mjs --calls 3 --spacing 1   --wait 150   # 紧凑对照
 *
 * ⚠️ 每次调用真实消耗积分（模型本身很小，实测 3 次约 0.0015 权重）。
 */

const HOST = process.env.XDPOOL_HOST ?? 'http://127.0.0.1:62811'
const HEADERS = { origin: HOST, 'content-type': 'application/json' }

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`)
  if (i < 0) return fallback
  const next = process.argv[i + 1]
  return next === undefined || next.startsWith('--') ? true : next
}

const CALLS = Math.max(0, Number(arg('calls', 3)))
const SPACING = Math.max(0, Number(arg('spacing', 35)))
const WAIT_SECONDS = Math.max(0, Number(arg('wait', 200)))
const MODEL = String(arg('model', 'deepseek-v4.1-flash'))
const PROVIDER = String(arg('provider', 'xdpool'))
const POLL_MS = 15_000

/** 与需求文档附录 A 一致的系数表。 */
const RATES = {
  'deepseek-v4.1-flash': { input: 14.29, cache: 0.29, output: 57.1 },
  'glm-5.3': { input: 160, cache: 40, output: 560 },
  'kimi-k3-1': { input: 485.71, cache: 48.57, output: 2428.6 },
}

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
const fmt = (v, d = 4) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(d) : '—')

async function getJson(path) {
  const response = await fetch(`${HOST}${path}`, { headers: HEADERS })
  if (!response.ok) throw new Error(`${path} -> ${response.status}`)
  return await response.json()
}

async function postJson(path, body) {
  const response = await fetch(`${HOST}${path}`, {
    method: 'POST', headers: HEADERS, body: JSON.stringify(body),
  })
  const text = await response.text()
  let parsed = null
  try { parsed = JSON.parse(text) } catch { /* 保留原文 */ }
  return { ok: response.ok, status: response.status, body: parsed, raw: text.slice(0, 200) }
}

function localDayKey(date = new Date()) {
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${m}-${d}`
}

/** 该模型当日权威扣费（跨账号求和）。 */
function modelSpend(report, model, dayKey) {
  let spent = 0
  let requests = 0
  for (const account of report.accounts ?? []) {
    const row = account.days?.[dayKey]?.models?.[model]
    if (row === undefined) continue
    spent += Number(row.spent) || 0
    requests += Number(row.requests) || 0
  }
  return { spent: Math.round(spent * 1e4) / 1e4, requests }
}

/** /usage 里该模型的调用数与公式权重。 */
function usageOf(usage, model) {
  const rate = RATES[model]
  let calls = 0
  let weight = 0
  let fresh = 0
  let cached = 0
  let out = 0
  for (const entry of Array.isArray(usage.entries) ? usage.entries : []) {
    if (entry.model !== model) continue
    const u = entry.usage ?? {}
    const f = Math.max(0, (Number(u.inputTokens) || 0) - (Number(u.cachedTokens) || 0))
    const c = Number(u.cachedTokens) || 0
    const o = Number(u.outputTokens) || 0
    calls += 1
    fresh += f; cached += c; out += o
    if (rate !== undefined) weight += (f * rate.input + c * rate.cache + o * rate.output) / 1e6
  }
  return { calls, weight: Math.round(weight * 1e6) / 1e6, fresh, cached, out }
}

async function snapshot(label) {
  const [report, usage] = await Promise.all([
    getJson('/dsh-xdpool/spend/report?days=1&refresh=1'),
    getJson('/dsh-xdpool/usage'),
  ])
  const spend = modelSpend(report, MODEL, localDayKey())
  const use = usageOf(usage, MODEL)
  const snap = { label, at: new Date().toISOString(), spend, use }
  console.log(`[${label}] spent=${fmt(spend.spent)} requests=${spend.requests} | calls=${use.calls} weight=${fmt(use.weight, 6)}`)
  return snap
}

const diff = (a, b) => ({
  spent: Math.round((a.spend.spent - b.spend.spent) * 1e4) / 1e4,
  requests: a.spend.requests - b.spend.requests,
  calls: a.use.calls - b.use.calls,
  weight: Math.round((a.use.weight - b.use.weight) * 1e6) / 1e6,
  fresh: a.use.fresh - b.use.fresh,
  out: a.use.out - b.use.out,
})

async function fire(index) {
  const result = await postJson('/dsh-xdpool/model/test', { provider: PROVIDER, model: MODEL })
  const ok = result.ok && result.body?.ok !== false
  const detail = result.body === null ? result.raw.replaceAll('\n', ' ') : JSON.stringify(result.body)
  console.log(`  调用 #${index} @ ${new Date().toLocaleTimeString()}  ${ok ? 'OK' : 'FAIL'}  ${detail.slice(0, 120)}`)
  return ok
}

/** 等到「requests 不再变化」或超时，返回最终快照与所花时间。 */
async function waitSettled(base, expectCalls, deadlineMs) {
  let last = null
  let lastReq = -1
  let stable = 0
  let elapsed = 0
  const start = Date.now()
  while (Date.now() < deadlineMs) {
    await sleep(POLL_MS)
    const snap = await snapshot(`轮询 +${Math.round((Date.now() - start) / 1000)}s`)
    const d = diff(snap, base)
    elapsed = Math.round((Date.now() - start) / 1000)
    if (d.requests === lastReq) stable += 1
    else { stable = 0; lastReq = d.requests }
    last = { snap, d, elapsed }
    // 已捕获全部调用 且 requests 连续两次不变 → 认为结算完成
    if (d.calls >= expectCalls && stable >= 2) break
  }
  return last
}

async function main() {
  console.log('=== xdpool 合并规则探针（第二轮）===')
  console.log(`model=${MODEL}  calls=${CALLS}  spacing=${SPACING}s  wait=${WAIT_SECONDS}s\n`)

  const base = await snapshot('基线')
  if (CALLS === 0) return

  console.log(`\n--- 发起 ${CALLS} 次调用，间隔 ${SPACING}s ---`)
  const startedAt = Date.now()
  let ok = 0
  for (let i = 1; i <= CALLS; i += 1) {
    if (await fire(i)) ok += 1
    if (i < CALLS) await sleep(SPACING * 1000)
  }
  console.log(`  成功 ${ok}/${CALLS}，总耗时 ${Math.round((Date.now() - startedAt) / 1000)}s`)

  const settled = await waitSettled(base, ok, Date.now() + WAIT_SECONDS * 1000)
  if (settled === null) { console.log('未采集到轮询结果'); return }

  const d = settled.d
  console.log('\n=== 本轮结果 ===')
  console.log(`  成功调用         ${ok}`)
  console.log(`  Δcalls (usage)   ${d.calls}`)
  console.log(`  Δrequests        ${d.requests}`)
  console.log(`  Δspent           ${fmt(d.spent)}`)
  console.log(`  Δweight          ${fmt(d.weight, 6)}`)
  console.log(`  Δfresh/Δout      ${d.fresh} / ${d.out}`)
  console.log('')
  console.log(`  requests/calls = ${d.calls > 0 ? fmt(d.requests / d.calls, 3) : '—'}`)
  console.log('  判读：')
  if (d.requests >= ok) console.log('    → requests ≈ 调用数：**按调用计费**，时间间隔无关')
  else if (d.requests === 1 && ok > 1) console.log('    → requests 恒为 1：**按 turn/会话聚合**，与间隔无关')
  else if (d.requests === 0) console.log('    → requests 未增长：**结算严重滞后**，不能用于实时分母')
  else console.log(`    → requests ${d.requests} < 调用 ${ok}：**部分聚合**，规则待定`)
  if (d.spent === 0 && d.weight > 0) console.log('    → spent 增量为 0：**小请求不计费**（或未达阈值）')
}

main().catch((error) => { console.error('探针失败：', error?.message ?? error); process.exitCode = 1 })
