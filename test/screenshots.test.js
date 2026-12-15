import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(fileURLToPath(import.meta.url)) + '/..'
const DECLARATION = join(ROOT, 'screenshots.json')

// The community catalog reads `screenshots.json` beside package.json at build
// time and the market only renders https images on GitHub hosting, so a
// declaration that breaks these rules leaves the listing with no screenshot
// and no visible error. Keep every rule here in step with
// https://github.com/awesome-dsh-plugin/awesome-dsh-plugin (contributing.md,
// scripts/probe-screenshots.mjs).
const GITHUB_HOSTS = new Set([
  'raw.githubusercontent.com',
  'user-images.githubusercontent.com',
  'camo.githubusercontent.com',
  'github.com',
])
const MAX_IMAGES = 8
const MAX_BYTES = 5 * 1024 * 1024
// Total bytes across the declared set. A mainland connection reaches GitHub
// through a proxy that tops out around a hundred KB/s and spends 0.5-2 s per
// request, so a set of near-MB PNGs is a ten-second card; the budget keeps a
// future screenshot from quietly reintroducing that.
const BUDGET_BYTES = 384 * 1024
const RASTER = /\.(?:png|jpe?g|webp)$/i

const declared = () => {
  assert.ok(existsSync(DECLARATION), 'screenshots.json must exist beside package.json')
  const doc = JSON.parse(readFileSync(DECLARATION, 'utf8'))
  const list = Array.isArray(doc) ? doc : doc?.screenshots
  assert.ok(Array.isArray(list), 'screenshots.json must be an array or {"screenshots": [...]}')
  return list
}

const magicMatches = (file, bytes) => {
  if (file.toLowerCase().endsWith('.png')) return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  if (/\.jpe?g$/i.test(file)) return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  if (file.toLowerCase().endsWith('.webp')) return bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP'
  return false
}

test('the market screenshot declaration lists 1-8 images', () => {
  const list = declared()
  assert.ok(list.length >= 1 && list.length <= MAX_IMAGES, `declare 1-${MAX_IMAGES} images, got ${list.length}`)
  for (const entry of list) {
    assert.equal(typeof entry, 'string', 'every screenshot entry must be a string')
    assert.ok(entry.trim() !== '', 'every screenshot entry must be non-empty')
  }
  assert.equal(new Set(list).size, list.length, 'screenshot entries must not repeat')
})

test('every declared screenshot resolves to a live raster image', () => {
  let total = 0
  for (const entry of declared()) {
    const value = entry.trim()
    if (/^https?:\/\//i.test(value)) {
      const url = new URL(value)
      assert.equal(url.protocol, 'https:', `absolute screenshot URLs must be https: ${value}`)
      assert.ok(GITHUB_HOSTS.has(url.hostname), `absolute screenshot URLs must use GitHub hosting: ${value}`)
      assert.ok(!/\.svg$/i.test(url.pathname), `the market does not render SVG screenshots: ${value}`)
      continue
    }
    assert.ok(!value.startsWith('/'), `relative screenshot paths must stay inside the repository: ${value}`)
    assert.ok(!value.split('/').includes('..'), `relative screenshot paths must stay inside the repository: ${value}`)
    assert.match(value, RASTER, `the market only renders raster screenshots: ${value}`)
    const file = join(ROOT, value)
    assert.ok(existsSync(file), `declared screenshot must exist in the repository: ${value}`)
    const size = statSync(file).size
    total += size
    assert.ok(size > 0 && size <= MAX_BYTES, `declared screenshot must be under 5 MiB: ${value}`)
    assert.ok(magicMatches(value, readFileSync(file).subarray(0, 16)), `declared screenshot is not a real ${value.split('.').pop().toUpperCase()}: ${value}`)
  }
  assert.ok(total <= BUDGET_BYTES, `the declared set is ${Math.round(total / 1024)} KiB; keep it under ${BUDGET_BYTES / 1024} KiB so the market card and lightbox stay fast on the mainland proxy route`)
})

test('the shipped panel screenshot is the declared cover and the README preview', () => {
  const list = declared().map((entry) => entry.trim())
  assert.ok(list.includes('docs/preview.webp'), 'docs/preview.webp must stay declared')
  // The card shows the first three declared shots and the detail strip caps at
  // six. English leads the card; the Chinese panel and feature shots live
  // inside the six-shot detail set.
  assert.equal(list[0], 'docs/images/market/panel.en.webp', 'the English panel must lead the card')
  assert.ok(list.indexOf('docs/preview.webp') >= 3, 'the Chinese panel must sit inside the six-shot detail set')
  for (const [zh, en] of [
    ['docs/images/market/cost.zh.webp', 'docs/images/market/cost.en.webp'],
    ['docs/images/market/sounds.zh.webp', 'docs/images/market/sounds.en.webp'],
  ]) {
    assert.ok(list.includes(zh) && list.includes(en), `the market set must pair ${zh} with ${en}`)
  }
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8')
  // Served from the repository, not from the last published tarball: the npm
  // jsDelivr URL keeps showing the previous release's picture until the next
  // publish, which is exactly how the v0.6.0 panel outlived the UI.
  assert.ok(
    readme.includes('https://cdn.jsdelivr.net/gh/laraveladmin-cn/dsh-stay-awake@main/docs/preview.webp'),
    'README 效果预览 must show the repository copy of docs/preview.webp',
  )
})
