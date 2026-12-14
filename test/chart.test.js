import test from 'node:test'
import assert from 'node:assert/strict'

import { pinReadmeChart, renderChart } from '../scripts/build-downloads-chart.mjs'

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

test('the README image is pinned to a commit, never to the moving main alias', () => {
  const readme = '![x](https://cdn.jsdelivr.net/gh/laraveladmin-cn/dsh-stay-awake@main/docs/images/downloads.svg)'
  assert.equal(
    pinReadmeChart(readme, 'abc1234'),
    '![x](https://cdn.jsdelivr.net/gh/laraveladmin-cn/dsh-stay-awake@abc1234/docs/images/downloads.svg)',
  )
  // Re-pinning to the same revision is a no-op; a new one wins.
  const pinned = pinReadmeChart(readme, 'abcdef1234567890')
  assert.equal(pinReadmeChart(pinned, 'abcdef1234567890'), pinned)
  assert.match(pinReadmeChart(pinned, '0123456'), /@0123456\/docs\/images\/downloads\.svg/u)
  // Bad input or a README without the chart is reported, not guessed at.
  assert.equal(pinReadmeChart(readme, 'not-a-sha'), null)
  assert.equal(pinReadmeChart('no chart here', 'abc1234'), null)
})
