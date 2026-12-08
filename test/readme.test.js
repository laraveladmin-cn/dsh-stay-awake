import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(fileURLToPath(import.meta.url)) + '/..'
const LOCALES = ['zh', 'zh-Hant', 'en', 'ar', 'de', 'es', 'fr', 'hi', 'id', 'it', 'ja', 'ko', 'nl', 'pl', 'pt', 'ru', 'th', 'tr', 'vi']

const label = (code) => JSON.parse(readFileSync(join(ROOT, 'i18n', `${code}.json`), 'utf8')).label
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

test('the root README links every language version', () => {
  const root = readFileSync(join(ROOT, 'README.md'), 'utf8')
  for (const code of LOCALES) {
    const name = label(code)
    if (code === 'zh') {
      assert.ok(root.includes(`**${name}**`), 'root README marks Simplified Chinese as current')
      continue
    }
    // npm renders relative links badly, so the root switcher uses absolute repo URLs.
    const link = new RegExp(`\\[${escape(name)}\\]\\(https://github\\.com/laraveladmin-cn/dsh-stay-awake/blob/main/docs/readme/${code}\\.md\\)`)
    assert.match(root, link, `root README must link the ${code} version`)
    assert.ok(existsSync(join(ROOT, 'docs', 'readme', `${code}.md`)), `docs/readme/${code}.md must exist`)
  }
})

test('every translated README carries the switcher, its schematic and no broken image', () => {
  const source = readFileSync(join(ROOT, 'docs', 'readme', 'en.md'), 'utf8')
  const headings = (source.match(/^## /gm) ?? []).length
  for (const code of LOCALES) {
    if (code === 'zh') continue
    const text = readFileSync(join(ROOT, 'docs', 'readme', `${code}.md`), 'utf8')
    assert.ok(text.includes(`../images/panel.${code}.svg`), `${code} must reference its localized panel schematic`)
    assert.ok(text.includes(`../images/indicator.${code}.svg`), `${code} must reference its localized indicator schematic`)
    assert.ok(text.includes(`**${label(code)}**`), `${code} must bold its own language in the switcher`)
    assert.ok(!text.includes('preview.png'), `${code} must not reuse the Chinese screenshot`)
    const ownHeadings = (text.match(/^## /gm) ?? []).length
    assert.equal(ownHeadings, headings, `${code} must keep the English section count`)
    assert.ok(existsSync(join(ROOT, 'docs', 'images', `panel.${code}.svg`)))
    assert.ok(existsSync(join(ROOT, 'docs', 'images', `indicator.${code}.svg`)))
  }
})

test('every README shows a cost schematic and the shipped files exist', () => {
  for (const code of ['zh', 'zh-Hant', 'en']) {
    assert.ok(existsSync(join(ROOT, 'docs', 'images', `cost.${code}.svg`)), `cost.${code}.svg must exist`)
  }
  for (const code of LOCALES) {
    const file = code === 'zh' ? join(ROOT, 'README.md') : join(ROOT, 'docs', 'readme', `${code}.md`)
    const text = readFileSync(file, 'utf8')
    const expected = ['zh', 'zh-Hant', 'en'].includes(code) ? `cost.${code}.svg` : 'cost.en.svg'
    assert.ok(text.includes(expected), `${code} must reference ${expected}`)
  }
})

test('every detail document carries three previews and an external QQ community card', () => {
  const qqImage = 'https://cdn.jsdelivr.net/gh/laraveladmin-cn/dsh-stay-awake@main/docs/images/qq-group.png'
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
  assert.ok(pkg.files.includes('!docs/images/qq-group.png'), 'the QQ image must not be packed into the plugin')
  assert.ok(existsSync(join(ROOT, 'docs/images/qq-group.png')), 'the QQ image must exist in the repository')

  for (const code of LOCALES) {
    const doc = readFileSync(join(ROOT, 'docs', `DETAIL.${code}.md`), 'utf8').trim()
    const lines = doc.split('\n').filter(Boolean)
    assert.equal(lines.length, 7, `${code} DETAIL must be a switcher, three previews and a QQ card`)
    assert.ok(lines[0].includes(`**${label(code)}**`), `${code} DETAIL must bold its own language`)
    assert.ok(doc.includes('391528810'), `${code} DETAIL must include the QQ group number`)
    const expected = [
      `images/indicator.${code}.svg`,
      `images/panel.${code}.svg`,
      ['zh', 'zh-Hant', 'en'].includes(code) ? `images/detail.${code}.svg` : 'images/detail.en.svg',
      qqImage,
    ]
    const images = lines.map((line) => {
      const match = /^!\[[^\]]*\]\(([^)]+)\)$/u.exec(line)
      return match === null ? undefined : match[1]
    }).filter((image) => image !== undefined)
    assert.deepEqual(images, expected, `${code} DETAIL preview order`)
    for (const image of expected.slice(0, 3)) {
      const file = join(ROOT, 'docs', image)
      assert.ok(existsSync(file), `${code} preview image ${image} must exist`)
      assert.ok(statSync(file).size < 5 * 1024 * 1024, `${code} preview image must stay under 5 MiB`)
    }
  }
})
