/**
 * Read-only HTTP client for the three `dsh-xdpool` routes this plugin uses.
 *
 * Everything here is defensive on purpose. The routes belong to another plugin,
 * their shapes are external data, and a version bump there must degrade to "no
 * credits shown" rather than to a wrong number or a thrown exception:
 *
 *   - every request is bounded by a timeout and never throws;
 *   - every field is re-validated at the boundary (a route that starts returning
 *     `spent: "12"` yields "no data", not `NaN`);
 *   - a non-200, a bad body or an unexpected shape all read as "unavailable".
 *
 * The routes (verified against dsh-xdpool 3.3.1):
 *   GET /dsh-xdpool/status        → PoolWebStatus (accounts[].credits, models)
 *   GET /dsh-xdpool/usage         → UsageSummary (entries[] with token counts)
 *   GET /dsh-xdpool/spend/report  → per-account/day/model charged credits
 *
 * `/usage` takes NO query parameters: the handler ignores the query string and
 * returns the whole in-process ring buffer. Filtering happens here.
 */

const DEFAULT_TIMEOUT_MS = 1500

/** One GET, resolved to parsed JSON or `null`. Never rejects. */
async function getJson(fetchImpl, baseUrl, path, timeoutMs, signal) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), Math.max(50, timeoutMs))
  const onAbort = () => controller.abort()
  if (signal !== undefined) {
    if (signal.aborted === true) controller.abort()
    else signal.addEventListener('abort', onAbort, { once: true })
  }
  try {
    const response = await fetchImpl(`${baseUrl}${path}`, {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal: controller.signal,
    })
    if (response === null || typeof response !== 'object') return null
    if (response.ok !== true) return null
    const body = await response.json()
    return body !== null && typeof body === 'object' ? body : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener?.('abort', onAbort)
  }
}

/** A finite non-negative number, or `undefined` (absence is meaningful). */
function maybeNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
}

/** A finite non-negative number, or 0. */
function numberOf(value) {
  return maybeNumber(value) ?? 0
}

/**
 * Normalize `GET /dsh-xdpool/status`.
 *
 * Only the fields this plugin needs are carried: the model list (for the
 * coefficient coverage report) and each account's package names plus live
 * credit total (for the gift heuristic and the panel). Everything else is
 * dropped at the boundary.
 *
 * @returns {{ accounts: Array<{id: string, label: string, total: number|null, packages: Array<{name: string, monthly: boolean}>}>, models: string[] }|null}
 */
export function readStatus(body) {
  if (body === null || typeof body !== 'object') return null
  const accounts = []
  for (const raw of Array.isArray(body.accounts) ? body.accounts : []) {
    if (raw === null || typeof raw !== 'object') continue
    const packages = []
    for (const pack of Array.isArray(raw.credits?.packages) ? raw.credits.packages : []) {
      if (pack === null || typeof pack !== 'object') continue
      if (typeof pack.packageName !== 'string' || pack.packageName === '') continue
      packages.push({ name: pack.packageName, monthly: pack.monthly === true })
    }
    accounts.push({
      id: typeof raw.id === 'string' ? raw.id : '',
      label: typeof raw.label === 'string' ? raw.label : '',
      total: maybeNumber(raw.credits?.total) ?? null,
      packages,
    })
  }
  const models = []
  for (const raw of Array.isArray(body.models) ? body.models : []) {
    if (raw === null || typeof raw !== 'object') continue
    if (typeof raw.id === 'string' && raw.id !== '') models.push(raw.id)
  }
  return { accounts, models }
}

/**
 * Normalize `GET /dsh-xdpool/usage` into per-entry token facts.
 *
 * `inputTokens` here **includes** the cached portion (xdpool documents
 * `cachedTokens` as "a subset of inputTokens"), unlike the DSH session event
 * where `inputTokens` is the uncached part. The uncached figure is derived here
 * once, so no caller can get it wrong.
 *
 * @returns {{ calls: number, entries: Array<{account: string, model: string, at: number, miss: number, hit: number, out: number}> }|null}
 */
export function readUsage(body) {
  if (body === null || typeof body !== 'object') return null
  const entries = []
  for (const raw of Array.isArray(body.entries) ? body.entries : []) {
    if (raw === null || typeof raw !== 'object') continue
    if (raw.ok === false) continue
    const model = typeof raw.model === 'string' ? raw.model : ''
    if (model === '') continue
    const usage = raw.usage
    if (usage === null || typeof usage !== 'object') continue
    const input = numberOf(usage.inputTokens)
    const cached = Math.min(numberOf(usage.cachedTokens), input)
    const at = maybeNumber(raw.at) ?? 0
    entries.push({
      account: typeof raw.account === 'string' ? raw.account : '',
      model,
      at,
      miss: input - cached,
      hit: cached,
      out: numberOf(usage.outputTokens),
    })
  }
  return { calls: entries.length, entries }
}

/**
 * Normalize `GET /dsh-xdpool/spend/report`.
 *
 * Keeps the per-day, per-model charge rows keyed by local `YYYY-MM-DD`. The
 * account id is retained because the calibration has to pair a charge row with
 * the matching usage rows — summing across accounts inflates the ratio (the
 * usage buffer may hold only some of them).
 *
 * @returns {{ days: Record<string, Array<{accountId: string, model: string, spent: number, requests: number}>> }|null}
 */
export function readSpendReport(body) {
  if (body === null || typeof body !== 'object') return null
  /** @type {Record<string, Array<{accountId: string, model: string, spent: number, requests: number}>>} */
  const days = {}
  /**
   * Per-account, per-day totals regardless of whether the model breakdown is
   * available. The panel's gift/paid split only needs these.
   * @type {Array<{accountId: string, label: string, day: string, spent: number, requests: number}>}
   */
  const perAccountDay = []
  for (const account of Array.isArray(body.accounts) ? body.accounts : []) {
    if (account === null || typeof account !== 'object') continue
    const accountId = typeof account.id === 'string' ? account.id : ''
    const label = typeof account.label === 'string' ? account.label : ''
    const dayMap = account.days
    if (dayMap === null || typeof dayMap !== 'object') continue
    for (const [day, row] of Object.entries(dayMap)) {
      if (!/^\d{4}-\d{2}-\d{2}$/u.test(day)) continue
      if (row === null || typeof row !== 'object') continue
      const daySpent = maybeNumber(row.spent)
      const dayRequests = numberOf(row.requests)
      if (daySpent !== undefined) {
        perAccountDay.push({ accountId, label, day, spent: daySpent, requests: dayRequests })
      }
      // Shape 1 (older builds): the per-model rows live on the day.
      const models = row.models
      if (models !== null && typeof models === 'object' && Object.keys(models).length > 0) {
        for (const [model, stats] of Object.entries(models)) {
          if (model === '' || stats === null || typeof stats !== 'object') continue
          const spent = maybeNumber(stats.spent)
          if (spent === undefined) continue
          const bucket = days[day] ?? (days[day] = [])
          bucket.push({ accountId, model, spent, requests: numberOf(stats.requests) })
        }
        continue
      }
      // Shape 2 (3.3.1 as observed 2026-12-13): the day carries only totals and
      // the model breakdown moved to `account.totals.models` for the WHOLE
      // window. Attribute it only when this account has exactly one spending
      // day — otherwise the split would be a guess, which §3.4.3 forbids.
    }
    const totalsModels = account?.totals?.models
    if (!Array.isArray(totalsModels) || totalsModels.length === 0) continue
    const spendingDays = Object.entries(dayMap)
      .filter(([day, row]) => /^\d{4}-\d{2}-\d{2}$/u.test(day) && row !== null
        && typeof row === 'object' && (maybeNumber(row.spent) ?? 0) > 0)
      .map(([day]) => day)
    if (spendingDays.length !== 1) continue
    const onlyDay = spendingDays[0]
    for (const entry of totalsModels) {
      if (entry === null || typeof entry !== 'object') continue
      const model = typeof entry.model === 'string' ? entry.model : ''
      const spent = maybeNumber(entry.spent)
      if (model === '' || spent === undefined) continue
      const bucket = days[onlyDay] ?? (days[onlyDay] = [])
      bucket.push({ accountId, model, spent, requests: numberOf(entry.requests) })
    }
  }
  return { days, perAccountDay }
}

/**
 * The three reads, sharing one base URL and timeout.
 *
 * Every method resolves to normalized data or `null`; none of them throws, so
 * the meter can treat "null" uniformly as "xdpool is not answering".
 *
 * @param {object} options
 * @param {string} options.baseUrl e.g. `http://127.0.0.1:58454`
 * @param {typeof fetch} [options.fetchImpl] test seam
 * @param {number} [options.timeoutMs]
 */
export function createXdpoolClient({ baseUrl, fetchImpl = globalThis.fetch, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  const base = typeof baseUrl === 'string' ? baseUrl.replace(/\/+$/u, '') : ''
  const ready = base !== '' && typeof fetchImpl === 'function'

  async function read(path, signal) {
    if (!ready) return null
    return await getJson(fetchImpl, base, path, timeoutMs, signal)
  }

  return {
    get ready() { return ready },
    baseUrl: base,

    /** `/status` → normalized accounts + model list. */
    async status(signal) {
      return readStatus(await read('/dsh-xdpool/status', signal))
    },

    /** `/usage` → normalized per-call token facts. */
    async usage(signal) {
      return readUsage(await read('/dsh-xdpool/usage', signal))
    },

    /**
     * `/spend/report?days=N` → per-day charge rows.
     * `days` is clamped to 1..31 because the route clamps there itself.
     */
    async spendReport(days = 2, signal) {
      // `days = 0` must clamp to 1, not fall through to the default: `|| 2`
      // would swallow a legitimate 0 before the clamp ever saw it.
      const requested = Math.trunc(Number(days))
      const window = Number.isFinite(requested) ? Math.max(1, Math.min(31, requested)) : 2
      return readSpendReport(await read(`/dsh-xdpool/spend/report?days=${window}`, signal))
    },
  }
}
