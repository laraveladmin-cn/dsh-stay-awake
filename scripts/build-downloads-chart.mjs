#!/usr/bin/env node
/**
 * Render the npm download trend as a self-contained SVG for the README.
 *
 * Data comes from the public npm Downloads API (range endpoint, no token), so
 * the GitHub Action can refresh it weekly; every run rewrites the same file.
 * The chart is text-light so one image serves every localized README.
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'docs', 'images', 'downloads.svg')
const PACKAGE = process.env.NPM_PACKAGE ?? '@laraveladmin/dsh-stay-awake'
const DAYS = 90
const WIDTH = 760
const HEIGHT = 220
const PAD = { left: 44, right: 16, top: 18, bottom: 28 }

/**
 * @param {{ day: string, downloads: number }[]} points oldest first
 * @param {{ updated: string }} meta
 */
export function renderChart(points, meta) {
  const window = points.filter((point) => typeof point?.downloads === 'number')
  // A new package has a long zero prefix and an incomplete last day; plotting
  // them flat makes the trend unreadable, so keep one lead-in day and drop the
  // trailing days the API has not finished counting.
  const first = window.findIndex((point) => point.downloads > 0)
  let end = window.length - 1
  while (end > 0 && window[end].downloads === 0) end -= 1
  const data = first === -1 ? window.slice(-30) : window.slice(Math.max(0, first - 1), end + 1)
  const max = Math.max(1, ...data.map((point) => point.downloads))
  const plotW = WIDTH - PAD.left - PAD.right
  const plotH = HEIGHT - PAD.top - PAD.bottom
  const x = (index) => PAD.left + (data.length <= 1 ? plotW / 2 : (index / (data.length - 1)) * plotW)
  const y = (value) => PAD.top + plotH - (value / max) * plotH
  const line = data.map((point, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${y(point.downloads).toFixed(1)}`).join(' ')
  const area = `${line} L${x(data.length - 1).toFixed(1)},${(PAD.top + plotH).toFixed(1)} L${x(0).toFixed(1)},${(PAD.top + plotH).toFixed(1)} Z`
  const from = data[0]?.day ?? ''
  const last = data[data.length - 1]?.day ?? ''
  const short = (day) => (day.length >= 10 ? day.slice(5) : day)
  const total = data.reduce((sum, point) => sum + point.downloads, 0)
  const ticks = [0, 0.5, 1].map((ratio) => Math.round(max * ratio))
  const grid = ticks.map((value) => {
    const yy = y(value).toFixed(1)
    return `<line x1="${PAD.left}" y1="${yy}" x2="${WIDTH - PAD.right}" y2="${yy}" stroke="#8b93a3" stroke-opacity=".18" stroke-width="1"/>
<text x="${PAD.left - 8}" y="${Number(yy) + 3.5}" text-anchor="end" font-family="Helvetica,Arial,sans-serif" font-size="10" fill="#8b93a3">${value.toLocaleString('en-US')}</text>`
  }).join('\n')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}" role="img" aria-label="npm downloads per day, last ${data.length} days">
<defs>
  <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#22c55e" stop-opacity=".28"/>
    <stop offset="1" stop-color="#22c55e" stop-opacity=".02"/>
  </linearGradient>
</defs>
<rect width="${WIDTH}" height="${HEIGHT}" fill="none"/>
${grid}
<path d="${area}" fill="url(#fill)"/>
<path d="${line}" fill="none" stroke="#22c55e" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
<text x="${PAD.left}" y="${HEIGHT - 8}" font-family="Helvetica,Arial,sans-serif" font-size="10" fill="#8b93a3">${short(from)}</text>
<text x="${WIDTH - PAD.right}" y="${HEIGHT - 8}" text-anchor="end" font-family="Helvetica,Arial,sans-serif" font-size="10" fill="#8b93a3">${short(last)}</text>
<text x="${WIDTH - PAD.right}" y="${PAD.top + 10}" text-anchor="end" font-family="Helvetica,Arial,sans-serif" font-size="10" fill="#8b93a3">${total.toLocaleString('en-US')} downloads · updated ${meta.updated}</text>
</svg>
`
}

const README = join(ROOT, 'README.md')

/**
 * Point the README's chart image at one immutable commit.
 *
 * A stable URL (`@main`) is a cache trap: GitHub's camo proxy and jsDelivr's
 * branch alias both key on the URL, so a refreshed SVG under the same address
 * keeps showing the old picture for hours or days — which reads as "the chart
 * is frozen". Pinning the image to the commit that contains it changes the URL
 * on every run, so every cache sees a new resource.
 *
 * @param {string} text README contents
 * @param {string} rev short commit SHA (7-40 hex chars); jsDelivr 404s full 40-char SHAs
 * @returns {string|null} updated README, or null when no chart image is found
 */
export function pinReadmeChart(text, rev) {
  if (typeof rev !== 'string' || !/^[0-9a-f]{7,40}$/iu.test(rev)) return null
  const pattern = /(cdn\.jsdelivr\.net\/gh\/laraveladmin-cn\/dsh-stay-awake)@[A-Za-z0-9._-]+(\/docs\/images\/downloads\.svg)/u
  if (!pattern.test(text)) return null
  return text.replace(pattern, `$1@${rev}$2`)
}

async function fetchRange(packageName, days) {
  const end = new Date(Date.now() - 86_400_000)
  const start = new Date(end.getTime() - (days - 1) * 86_400_000)
  const iso = (date) => date.toISOString().slice(0, 10)
  const url = `https://api.npmjs.org/downloads/range/${iso(start)}:${iso(end)}/${encodeURIComponent(packageName)}`
  const response = await fetch(url, { headers: { accept: 'application/json' } })
  if (!response.ok) throw new Error(`downloads API ${response.status}`)
  const body = await response.json()
  return (body.downloads ?? []).map((entry) => ({ day: entry.day, downloads: entry.downloads }))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // `--link <rev>`: only re-point the README at an existing chart commit. The
  // workflow calls this after committing the SVG, so the URL names the commit
  // that actually contains the new picture.
  const linkIndex = process.argv.indexOf('--link')
  if (linkIndex >= 0) {
    const rev = process.argv[linkIndex + 1]
    const current = readFileSync(README, 'utf8')
    const next = pinReadmeChart(current, rev)
    if (next === null) throw new Error('README does not reference the downloads chart')
    if (next !== current) writeFileSync(README, next)
    console.log(`build-downloads-chart: README chart pinned to @${rev}`)
    process.exit(0)
  }
  const points = await fetchRange(PACKAGE, DAYS)
  if (points.length === 0) throw new Error('downloads API returned no points')
  const updated = new Date().toISOString().slice(0, 10)
  writeFileSync(OUT, renderChart(points, { updated }))
  console.log(`build-downloads-chart: wrote ${OUT} (${points.length} days, updated ${updated})`)
}
