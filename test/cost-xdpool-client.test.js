import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  createXdpoolClient,
  readSpendReport,
  readStatus,
  readUsage,
} from '../lib/cost/xdpool-client.js'

/** A fetch stand-in that answers with one canned body per path. */
function stubFetch(routes, { status = 200 } = {}) {
  const calls = []
  const impl = async (url) => {
    calls.push(url)
    const path = url.replace(/^https?:\/\/[^/]+/u, '')
    const key = Object.keys(routes).find((candidate) => path.startsWith(candidate))
    if (key === undefined) {
      return { ok: false, status: 404, json: async () => ({ error: 'not found' }) }
    }
    const body = routes[key]
    if (body instanceof Error) throw body
    return { ok: status === 200, status, json: async () => body }
  }
  return { impl, calls }
}

test('readStatus keeps accounts, package names and the model list', () => {
  const status = readStatus({
    ok: true,
    accounts: [
      {
        id: 'acc-1',
        label: '聆听#9a2af14e',
        credits: {
          total: 4024,
          packages: [
            { packageName: 'Buddy AI个人国内运营裂变包', monthly: false },
            { packageName: 'Buddy AI个人体验版', monthly: true },
          ],
        },
      },
      { id: 'acc-2', label: '张#f9c1dd4e', credits: { packages: [{ packageName: 'Buddy AI个人拉新权益包' }] } },
    ],
    models: [{ id: 'deepseek-v4.1-flash' }, { id: 'glm-5.3' }, { nope: true }],
  })
  assert.equal(status.accounts.length, 2)
  assert.equal(status.accounts[0].total, 4024)
  assert.equal(status.accounts[0].packages.length, 2)
  assert.equal(status.accounts[0].packages[1].monthly, true)
  // An account with no `total` reports null, not 0: unknown ≠ zero.
  assert.equal(status.accounts[1].total, null)
  assert.deepEqual(status.models, ['deepseek-v4.1-flash', 'glm-5.3'])
})

test('readStatus tolerates a body with nothing usable', () => {
  assert.deepEqual(readStatus({}), { accounts: [], models: [] })
  assert.deepEqual(readStatus({ accounts: 'nope', models: null }), { accounts: [], models: [] })
  assert.equal(readStatus(null), null)
  assert.equal(readStatus('text'), null)
})

test('readUsage derives the uncached input from the cached subset', () => {
  const usage = readUsage({
    samples: 1,
    calls: 1,
    entries: [
      {
        channel: 'workbuddy',
        model: 'deepseek-v4.1-flash',
        account: '张#f9c1dd4e',
        at: 1796985206741,
        ok: true,
        usage: { inputTokens: 155232, outputTokens: 1089, reasoningTokens: 818, cachedTokens: 154624 },
      },
    ],
  })
  assert.equal(usage.calls, 1)
  const entry = usage.entries[0]
  // inputTokens INCLUDES cachedTokens upstream, so miss = input - cached.
  assert.equal(entry.miss, 155232 - 154624)
  assert.equal(entry.hit, 154624)
  assert.equal(entry.out, 1089)
  assert.equal(entry.account, '张#f9c1dd4e')
})

test('readUsage clamps a cached count that exceeds the input total', () => {
  const usage = readUsage({
    entries: [{ model: 'm', usage: { inputTokens: 100, cachedTokens: 500, outputTokens: 1 } }],
  })
  // A malformed upstream must not produce a negative uncached count.
  assert.equal(usage.entries[0].miss, 0)
  assert.equal(usage.entries[0].hit, 100)
})

test('readUsage skips failed calls and rows without usage', () => {
  const usage = readUsage({
    entries: [
      { model: 'm', ok: false, usage: { inputTokens: 10, outputTokens: 1 } },
      { model: 'm' },
      { model: '', usage: { inputTokens: 10, outputTokens: 1 } },
      { model: 'm', ok: true, usage: { inputTokens: 10, outputTokens: 1 } },
      null,
    ],
  })
  assert.equal(usage.calls, 1, 'only the complete, successful row survives')
})

test('readUsage handles an empty or malformed body', () => {
  assert.deepEqual(readUsage({}), { calls: 0, entries: [] })
  assert.deepEqual(readUsage({ entries: 'nope' }), { calls: 0, entries: [] })
  assert.equal(readUsage(null), null)
})

test('readSpendReport keeps per-day, per-account, per-model charges', () => {
  const report = readSpendReport({
    accounts: [
      {
        id: 'acc-1',
        label: '聆听#9a2af14e',
        days: {
          '2026-12-11': {
            spent: 1716.2,
            requests: 42,
            models: {
              'deepseek-v4.1-flash': { spent: 56.26999992, requests: 5 },
              hy4: { spent: 1659.11999966, requests: 34 },
            },
          },
        },
      },
      {
        id: 'acc-2',
        label: '张#f9c1dd4e',
        days: { '2026-12-11': { models: { 'deepseek-v4.1-flash': { spent: 49.78, requests: 3 } } } },
      },
    ],
  })
  const rows = report.days['2026-12-11']
  assert.equal(rows.length, 3)
  const deepseek = rows.filter((row) => row.model === 'deepseek-v4.1-flash')
  assert.equal(deepseek.length, 2, 'the same model on two accounts stays two rows')
  assert.equal(deepseek[0].accountId, 'acc-1')
  assert.equal(deepseek[0].spent, 56.26999992)
  assert.equal(deepseek[1].accountId, 'acc-2')
})

test('readSpendReport drops malformed days, models and spends', () => {
  const report = readSpendReport({
    accounts: [
      {
        id: 'a',
        days: {
          'not-a-day': { models: { m: { spent: 1 } } },
          '2026-12-11': {
            models: {
              good: { spent: 5, requests: 1 },
              bad: { spent: '12' },
              alsoBad: { requests: 3 },
            },
          },
        },
      },
    ],
  })
  const rows = report.days['2026-12-11']
  assert.equal(rows.length, 1)
  assert.equal(rows[0].model, 'good')
  assert.equal(report.days['not-a-day'], undefined)
})

test('readSpendReport handles an empty body', () => {
  assert.deepEqual(readSpendReport({}), { days: {}, perAccountDay: [] })
  assert.deepEqual(readSpendReport({ accounts: 'nope' }), { days: {}, perAccountDay: [] })
  assert.equal(readSpendReport(null), null)
})

test('the client reads all three routes against one base URL', async () => {
  const { impl, calls } = stubFetch({
    '/dsh-xdpool/status': { accounts: [{ id: 'a', credits: { total: 5, packages: [] } }], models: [] },
    '/dsh-xdpool/usage': { entries: [{ model: 'm', usage: { inputTokens: 1, outputTokens: 1 } }] },
    '/dsh-xdpool/spend/report': { accounts: [{ id: 'a', days: { '2026-12-11': { models: { m: { spent: 1 } } } } }] },
  })
  const client = createXdpoolClient({ baseUrl: 'http://127.0.0.1:1/', fetchImpl: impl })
  assert.equal(client.ready, true)

  const status = await client.status()
  const usage = await client.usage()
  const spend = await client.spendReport(2)

  assert.equal(status.accounts.length, 1)
  assert.equal(usage.calls, 1)
  assert.equal(spend.days['2026-12-11'].length, 1)
  assert.equal(calls.length, 3)
  assert.ok(calls.every((url) => url.startsWith('http://127.0.0.1:1/dsh-xdpool/')), 'trailing slash is stripped')
  assert.ok(calls[2].endsWith('?days=2'))
})

test('the client clamps the spend window to the route own 1..31', async () => {
  const { impl, calls } = stubFetch({ '/dsh-xdpool/spend/report': { accounts: [] } })
  const client = createXdpoolClient({ baseUrl: 'http://h', fetchImpl: impl })
  await client.spendReport(999)
  await client.spendReport(0)
  await client.spendReport(Number.NaN)
  assert.ok(calls[0].endsWith('?days=31'))
  assert.ok(calls[1].endsWith('?days=1'))
  assert.ok(calls[2].endsWith('?days=2'), 'a non-numeric window falls back to 2')
})

test('a non-200 reads as unavailable, never as empty data', async () => {
  const { impl } = stubFetch({ '/dsh-xdpool/status': { accounts: [] } }, { status: 403 })
  const client = createXdpoolClient({ baseUrl: 'http://h', fetchImpl: impl })
  // null (not `{accounts: []}`) so callers can tell "refused" from "no accounts".
  assert.equal(await client.status(), null)
})

test('a thrown fetch or unparsable body reads as unavailable', async () => {
  const thrown = createXdpoolClient({
    baseUrl: 'http://h',
    fetchImpl: async () => { throw new Error('ECONNREFUSED') },
  })
  assert.equal(await thrown.status(), null)

  const badJson = createXdpoolClient({
    baseUrl: 'http://h',
    fetchImpl: async () => ({ ok: true, json: async () => { throw new SyntaxError('bad') } }),
  })
  assert.equal(await badJson.usage(), null)
})

test('the client never throws, whatever the host does', async () => {
  const hostile = createXdpoolClient({
    baseUrl: 'http://h',
    fetchImpl: async () => null,
  })
  assert.equal(await hostile.status(), null)
  assert.equal(await hostile.usage(), null)
  assert.equal(await hostile.spendReport(), null)

  const notAnObject = createXdpoolClient({
    baseUrl: 'http://h',
    fetchImpl: async () => ({ ok: true, json: async () => 'text' }),
  })
  assert.equal(await notAnObject.status(), null)
})

test('a client without a base URL is not ready and reads nothing', async () => {
  const client = createXdpoolClient({ baseUrl: '' })
  assert.equal(client.ready, false)
  assert.equal(await client.status(), null)
})

test('a request is aborted at the configured timeout', async () => {
  let observed = false
  const client = createXdpoolClient({
    baseUrl: 'http://h',
    timeoutMs: 20,
    fetchImpl: async (_url, init) => await new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => {
        observed = true
        reject(new Error('aborted'))
      })
    }),
  })
  assert.equal(await client.status(), null)
  assert.equal(observed, true, 'the timeout must actually abort the request')
})

test('an external abort signal cancels the read', async () => {
  const controller = new AbortController()
  const client = createXdpoolClient({
    baseUrl: 'http://h',
    timeoutMs: 5000,
    fetchImpl: async (_url, init) => await new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new Error('aborted')))
    }),
  })
  const pending = client.status(controller.signal)
  controller.abort()
  assert.equal(await pending, null)
})
