import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const STORE_SOURCE = readFileSync(new URL('../client/src/20-store.js', import.meta.url), 'utf8')
const PANEL_SOURCE = readFileSync(new URL('../client/src/50-panel.js', import.meta.url), 'utf8')

function sameDeps(left, right) {
  if (left === undefined || right === undefined || left.length !== right.length) return false
  for (let index = 0; index < left.length; index += 1) {
    if (!Object.is(left[index], right[index])) return false
  }
  return true
}

/**
 * Run the real `useTick` with a minimal hook runtime and a fake wall clock.
 *
 * `at()` emulates any unrelated render (the 3 s status poll, a cue's 400 ms
 * poll); `fireNextTimer()` advances the wall clock to the armed composition
 * timeout. The only state the panel renders from is the returned snapshot.
 */
function createTickerHarness({ start, active = true, since = null, manualUntil = null }) {
  let clock = start
  const timers = new Map()
  let nextTimerId = 1
  const states = []
  const effects = []
  let hookIndex = 0
  let pendingEffects = []
  let dirty = false
  let props = { active, since, manualUntil }
  let snapshot = start

  const sandbox = {
    console,
    Number,
    Math,
    String,
    Date: { now: () => clock },
    setTimeout(callback, delay) {
      const id = nextTimerId++
      timers.set(id, { at: clock + delay, callback })
      return id
    },
    clearTimeout(id) {
      timers.delete(id)
    },
  }
  sandbox.globalThis = sandbox

  sandbox.React = {
    useState(initial) {
      const index = hookIndex++
      if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial
      return [states[index], (next) => {
        const value = typeof next === 'function' ? next(states[index]) : next
        if (Object.is(value, states[index])) return
        states[index] = value
        dirty = true
      }]
    },
    // useTick only uses a layout effect; the other hooks are never called.
    useEffect() {},
    useLayoutEffect(effect, deps) {
      const index = hookIndex++
      const previous = effects[index]
      if (previous !== undefined && sameDeps(previous.deps, deps)) return
      if (typeof previous?.cleanup === 'function') previous.cleanup()
      const record = { deps, effect, cleanup: null }
      effects[index] = record
      pendingEffects.push(record)
    },
  }
  sandbox.result = {}
  vm.createContext(sandbox)
  vm.runInContext(`${STORE_SOURCE}
result.useTick = useTick
result.nextTickDelay = nextTickDelay
result.formatDuration = formatDuration
result.formatCountdown = formatCountdown`, sandbox)
  const { useTick, nextTickDelay, formatDuration, formatCountdown } = sandbox.result

  function render() {
    let guard = 0
    do {
      dirty = false
      hookIndex = 0
      pendingEffects = []
      snapshot = useTick(props.active, props.since, props.manualUntil)
      for (const record of pendingEffects) record.cleanup = record.effect() ?? null
    } while (dirty && ++guard < 20)
    return snapshot
  }

  render()

  return {
    formatDuration,
    formatCountdown,
    nextTickDelay,
    get value() { return snapshot },
    at(time) {
      clock = time
      return render()
    },
    update(patch) {
      props = { ...props, ...patch }
      return render()
    },
    timerTimes() {
      return [...timers.values()].map((timer) => timer.at).sort((a, b) => a - b)
    },
    fireNextTimer() {
      let picked = null
      for (const [id, timer] of timers) {
        if (picked === null || timer.at < picked.timer.at) picked = { id, timer }
      }
      if (picked === null) return null
      timers.delete(picked.id)
      clock = Math.max(clock, picked.timer.at)
      picked.timer.callback()
      render()
      return clock
    },
  }
}

test('nextTickDelay lands on the real elapsed and countdown boundaries', () => {
  const { nextTickDelay } = createTickerHarness({ start: 0 })
  const since = 1_000_000
  assert.equal(nextTickDelay(since, since, null), 1000, 'elapsed is floored: first change at since + 1s')
  assert.equal(nextTickDelay(since + 1, since, null), 999)
  assert.equal(nextTickDelay(since + 999, since, null), 1)
  assert.equal(nextTickDelay(since + 1000, since, null), 1000)
  assert.equal(nextTickDelay(since - 500, since, null), 1500, 'a future anchor skips its invisible clamp')

  const until = 2_000_000
  assert.equal(nextTickDelay(until - 60_000, null, until), 1000, 'a full countdown second stays for a full second')
  assert.equal(nextTickDelay(until - 59_999, null, until), 999)
  assert.equal(nextTickDelay(until - 500, null, until), 500, 'the last 00:00:01 lasts until expiry')
  assert.equal(nextTickDelay(until, null, until), Infinity, 'an expired hold needs no tick')
  assert.equal(nextTickDelay(until + 1, null, until), Infinity)
  assert.equal(nextTickDelay(500, null, null), Infinity, 'idle has no clock to run')

  assert.equal(nextTickDelay(since, since, since + 200), 200, 'the earliest live boundary wins')
  assert.equal(nextTickDelay(since, since, since + 1300), 300)
})

test('elapsed shows floor seconds and countdown shows ceil seconds', () => {
  const { formatDuration, formatCountdown } = createTickerHarness({ start: 0 })
  assert.equal(formatDuration(59_999), '00:00:59')
  assert.equal(formatDuration(60_000), '00:01:00')
  assert.equal(formatDuration(-5_000), '00:00:00')
  assert.equal(formatCountdown(59_999), '00:01:00')
  assert.equal(formatCountdown(60_000), '00:01:00')
  assert.equal(formatCountdown(1), '00:00:01')
  assert.equal(formatCountdown(1000), '00:00:01')
  assert.equal(formatCountdown(1001), '00:00:02')
  assert.equal(formatCountdown(0), '00:00:00')
})

test('elapsed ticks on wall-clock boundaries and ignores poll-triggered renders', () => {
  const since = 1_000_000
  const harness = createTickerHarness({ start: 1_000_600, since })
  assert.equal(harness.value, 1_000_600, 'initial snapshot is the open-time clock')
  assert.equal(harness.formatDuration(harness.value - since), '00:00:00')
  assert.deepEqual(harness.timerTimes(), [1_001_000], 'the timer is armed for the anchor boundary, not open + 1s')

  // Unrelated renders at 100ms, 250ms, ... must not change the displayed
  // second: they read the same snapshot until the anchored timer fires.
  for (const time of [1_000_650, 1_000_700, 1_000_900]) {
    assert.equal(harness.at(time), 1_000_600)
    assert.equal(harness.formatDuration(harness.value - since), '00:00:00')
  }

  const changes = []
  for (let second = 1; second <= 6; second += 1) {
    const fired = harness.fireNextTimer()
    assert.equal(fired, since + second * 1000, `tick ${second} lands on since + ${second}s`)
    changes.push(harness.formatDuration(harness.value - since))
    // A poll between ticks reads the previous snapshot and keeps the digit.
    assert.equal(harness.at(fired + 500), fired)
    assert.equal(harness.formatDuration(harness.value - since), changes.at(-1))
  }
  assert.deepEqual(changes, ['00:00:01', '00:00:02', '00:00:03', '00:00:04', '00:00:05', '00:00:06'])
  assert.deepEqual(harness.timerTimes(), [since + 7_000], 'after a delayed poll render the anchor phase is kept')
})

test('a 30-minute countdown shows 00:30:00, ticks each second, and expires at the anchor', () => {
  const manualUntil = 1_800_000
  const harness = createTickerHarness({ start: 50, manualUntil })
  const left = () => (manualUntil > harness.value ? manualUntil - harness.value : null)
  assert.equal(harness.formatCountdown(left()), '00:30:00', 'the response latency does not eat the first second')
  assert.deepEqual(harness.timerTimes(), [1000])

  assert.equal(harness.at(500), 50)
  assert.equal(harness.formatCountdown(left()), '00:30:00')

  const seen = []
  while (harness.timerTimes().length > 0) {
    const fired = harness.fireNextTimer()
    seen.push([fired, left() === null ? 'none' : harness.formatCountdown(left())])
    if (seen.length > 2000) throw new Error('countdown timer did not terminate')
  }

  assert.equal(seen.length, 1800)
  assert.deepEqual(seen[0], [1000, '00:29:59'])
  assert.deepEqual(seen[1], [2000, '00:29:58'])
  assert.deepEqual(seen.at(-2), [1_799_000, '00:00:01'])
  assert.deepEqual(seen.at(-1), [manualUntil, 'none'], 'the row becomes none exactly at expiry')
  for (let index = 1; index < seen.length; index += 1) {
    assert.equal(seen[index][0] - seen[index - 1][0], 1000, 'every displayed countdown second lasts exactly one second')
  }
})

test('closing clears the timer; reopening and a new anchor resync immediately', () => {
  const harness = createTickerHarness({ start: 10_000_600, since: 10_000_000 })
  assert.deepEqual(harness.timerTimes(), [10_001_000])

  harness.update({ active: false })
  assert.deepEqual(harness.timerTimes(), [], 'closing the panel cancels the pending timeout')
  harness.at(10_005_000)
  assert.equal(harness.value, 10_000_600, 'no hidden work runs while closed')

  harness.update({ active: true })
  assert.equal(harness.value, 10_005_000, 'reopening resyncs from the wall clock in the layout effect')
  assert.deepEqual(harness.timerTimes(), [10_006_000])

  harness.fireNextTimer()
  assert.equal(harness.formatDuration(harness.value - 10_000_000), '00:00:06')
  harness.update({ since: 10_006_000 })
  assert.equal(harness.formatDuration(harness.value - 10_006_000), '00:00:00', 'a fresh hold starts at 00:00:00')
  assert.deepEqual(harness.timerTimes(), [10_007_000])
})

test('with both rows live the timer wakes at the earliest boundary', () => {
  const harness = createTickerHarness({ start: 1_000_000, since: 1_000_000, manualUntil: 1_000_200 })
  assert.deepEqual(harness.timerTimes(), [1_000_200])
  harness.fireNextTimer()
  assert.equal(harness.timerTimes()[0], 1_001_000, 'after expiry only the elapsed anchor remains')
})

test('the panel renders both live durations from the ticker snapshot', () => {
  assert.match(PANEL_SOURCE, /const now = useTick\(open, status\?\.since, status\?\.manualUntil\)/u)
  assert.match(PANEL_SOURCE, /formatDuration\(now - status\.since\)/u)
  assert.match(PANEL_SOURCE, /formatCountdown\(holdLeft\)/u)
  assert.ok(!PANEL_SOURCE.includes('Date.now() - status.since'), 'the poll render must not read a fresh clock for elapsed')
  assert.ok(!PANEL_SOURCE.includes('status.manualUntil - Date.now()'), 'the poll render must not read a fresh clock for the countdown')
  assert.ok(!STORE_SOURCE.includes('setInterval(() => bump'), 'no fixed-phase interval ticker remains')
})
