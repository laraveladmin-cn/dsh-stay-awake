import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

// The animation is a pure plan builder plus a React/DOM playback shell. These
// tests execute the real source block, so a hand edit to the wheel math cannot
// drift away from the behavioural contract checked here.
const source = readFileSync(new URL('../client/src/61-cost-roll.js', import.meta.url), 'utf8')
const engineStart = source.indexOf('// ---- cost roll engine (pure) ----')
const engineEnd = source.indexOf('// ---- cost roll component ----')
assert.ok(engineStart >= 0 && engineEnd > engineStart, 'the pure engine markers moved')
const engine = vm.runInNewContext(`${source.slice(engineStart, engineEnd)}
  ({
    costRollBasePlace, costRollBuildPlan, costRollDigit, costRollPlaces,
    costRollQuantize, costRollSample, costRollSteps,
  })`)
const {
  costRollBasePlace, costRollBuildPlan, costRollDigit,
  costRollPlaces, costRollQuantize, costRollSample, costRollSteps,
} = engine

function planOf(from, to, precision = 4, duration = 1000) {
  const length = Math.max(1, String(Math.floor(to)).length)
  const plan = costRollBuildPlan(from, to, precision, length, duration)
  assert.ok(plan !== null, `expected a plan for ${from} -> ${to}`)
  return plan
}

function indexOf(plan, place) {
  const index = plan.places.indexOf(place)
  assert.ok(index >= 0, `place ${place} is not rendered by ${plan.places.join(',')}`)
  return index
}

function relative(plan, place, t) {
  return costRollSample(plan.frames[indexOf(plan, place)], t)
}

function absolute(plan, place, t) {
  return costRollDigit(plan.from, place) + relative(plan, place, t)
}

function finalDigit(plan, place) {
  const index = indexOf(plan, place)
  const frames = plan.frames[index]
  return (costRollDigit(plan.from, place) + frames[frames.length - 1].pos) % 10
}

function allMoveStarts(plan, place) {
  const frames = plan.frames[indexOf(plan, place)]
  const starts = []
  for (let index = 1; index < frames.length; index += 1) {
    if (frames[index].pos > frames[index - 1].pos) {
      starts.push({ t: frames[index - 1].t, from: frames[index - 1].pos, to: frames[index].pos })
    }
  }
  return starts
}

function assertExactEnd(plan) {
  for (const place of plan.places) {
    assert.equal(finalDigit(plan, place), costRollDigit(plan.to, place), `place ${place} must rest on the target digit`)
    assert.equal(Number.isInteger(plan.frames[indexOf(plan, place)].at(-1).pos), true, `place ${place} must rest on a whole cell`)
  }
}

function assertMonotonic(plan, step = 0.5) {
  const previous = new Map()
  const last = plan.frames.reduce((max, frames) => Math.max(max, frames.at(-1).t), 0)
  for (let t = 0; t <= last + 1e-9; t += step) {
    for (const place of plan.places) {
      const value = relative(plan, place, t)
      if (previous.has(place)) assert.ok(value >= previous.get(place) - 1e-9, `place ${place} moved backwards at ${t}`)
      previous.set(place, value)
    }
  }
}

function assertCarryGate(plan) {
  for (const place of plan.places) {
    if (place <= plan.basePlace) continue
    const lowerPlace = place - 1
    assert.ok(plan.places.includes(lowerPlace), `lower wheel ${lowerPlace} must be rendered`)
    for (const move of allMoveStarts(plan, place)) {
      const lowerAtTrigger = absolute(plan, lowerPlace, move.t)
      const offset = Math.abs(lowerAtTrigger - Math.round(lowerAtTrigger / 10) * 10)
      assert.ok(offset < 1e-6, `wheel ${place} moved at ${move.t} before lower wheel ${lowerPlace} completed a turn (${lowerAtTrigger})`)
      const justBefore = relative(plan, place, Math.max(0, move.t - 0.01))
      assert.ok(justBefore <= move.from + 1e-9, `wheel ${place} moved early at ${move.t}`)
    }
  }
}

test('base place picks the gear train without spinning millions of decimal cells', () => {
  assert.equal(costRollBasePlace(0, 4), null)
  assert.equal(costRollBasePlace(1, 4), 0)
  assert.equal(costRollBasePlace(26, 4), 0)
  assert.equal(costRollBasePlace(100, 4), 0)
  assert.equal(costRollBasePlace(0.1, 4), -3)
  assert.equal(costRollBasePlace(0.01, 4), -4)
  assert.equal(costRollBasePlace(0.001, 4), -4)
  assert.equal(costRollBasePlace(0.0001, 4), -4)
  assert.equal(costRollBasePlace(0.0000005, 8), -8)
})

test('steps are counted from wheel phase, not from floor(delta / place)', () => {
  assert.equal(costRollSteps(8, 18, 1), 1)
  assert.equal(costRollSteps(8, 34, 1), 3)
  assert.equal(costRollSteps(99, 100, 1), 1)
  assert.equal(costRollSteps(99, 100, 2), 1)
  assert.equal(costRollSteps(0.9999, 1.0001, -3), 1)
  assert.equal(costRollSteps(0.9999, 1.0001, 0), 1)
  // The canonical count is a million cells; the plan deliberately skips
  // that wheel and rolls it one digit instead (covered below).
  assert.equal(costRollSteps(100, 200.0001, -4), 1000001)
})

test('+26 turns units twice and moves tens once per full units revolution', () => {
  const plan = planOf(0, 26)
  assert.equal(plan.basePlace, 0)
  assert.equal(plan.baseSteps, 26)
  assert.equal(relative(plan, 0, plan.duration), 26)
  assert.equal(relative(plan, 1, plan.duration), 2)
  const starts = allMoveStarts(plan, 1)
  assert.equal(starts.length, 2)
  assert.ok(Math.abs(absolute(plan, 0, starts[0].t) - 10) < 1e-6)
  assert.ok(Math.abs(absolute(plan, 0, starts[1].t) - 20) < 1e-6)
  assertExactEnd(plan)
  assertMonotonic(plan)
  assertCarryGate(plan)
})

test('+100 turns units ten times and only lets hundreds move after tens rounds', () => {
  const plan = planOf(0, 100)
  assert.equal(plan.baseSteps, 100)
  assert.equal(relative(plan, 1, plan.duration), 10)
  assert.equal(relative(plan, 2, plan.duration), 1)
  const hundreds = allMoveStarts(plan, 2)
  assert.equal(hundreds.length, 1)
  assert.ok(Math.abs(absolute(plan, 1, hundreds[0].t) - 10) < 1e-6, 'hundreds must wait for the tens revolution')
  assertExactEnd(plan)
  assertMonotonic(plan)
  assertCarryGate(plan)
})

test('a phase-carry start (8) counts the extra tens crossings', () => {
  const plan = planOf(8, 18)
  assert.equal(plan.baseSteps, 10)
  assert.equal(relative(plan, 1, plan.duration), 1)
  const starts = allMoveStarts(plan, 1)
  assert.equal(starts.length, 1)
  assert.ok(Math.abs(absolute(plan, 0, starts[0].t) - 10) < 1e-6, 'tens must move when units passes 9 -> 0')
  assertExactEnd(plan)
  assertCarryGate(plan)

  const long = planOf(8, 34)
  assert.equal(relative(long, 1, long.duration), 3)
  assert.deepEqual(allMoveStarts(long, 1).map((move) => Math.round(absolute(long, 0, move.t))), [10, 20, 30])
  assertExactEnd(long)
  assertCarryGate(long)
})

test('a fractional base keeps the lower-digit phase (0.0599 -> 0.1599)', () => {
  const plan = planOf(0.0599, 0.1599)
  assert.equal(plan.basePlace, -3)
  assert.equal(plan.baseSteps, 100)
  assert.equal(relative(plan, -3, plan.duration), 100)
  assert.equal(relative(plan, -4, plan.duration), 0)
  // Thousandths starts at 9 and ends at 9 after ten turns; rounding the
  // start to 60 would end at 0 and need a backwards-looking correction.
  assert.equal(finalDigit(plan, -3), 9)
  assertExactEnd(plan)
  assertMonotonic(plan)
  assertCarryGate(plan)
})

test('decimal scales keep the same gear ratio', () => {
  const cent = planOf(0, 0.01)
  assert.equal(cent.basePlace, -4)
  assert.equal(relative(cent, -4, cent.duration), 100)
  assert.equal(relative(cent, -3, cent.duration), 10)
  assert.equal(relative(cent, -2, cent.duration), 1)
  assert.equal(relative(cent, -1, cent.duration), 0)
  assertExactEnd(cent)
  assertMonotonic(cent)
  assertCarryGate(cent)

  const mil = planOf(0, 0.001)
  assert.equal(relative(mil, -4, mil.duration), 10)
  assert.equal(relative(mil, -3, mil.duration), 1)
  assertExactEnd(mil)
  assertCarryGate(mil)
})

test('a chain of 9 -> 0 carries crosses every decimal place exactly once', () => {
  const plan = planOf(0.9999, 1.0001)
  assert.equal(relative(plan, -4, plan.duration), 2)
  for (const place of [-3, -2, -1, 0]) assert.equal(relative(plan, place, plan.duration), 1)
  assertExactEnd(plan)
  assertMonotonic(plan)
  assertCarryGate(plan)
})

test('99 -> 100 cascades units, tens and hundreds in order', () => {
  const plan = planOf(99, 100)
  assert.equal(relative(plan, 0, plan.duration), 1)
  assert.equal(relative(plan, 1, plan.duration), 1)
  assert.equal(relative(plan, 2, plan.duration), 1)
  assertExactEnd(plan)
  assertCarryGate(plan)
})

test('a wide delta keeps sub-base decimals to a short forward roll', () => {
  const plan = planOf(100.0000, 200.0001)
  assert.equal(plan.basePlace, 0)
  assert.equal(relative(plan, 0, plan.duration), 100)
  assert.equal(relative(plan, 1, plan.duration), 10)
  assert.equal(relative(plan, 2, plan.duration), 1)
  assert.equal(relative(plan, -4, plan.duration), 1, 'ten-thousandths must not spin a million cells')
  assertExactEnd(plan)
  assertMonotonic(plan)
})

test('every plan ends on whole cells and never moves a wheel backwards', () => {
  const cases = [
    [0, 0.0001], [0, 0.0009], [0, 0.0099], [0, 0.05], [0, 0.5],
    [0, 1], [0, 9], [0, 10], [0, 26], [0, 99], [0, 100], [0, 999],
    [7, 13], [8, 34], [19, 21], [95, 105], [99, 100], [99.9999, 100.0001],
    [100, 200.0001], [123.4567, 123.4572], [999.9999, 1000.0001],
  ]
  for (const [from, to] of cases) {
    const plan = planOf(from, to)
    assertExactEnd(plan)
    assertMonotonic(plan)
  }
})

test('quantisation matches the rendered precision', () => {
  assert.equal(costRollQuantize(1.23456, 4), 1.2346)
  assert.equal(costRollQuantize(0.00004, 4), 0)
  assert.equal(costRollQuantize(999.99999, 2), 1000)
  assert.deepEqual([...costRollPlaces(2, 2)], [1, 0, -1, -2])
})
