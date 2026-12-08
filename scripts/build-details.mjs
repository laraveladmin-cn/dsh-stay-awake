/**
 * Generates the plugin-detail Markdown documents in `docs/DETAIL.<locale>.md`.
 *
 * A detail document is deliberately tiny: a language switcher (so readers who
 * hit the plugin page from another locale can jump to the README they read)
 * plus the three localized UI previews — status bar, settings panel and cost
 * statistics. The host renders every image and link in the document.
 *
 * Usage:
 *   node scripts/build-details.mjs            # write all documents
 *   node scripts/build-details.mjs --check    # fail if any is out of date
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const check = process.argv.includes('--check')
const read = (path) => readFileSync(join(root, path), 'utf8')
const locales = [
  'zh', 'zh-Hant', 'en', 'ar', 'de', 'es', 'fr', 'hi', 'id', 'it',
  'ja', 'ko', 'nl', 'pl', 'pt', 'ru', 'th', 'tr', 'vi',
]
const repo = 'https://github.com/laraveladmin-cn/dsh-stay-awake/blob/main'
const readmeUrl = (code) => code === 'zh' ? `${repo}/README.md` : `${repo}/docs/readme/${code}.md`

const data = new Map(locales.map((code) => [code, JSON.parse(read(`i18n/${code}.json`))]))
const label = (code) => data.get(code).label
const string = (code, key) => {
  const value = data.get(code).strings[key]
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`missing i18n string ${code}:${key}`)
  }
  return value
}
const preview = (code) => ['zh', 'zh-Hant', 'en'].includes(code)
  ? `detail.${code}.svg`
  : 'detail.en.svg'

let stale = 0
for (const code of locales) {
  const nav = locales.map((target) => {
    const name = label(target)
    return target === code ? `**${name}**` : `[${name}](${readmeUrl(target)})`
  }).join(' · ')
  const images = [
    `![${string(code, 'brand')}](images/indicator.${code}.svg)`,
    `![${string(code, 'panel.open')}](images/panel.${code}.svg)`,
    `![${string(code, 'cost.panelTitle')}](images/${preview(code)})`,
  ]
  const document = `${nav}\n\n${images.join('\n\n')}\n`
  const target = join(root, 'docs', `DETAIL.${code}.md`)

  if (check) {
    let current = ''
    try {
      current = read(`docs/DETAIL.${code}.md`)
    } catch {
      current = ''
    }
    if (current !== document) {
      console.error(`build-details: docs/DETAIL.${code}.md is out of date`)
      stale += 1
    }
    continue
  }
  writeFileSync(target, document, 'utf8')
}

if (check) {
  if (stale > 0) process.exitCode = 1
  else console.log(`build-details: ${locales.length} localized detail documents are up to date`)
} else {
  console.log(`build-details: wrote ${locales.length} localized detail documents`)
}
