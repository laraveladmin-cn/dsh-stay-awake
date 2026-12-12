#!/usr/bin/env node
/**
 * xdpool 计费口径探针
 *
 * 回答一个决定性问题：spend/report 的 spent/requests 与 /usage 的
 * calls/权重 是否覆盖**同一批调用**？
 *
 * 方法：制造 N 次受控的真实调用，然后分别读取两个接口的**增量**，
 * 比较 requests 增量与 calls 增量。
 *
 * 用法：
 *   node probe-xdpool.mjs --calls 3 --model deepseek-v4.1-flash
 *   node probe-xdpool.mjs --baseline-only      # 只采基线，不产生调用
 *   node probe-xdpool.mjs --wait 180           # 调用后等待仪表结算的秒数
 *
 * ⚠️ 每次 --calls N 都会真实消耗积分（约 0.3–3 积分/次，视模型与上下文）。
 *
 * 判定：
 *   Δrequests ≈ Δcalls  → 仪表按物理调用计费，分摊方案成立
 *   Δrequests << Δcalls → 仪表按聚合请求计费，分摊分母错，方案需降级
 *   Δrequests === 0     → 仪表严重滞后，无法用天级数据做分母
 */

const HOST = process.env.XDPOOL_HOST ?? 'http://127.0.0.1:62811'
const SESSION_HEADER = { origin: HOST, 'content-type': 'application/json' }

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`)
  if (index < 0) return fallback
  const next = process.argv[index + 1]
  if (next === undefined || next.startsWith('--')) return true
  return next
}

const CALLS = Math.max(0, Number(arg('calls', 3)))
const MODEL = String(arg('model', 'deepseek-v4.1-flash'))
const PROVIDER = String(arg('provider', 'xdpool'))
const WAIT_SECONDS = Math.max(0, Number(arg('wait', 180)))
const BASELINE_ONLY = arg('baseline-only', false) === true
const POLL_MS = 15_000

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })

async function getJson(path) {
  const response = await fetch(`${HOST}${path}`, { headers: SESSION_HEADER })
  if (!response.ok) throw new Error(`${path} -> HTTP ${response.status}`)
  return await response.json()
}

async function postJson(path, body) {
  const response = await fetch(`${HOST}${path}`, {
    method: 'POST',
    headers: SESSION_HEADER,
    body: JSON.stringify(body),
  })
  const text = await response.text()
  let parsed = null
  try { parsed = JSON.parse(text) } catch { /* 非 JSON 由调用方判断 */ }
  return { ok: response.ok, status: response.status, body: parsed, raw: text.slice(0, 400) }
}

/** 当日（本地日）该模型的权威扣费。多账号求和。 */
function daySpend(report, model, dayKey) {
  let spent = 0
  let requests = 0
  const accounts = []
  for (const account of report.accounts ?? []) {
    const day = account.days?.[dayKey]
    if (day === undefined) continue
    const row = day.models?.[model]
    if (row === undefined) continue
    spent += Number(row.spent) || 0
    requests += Number(row.requests) || 0
    accounts.push({ label: account.label, spent: row.spent, requests: row.requests })
  }
  return { spent: Math.round(spent * 1e4) / 1e4, requests, accounts }
}

/** /usage 全量快照：总调用数、按模型权重和、按 (账号,模型) 分布。 */
function usageSnapshot(usage, rates) {
  const entries = Array.isArray(usage.entries) ? usage.entries : []
  const byKey = new Map()
  let weightAll = 0
  for (const entry of entries) {
    const model = entry.model ?? ''
    const account = entry.account ?? ''
    const rate = rates[model]
    const usageRow = entry.usage ?? {}
    const fresh = Math.max(0, (Number(usageRow.inputTokens) || 0) - (Number(usageRow.cachedTokens) || 0))
    const cached = Number(usageRow.cachedTokens) || 0
    const out = Number(usageRow.outputTokens) || 0
    const weight = rate === undefined ? 0 : (fresh * rate.input + cached * rate.cache + out * rate.output) / 1e6
    weightAll += weight
    const key = `${account}|${model}`
    const bucket = byKey.get(key) ?? { account, model, calls: 0, fresh: 0, cached: 0, out: 0, weight: 0 }
    bucket.calls += 1
    bucket.fresh += fresh
    bucket.cached += cached
    bucket.out += out
    bucket.weight += weight
    byKey.set(key, bucket)
  }
  return {
    samples: Number(usage.samples) || entries.length,
    calls: Number(usage.calls) || entries.length,
    weightAll: Math.round(weightAll * 1e6) / 1e6,
    rows: [...byKey.values()].map((row) => ({ ...row, weight: Math.round(row.weight * 1e6) / 1e6 })),
  }
}

function localDayKey(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** RATE_TABLE 快照（与需求文档附录 A 一致）。缺系数的模型权重记 0。 */
const RATES = {
  'deepseek-v4.1-flash': { input: 14.29, cache: 0.29, output: 57.1 },
  'space-bunny': { input: 15, cache: 3, output: 60 },
  'minimax-m3.1-flash': { input: 28.57, cache: 2.86, output: 114.3 },
  'glm-5.3-flash': { input: 14.86, cache: 4.29, output: 52 },
  'mimo-v2.6-pro': { input: 85.71, cache: 0.71, output: 171.4 },
  'hy4-preview': { input: 142.86, cache: 5.71, output: 285.7 },
  'step-5-preview': { input: 120, cache: 12, output: 342.9 },
  'deepseek-v4-pro': { input: 257.14, cache: 8.57, output: 771.4 },
  'glm-5.3': { input: 160, cache: 40, output: 560 },
  'glm-5.2': { input: 160, cache: 40, output: 560 },
  'kimi-k2.8-preview': { input: 158, cache: 41.43, output: 655.7 },
  'kimi-k3.1-pro': { input: 315.71, cache: 31.71, output: 1651.4 },
  'kimi-k3-1': { input: 485.71, cache: 48.57, output: 2428.6 },
  'kimi-k3': { input: 485.71, cache: 48.57, output: 2428.6 },
}

function fmt(value, digits = 4) {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : '—'
}

/** 合并 spend 与 usage 两个快照的可比字段，再求增量。 */
function merged(snap) {
  return {
    spent: snap.spend.spent,
    requests: snap.spend.requests,
    calls: snap.usage.calls,
    weightAll: snap.usage.weightAll,
  }
}

function delta(after, before) {
  const a = merged(after)
  const b = merged(before)
  return {
    spent: Math.round((a.spent - b.spent) * 1e4) / 1e4,
    requests: a.requests - b.requests,
    calls: a.calls - b.calls,
    weight: Math.round((a.weightAll - b.weightAll) * 1e6) / 1e6,
  }
}

async function snapshot(label) {
  const [report, usage] = await Promise.all([
    getJson('/dsh-xdpool/spend/report?days=1&refresh=1'),
    getJson('/dsh-xdpool/usage'),
  ])
  const dayKey = localDayKey()
  const spend = daySpend(report, MODEL, dayKey)
  const use = usageSnapshot(usage, RATES)
  const snap = { label, at: new Date().toISOString(), dayKey, report, spend, usage: use }
  console.log(`\n[${label}] ${snap.at}`)
  console.log(`  权威扣费    spent=${fmt(spend.spent)}  requests=${spend.requests}  (${spend.accounts.map((a) => `${a.label}: ${fmt(a.spent)}/${a.requests}`).join(' | ') || '无'})`)
  console.log(`  /usage      calls=${use.calls}  samples=${use.samples}  weight=${fmt(use.weightAll, 6)}`)
  for (const row of use.rows.filter((r) => r.model === MODEL)) {
    console.log(`    ${row.account} | ${row.model}  calls=${row.calls} fresh=${row.fresh} cached=${row.cached} out=${row.out} weight=${fmt(row.weight, 6)}`)
  }
  return snap
}

/** 用 model/test 发起一次真实调用：它走 ctx.llm.stream，走真实适配器与账号池。 */
async function fireOneCall(index) {
  const result = await postJson('/dsh-xdpool/model/test', { provider: PROVIDER, model: MODEL })
  const ok = result.ok && result.body !== null && result.body.ok !== false
  console.log(`  调用 #${index}: ${ok ? 'OK' : 'FAIL'}  ${result.ok ? '' : `HTTP ${result.status} `}${result.raw.replaceAll('\n', ' ').slice(0, 160)}`)
  return ok
}

async function main() {
  console.log('=== xdpool 计费口径探针 ===')
  console.log(`目标 ${HOST}  provider=${PROVIDER}  model=${MODEL}  calls=${CALLS}  wait=${WAIT_SECONDS}s\n`)

  const before = await snapshot('基线')
  if (BASELINE_ONLY) {
    console.log('\n--baseline-only：未产生调用。')
    return
  }
  if (CALLS === 0) {
    console.log('\n--calls 0：只观察，不调用。')
    return
  }

  console.log(`\n--- 发起 ${CALLS} 次真实调用 ---`)
  let succeeded = 0
  for (let index = 1; index <= CALLS; index += 1) {
    if (await fireOneCall(index)) succeeded += 1
    await sleep(1200)
  }
  console.log(`  成功 ${succeeded}/${CALLS}`)

  const immediate = await snapshot('调用后立即')

  console.log(`\n--- 等待仪表结算（每 ${POLL_MS / 1000}s 采一次，最多 ${WAIT_SECONDS}s）---`)
  let settled = immediate
  const deadline = Date.now() + WAIT_SECONDS * 1000
  let stableRounds = 0
  while (Date.now() < deadline) {
    await sleep(POLL_MS)
    settled = await snapshot(`轮询 ${new Date().toLocaleTimeString()}`)
    const requestsNow = settled.spend.requests - before.spend.requests
    if (requestsNow >= succeeded) {
      stableRounds += 1
      if (stableRounds >= 2) { console.log('  → 请求数已追上调用数，停止轮询'); break }
    } else {
      stableRounds = 0
    }
  }

  const d = delta(settled, before)
  console.log('\n=== 结论 ===')
  console.log(`  实际成功调用     ${succeeded}`)
  console.log(`  Δrequests        ${d.requests}   ← spend/report 增量（分子口径）`)
  console.log(`  Δcalls           ${d.calls}   ← /usage 增量（分母口径）`)
  console.log(`  Δspent           ${fmt(d.spent)} 积分`)
  console.log(`  Δweight          ${fmt(d.weight, 6)}`)
  console.log('')
  if (d.requests === 0) {
    console.log('  ⚠️ requests 未增长 → 仪表严重滞后，天级数据不能当分母。建议降级方案。')
  } else if (d.requests >= succeeded) {
    console.log('  ✅ Δrequests ≥ 成功调用数 → 仪表按物理调用计费，**分摊方案成立**。')
  } else {
    console.log('  ❌ Δrequests < 成功调用数 → 仪表按聚合/部分请求计费，**分母口径不符，分摊方案需降级**。')
  }
  if (d.calls > 0) {
    const ratio = d.requests / d.calls
    console.log(`  requests/calls 比 = ${fmt(ratio, 3)}`)
  }
  console.log('\n（探针已结束。若仪表仍在滞后，可稍后重跑 --baseline-only 观察收敛。）')
}

main().catch((error) => {
  console.error('探针失败：', error?.message ?? error)
  process.exitCode = 1
})
