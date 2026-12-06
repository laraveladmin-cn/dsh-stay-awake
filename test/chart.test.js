import test from 'node:test'
import assert from 'node:assert/strict'

import { renderChart } from '../scripts/build-downloads-chart.mjs'

const series = (values) => values.map((downloads, index) => ({
  day: `2026-11-${String(index + 1).padStart(2, '0')}`,
  downloads,
}))

test('the chart renders the trimmed series with totals and dates', () => {
  const svg = renderChart(series([0, 0, 10, 30, 20, 0]), { updated: '2026-12-07' })
  assert.match(svg, /<svg /)
  assert.match(svg, /11-02/, 'one lead-in day before the first download')
  assert.match(svg, /11-05/, 'ends on the last counted day')
  assert.doesNotMatch(svg, /11-01</, 'the empty prefix is dropped')
  assert.match(svg, /60 downloads · updated 2026-12-07/)
  assert.match(svg, /viewBox="0 0 760 220"/)
})

test('an all-zero series still renders a chart', () => {
  const svg = renderChart(series([0, 0, 0]), { updated: '2026-12-07' })
  assert.match(svg, /<svg /)
  assert.doesNotMatch(svg, /NaN/)
})
