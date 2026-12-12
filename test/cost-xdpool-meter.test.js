import assert from 'node:assert/strict'
import { test } from 'node:test'

import { createXdpoolMeter } from '../lib/cost/xdpool-meter.js'
import { K_NEUTRAL } from '../lib/cost/xdpool-calibrate.js'

/** 2026-12-11 10:19 in Asia/Shanghai — the day the probe ran. */
const NOW = Date.parse('2026-12-11T10:19:06+08:00')
const TODAY = '2026-12-11'
const YESTERDAY = '2026-12-10'

const SINGLE_WEIGHT = (22308 * 14.29 + 64 * 57.1) / 1e6

/** A client stand-in whose three reads return canned bodies. */
function stubClient({ status, usage, spend }) {
  return {
    ready: true,
    baseUrl: 'http://stub',
    async status() { return status ?? null },
    async usage() { return usage ?? null },
    async spendReport() { return spend ?? null },
  }
}

/** A `/status` body whose pool looks entirely gift-funded. */
function giftStatus({ models = ['deepseek-v4.1-flash', 'glm-5.3'] } = {}) {
  return {
    accounts: [
      {
        id: 'acc-1',
        label: '张#f9c1dd4e',
        total: 2053,
        packages: [{ name: 'Buddy AI个人拉新权益包' }, { name: 'Buddy AI个人体验版', monthly: true }],
      },
    ],
    models,
  }
}

/** `calls` usage entries on one model, on `day`. */
function usageBody({ calls = 60, model = 'deepseek-v4.1-flash', account = '张#f9c1dd4e', day = YESTERDAY } = {}) {
  const at = day === TODAY ? NOW : Date.parse(`${day}T10:00:00+08:00`)
  return {
    calls,
    entries: Array.from({ length: calls }, () => ({ account, model, at, miss: 22308, hit: 0, out: 64 })),
  }
}

/** A spend body charging `spent` for one model on `day`. */
function spendBody({ spent, model = 'deepseek-v4.1-flash', day = YESTERDAY, accountId = 'acc-1' } = {}) {
  return {
    days: {
      [day]: [{ accountId, model, spent, requests: 3 }],
    },
  }
}

function makeMeter(overrides = {}) {
  return createXdpoolMeter({
    client: stubClient(overrides),
    config: { cost: { timezone: 'Asia/Shanghai', xdpool: { plan: 'standard', giftBadge: 'auto', ...overrides.xdpoolConfig } } },
    now: () => NOW,
    setInterval: () => ({ unref() {} }),
    clearInterval: () => {},
    log: {},
  })
}

test('status starts unavailable and neutral before probing', () => {
  const meter = makeMeter({ status: giftStatus(), usage: usageBody(), spend: spendBody({ spent: 49.78 }) })
  const status = meter.status()
  assert.equal(status.available, false)
  assert.equal(status.probed, false)
  assert.deepEqual(status.calibration, {})
  assert.equal(status.plan, 'standard')
  assert.equal(status.cnyPerCredit, 0.0175)
})

test('probing a reachable xdpool fills calibration from YESTERDAY', async () => {
  const meter = makeMeter({
    status: giftStatus(),
    usage: usageBody({ calls: 60, day: YESTERDAY }),
    spend: spendBody({ spent: Math.round(2.567 * SINGLE_WEIGHT * 60 * 1e4) / 1e4, day: YESTERDAY }),
  })
  await meter.probe()
  const status = meter.status()
  assert.equal(status.available, true)
  assert.equal(status.calibrationDay, YESTERDAY)
  assert.ok(Math.abs(status.calibration['deepseek-v4.1-flash'] - 2.567) < 1e-3)
  assert.equal(status.samples['deepseek-v4.1-flash'].accounts, 1)
})

test('TODAY charge is ignored: calibration only reads the finished day', async () => {
  // A charge on today with no yesterday charge must not produce a factor.
  const meter = makeMeter({
    status: giftStatus(),
    usage: usageBody({ calls: 60, day: TODAY }),
    spend: spendBody({ spent: 999, day: TODAY }),
  })
  await meter.probe()
  assert.deepEqual(meter.status().calibration, {})
  assert.equal(meter.kForModel('deepseek-v4.1-flash'), K_NEUTRAL)
})

test('an unreachable xdpool leaves the meter unavailable without throwing', async () => {
  const meter = makeMeter({ status: null, usage: null, spend: null })
  await meter.probe()
  const status = meter.status()
  assert.equal(status.available, false)
  assert.equal(status.probed, true)
  assert.equal(status.lastError, 'xdpool-unreachable')
})

test('the gift verdict is pooled and conservative', async () => {
  const giftMeter = makeMeter({
    status: giftStatus(),
    usage: usageBody(),
    spend: spendBody({ spent: 49.78 }),
  })
  await giftMeter.probe()
  assert.equal(giftMeter.status().gift.gift, true)

  const paidStatus = giftStatus()
  paidStatus.accounts.push({ id: 'acc-2', label: 'p', total: 10, packages: [{ name: '标准版 月付' }] })
  const paidMeter = makeMeter({ status: paidStatus, usage: usageBody(), spend: spendBody({ spent: 49.78 }) })
  await paidMeter.probe()
  assert.equal(paidMeter.status().gift.gift, false, 'one paid account suppresses the label')
})

test('coverage counts pool models that actually have a coefficient', async () => {
  const meter = makeMeter({
    status: giftStatus({ models: ['deepseek-v4.1-flash', 'glm-5.3', 'hy4std', 'glm-5.4', 'kimi-k2.5'] }),
    usage: usageBody(),
    spend: spendBody({ spent: 49.78 }),
  })
  await meter.probe()
  assert.deepEqual(meter.status().coverage, { models: 5, priced: 2 })
})

test('isXdpoolProvider matches every xdpool lane and nothing else', () => {
  const meter = makeMeter({ status: giftStatus(), usage: usageBody(), spend: spendBody({ spent: 1 }) })
  // dsh-xdpool 3.3.1 registers more than the two ids the design doc named:
  // a session routed through `xdpool-aggregate` bills in credits too, and
  // classifying it as money made its turns read "unpriced".
  for (const lane of ['xdpool', 'xdpool-global', 'xdpool-free', 'xdpool-aggregate', 'xdpool-magpie']) {
    assert.equal(meter.isXdpoolProvider(lane), true, lane)
  }
  // Every other provider must stay on the money path (A6 zero regression).
  for (const other of ['deepseek', 'deepseek-official', 'deepseek-account', 'xiaomi', 'trae', 'xd', '']) {
    assert.equal(meter.isXdpoolProvider(other), false, other)
  }
  assert.equal(meter.isXdpoolProvider(null), false)
  assert.equal(meter.isXdpoolProvider(undefined), false)
})

test('perCredit follows the configured plan', async () => {
  const topup = makeMeter({
    status: giftStatus(),
    usage: usageBody(),
    spend: spendBody({ spent: 1 }),
    xdpoolConfig: { plan: 'topup' },
  })
  await topup.probe()
  assert.equal(topup.perCredit(), 0.048)

  const custom = makeMeter({
    status: giftStatus(),
    usage: usageBody(),
    spend: spendBody({ spent: 1 }),
    xdpoolConfig: { plan: 'custom', cnyPerPoint: 0.01 },
  })
  await custom.probe()
  assert.equal(custom.perCredit(), 0.01)
})

test('the deadband keeps a stable factor across small drifts', async () => {
  const spent = Math.round(2.567 * SINGLE_WEIGHT * 60 * 1e4) / 1e4
  // One meter, two reads: the deadband compares a new reading against the
  // CACHED one, so a second meter would just take its own first value.
  let current = spent
  const meter = createXdpoolMeter({
    client: {
      ready: true,
      baseUrl: 'http://stub',
      async status() { return giftStatus() },
      async usage() { return usageBody({ calls: 60 }) },
      async spendReport() { return spendBody({ spent: current }) },
    },
    config: { cost: { timezone: 'Asia/Shanghai', xdpool: { plan: 'standard' } } },
    now: () => NOW,
    setInterval: () => ({ unref() {} }),
    clearInterval: () => {},
    log: {},
  })
  await meter.probe()
  const first = meter.status().calibration['deepseek-v4.1-flash']

  // A 1% larger charge is inside the 2% deadband: the cached value must stay.
  current = spent * 1.01
  await meter.refreshCalibration()
  assert.equal(meter.status().calibration['deepseek-v4.1-flash'], first)

  // A 10% move is outside it, so the new reading wins.
  current = spent * 1.1
  await meter.refreshCalibration()
  assert.ok(meter.status().calibration['deepseek-v4.1-flash'] > first)
})

test('status is a fresh snapshot, not shared mutable state', async () => {
  const meter = makeMeter({ status: giftStatus(), usage: usageBody(), spend: spendBody({ spent: 49.78 }) })
  await meter.probe()
  const a = meter.status()
  const b = meter.status()
  assert.notEqual(a, b, 'each read returns a new object')
  assert.deepEqual(a.calibration, b.calibration)
})

test('dispose stops polling and marks the meter disposed', async () => {
  let scheduled = 0
  const meter = createXdpoolMeter({
    client: stubClient({ status: giftStatus(), usage: usageBody(), spend: spendBody({ spent: 1 }) }),
    config: { cost: { timezone: 'Asia/Shanghai', xdpool: {} } },
    now: () => NOW,
    setInterval: () => { scheduled += 1; return { unref() {} } },
    clearInterval: () => {},
    log: {},
  })
  await meter.probe()
  assert.equal(scheduled, 2, 'usage + spend pollers')
  meter.dispose()
  assert.equal(meter.disposed, true)
})

test('the daily charge is split by each account gift/paid verdict', async () => {
  // The ONLY level at which gift and paid credits are separable: the gateway
  // charges per ACCOUNT, and each account's package names say whether its
  // credits were grants. A session cannot be attributed this way (its events
  // carry no account), which is why the split stops here.
  const { readSpendReport } = await import('../lib/cost/xdpool-client.js')
  // The 3.3.1 shape seen on 2026-12-13: day = totals only, model breakdown on
  // `account.totals.models`.
  const raw = {
    accounts: [
      {
        id: 'g1',
        label: 'gift-acct',
        days: { [TODAY]: { spent: 300, requests: 2, models: {} } },
        totals: { models: [{ model: 'glm-5.4', spent: 300, requests: 2 }] },
      },
      {
        id: 'p1',
        label: 'paid-acct',
        days: { [TODAY]: { spent: 100, requests: 1, models: {} } },
        totals: { models: [{ model: 'deepseek-v4.1-flash', spent: 100, requests: 1 }] },
      },
    ],
  }
  const spend = readSpendReport(raw)
  // The model fallback must survive the shape change, or calibration loses its
  // numerator silently.
  assert.deepEqual(spend.days[TODAY].map((row) => `${row.accountId}/${row.model}`).sort(), [
    'g1/glm-5.4',
    'p1/deepseek-v4.1-flash',
  ])

  const meter = makeMeter({
    status: {
      accounts: [
        { id: 'g1', label: 'gift-acct', total: 1, packages: [{ name: 'Buddy AI个人体验版' }] },
        { id: 'p1', label: 'paid-acct', total: 1, packages: [{ name: 'Buddy AI标准版' }] },
      ],
      models: ['glm-5.4'],
    },
    usage: { calls: 0, entries: [] },
    spend,
  })
  await meter.probe()
  const status = meter.status()
  assert.deepEqual(status.accounts.counts, { gift: 1, paid: 1, unknown: 0 }, 'pool composition is reported')
  assert.equal(status.authorities.byClass.gift, 300, 'gift account charge')
  assert.equal(status.authorities.byClass.paid, 100, 'paid account charge')
  assert.equal(status.authorities.total, 400, 'and the two add up to the day')
  // One paid account still suppresses the pooled 免 (conservative by design).
  assert.equal(status.gift.gift, false)
})

test('the model breakdown moves to totals.models without losing the charge', async () => {
  // Regression for the 2026-12-13 upstream shape: `days[day].models` became an
  // empty object and the per-model rows moved to `totals.models`. Reading only
  // the old field silently produced zero spend — no authority, no calibration,
  // and a panel that claimed the gateway charged nothing.
  const { readSpendReport } = await import('../lib/cost/xdpool-client.js')
  const body = {
    accounts: [{
      id: 'a1',
      days: {
        [YESTERDAY]: { spent: 49.78, requests: 3, models: {} },
        [TODAY]: { spent: 0, requests: 0, models: {} },
      },
      totals: { models: [{ model: 'deepseek-v4.1-flash', spent: 49.78, requests: 3 }] },
    }],
  }
  const report = readSpendReport(body)
  // Exactly one spending day, so the window-level totals can be attributed
  // without guessing.
  assert.equal(report.days[YESTERDAY]?.length, 1)
  assert.equal(report.days[YESTERDAY][0].model, 'deepseek-v4.1-flash')
  assert.equal(report.days[YESTERDAY][0].spent, 49.78)
  // The day without spend gets nothing.
  assert.equal(report.days[TODAY], undefined)
  // Per-account-day totals are always reported, whatever the model shape.
  assert.equal(report.perAccountDay.length, 2)
})

test('the window-level model breakdown is NOT guessed across several days', async () => {
  // Two spending days + one window-level model split: attributing either day's
  // share would be invented. §3.4.3 says skip rather than guess.
  const { readSpendReport } = await import('../lib/cost/xdpool-client.js')
  const body = {
    accounts: [{
      id: 'a1',
      days: {
        [YESTERDAY]: { spent: 10, requests: 1, models: {} },
        [TODAY]: { spent: 20, requests: 2, models: {} },
      },
      totals: { models: [{ model: 'glm-5.4', spent: 30, requests: 3 }] },
    }],
  }
  const report = readSpendReport(body)
  assert.equal(report.days[YESTERDAY], undefined, 'no invented per-day model row')
  assert.equal(report.days[TODAY], undefined)
  assert.equal(report.perAccountDay.length, 2, 'but the day totals are still available')
})
