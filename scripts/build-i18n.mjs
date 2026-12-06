#!/usr/bin/env node
/**
 * Generate the client-half dictionaries and the plugin-manager locale files.
 *
 * The translation source of truth is `i18n/<locale>.json` (one file per
 * language). `client.js` must stay a single self-contained bundle — the module
 * loader gives it no relative imports — so the dictionaries are embedded
 * between the `i18n:begin` / `i18n:end` markers here. Edit the JSON (or add a
 * locale), then run `npm run i18n`; `npm test` fails on drift.
 *
 * Usage:
 *   node scripts/build-i18n.mjs           # write client.js + locale/*.json
 *   node scripts/build-i18n.mjs --check   # exit 1 when the tree is out of date
 */

import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const I18N_DIR = join(ROOT, 'i18n')
const CLIENT = join(ROOT, 'client.js')
const LOCALE_DIR = join(ROOT, 'locale')

/** Display/registration order: baselines first, then the rest alphabetically. */
const ORDER = [
  'zh', 'zh-Hant', 'en',
  'ar', 'de', 'es', 'fr', 'hi', 'id', 'it', 'ja', 'ko', 'nl', 'pl', 'pt', 'ru', 'th', 'tr', 'vi',
]

/** Languages the running DSH ships itself; everything else needs addLanguage. */
const DSH_NATIVE = new Set(['zh', 'en', 'ja', 'es', 'fr', 'de', 'ru', 'pt'])

const LOCALE_ID = /^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/u

const checkOnly = process.argv.includes('--check')
const problems = []

function readLocale(code) {
  let data
  try {
    data = JSON.parse(readFileSync(join(I18N_DIR, `${code}.json`), 'utf8'))
  } catch (error) {
    problems.push(`i18n/${code}.json: ${error.message}`)
    return null
  }
  if (data.locale !== code) problems.push(`i18n/${code}.json: "locale" must be "${code}"`)
  if (!LOCALE_ID.test(code)) problems.push(`i18n/${code}.json: invalid locale id`)
  if (typeof data.label !== 'string' || data.label.trim() === '') problems.push(`i18n/${code}.json: missing label`)
  const fallback = data.fallback ?? null
  if (code === 'zh' || code === 'en') {
    if (fallback !== null) problems.push(`i18n/${code}.json: a baseline locale has no fallback`)
  } else if (!DSH_NATIVE.has(code)) {
    if (fallback === null) problems.push(`i18n/${code}.json: a contributed locale needs a fallback`)
    else if (!ORDER.includes(fallback)) problems.push(`i18n/${code}.json: fallback "${fallback}" is not registered`)
  }
  const title = data?.meta?.title
  const description = data?.meta?.description
  if (typeof title !== 'string' || title.trim() === '') problems.push(`i18n/${code}.json: missing meta.title`)
  if (typeof description !== 'string' || description.trim() === '') problems.push(`i18n/${code}.json: missing meta.description`)
  const detail = data?.meta?.detail
  if (detail !== undefined) {
    if (typeof detail !== 'string' || !/^docs\/[A-Za-z0-9._-]+\.md$/.test(detail)) {
      problems.push(`i18n/${code}.json: meta.detail must be a docs/*.md path`)
    } else {
      try {
        readFileSync(join(ROOT, detail), 'utf8')
      } catch {
        problems.push(`i18n/${code}.json: meta.detail file ${detail} does not exist`)
      }
    }
  }
  const strings = data?.strings
  if (strings === null || typeof strings !== 'object') {
    problems.push(`i18n/${code}.json: missing strings`)
    return null
  }
  for (const [key, value] of Object.entries(strings)) {
    if (typeof value !== 'string' || value.trim() === '') problems.push(`i18n/${code}.json: empty value for "${key}"`)
  }
  if (data.rtl !== undefined && typeof data.rtl !== 'boolean') problems.push(`i18n/${code}.json: "rtl" must be a boolean`)
  if (!Array.isArray(data.aliases) || data.aliases.length === 0) problems.push(`i18n/${code}.json: "aliases" must be a non-empty array`)
  else {
    for (const alias of data.aliases) {
      if (typeof alias !== 'string' || alias.trim() === '' || !LOCALE_ID.test(alias)) {
        problems.push(`i18n/${code}.json: bad alias ${JSON.stringify(alias)}`)
      }
    }
  }
  return {
    code, label: data.label, fallback,
    meta: { title, description, ...(detail === undefined ? {} : { detail }) },
    strings,
    rtl: data.rtl === true,
    aliases: Array.isArray(data.aliases) ? data.aliases.map((alias) => String(alias).toLowerCase()) : [],
  }
}

const present = readdirSync(I18N_DIR)
  .filter((name) => name.endsWith('.json') && name !== 'language-names.json')
  .map((name) => name.slice(0, -5)).sort()
if (!readdirSync(I18N_DIR).includes('language-names.json')) problems.push('i18n/language-names.json is missing')
for (const code of ORDER) {
  if (!present.includes(code)) problems.push(`i18n/${code}.json is missing`)
}
for (const code of present) {
  if (!ORDER.includes(code)) problems.push(`i18n/${code}.json is not in ORDER (add it to the script)`)
}

const locales = ORDER.map(readLocale).filter((entry) => entry !== null)
const baseline = locales.find((entry) => entry.code === 'zh')
if (baseline === undefined) {
  console.error('build-i18n: i18n/zh.json is required as the key-set source of truth')
  process.exit(1)
}
const keys = Object.keys(baseline.strings)
for (const locale of locales) {
  const extra = Object.keys(locale.strings).filter((key) => !keys.includes(key))
  const missing = keys.filter((key) => !(key in locale.strings))
  if (missing.length > 0) problems.push(`i18n/${locale.code}.json: missing keys ${missing.join(', ')}`)
  if (extra.length > 0) problems.push(`i18n/${locale.code}.json: unknown keys ${extra.join(', ')}`)
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`build-i18n: ${problem}`)
  process.exit(1)
}

// `languageNames[ui][target]` is the target language's name written in the
// interface language — the `native（translated）` label the selector shows.
let languageNames = null
try {
  languageNames = JSON.parse(readFileSync(join(I18N_DIR, 'language-names.json'), 'utf8'))
} catch (error) {
  problems.push(`i18n/language-names.json: ${error.message}`)
}
if (languageNames !== null) {
  for (const ui of ORDER) {
    const table = languageNames[ui]
    if (table === null || typeof table !== 'object') {
      problems.push(`i18n/language-names.json: missing table for ${ui}`)
      continue
    }
    for (const target of ORDER) {
      const value = table[target]
      if (typeof value !== 'string' || value.trim() === '') {
        problems.push(`i18n/language-names.json: ${ui} -> ${target} is empty`)
      }
    }
    for (const key of Object.keys(table)) {
      if (!ORDER.includes(key)) problems.push(`i18n/language-names.json: ${ui} has unknown target ${key}`)
    }
  }
}

const dicts = Object.fromEntries(locales.map((locale) => [locale.code, locale.strings]))
const rtlLocales = locales.filter((locale) => locale.rtl).map((locale) => locale.code)

// Locale aliases collapse the many spellings a browser or DSH preference can
// report (zh-CN, zh-Hans, …) onto the one dictionary we ship. One alias may
// belong to one locale only, so a typo cannot silently split a language.
const aliases = {}
for (const locale of locales) {
  for (const alias of locale.aliases) {
    if (aliases[alias] !== undefined && aliases[alias] !== locale.code) {
      problems.push(`alias "${alias}" is claimed by both ${aliases[alias]} and ${locale.code}`)
      continue
    }
    aliases[alias] = locale.code
  }
}
for (const locale of locales) {
  if (aliases[locale.code] === undefined) problems.push(`locale ${locale.code} does not claim its own id as an alias`)
}
const body = [
  '    // i18n:begin — generated from i18n/*.json by `npm run i18n`; do not edit by hand.',
  `    const DICTS = ${JSON.stringify(dicts, null, 2).replaceAll('\n', '\n    ')}`,
  `    const RTL_LOCALES = ${JSON.stringify(rtlLocales)}`,
  `    const LOCALE_ALIASES = ${JSON.stringify(aliases, null, 2).replaceAll('\n', '\n    ')}`,
  `    const LANGUAGE_IDS = ${JSON.stringify(locales.map((locale) => locale.code))}`,
  `    const LANGUAGE_LABELS = ${JSON.stringify(Object.fromEntries(locales.map((locale) => [locale.code, locale.label])), null, 2).replaceAll('\n', '\n    ')}`,
  `    const LANGUAGE_NAMES = ${JSON.stringify(languageNames ?? {}, null, 2).replaceAll('\n', '\n    ')}`,
  '    // i18n:end',
].join('\n')

const client = readFileSync(CLIENT, 'utf8')
const start = client.indexOf('    // i18n:begin')
const end = client.indexOf('    // i18n:end')
if (start < 0 || end < 0) {
  console.error('build-i18n: client.js is missing the i18n markers')
  process.exit(1)
}
const nextClient = `${client.slice(0, start)}${body}${client.slice(end + '    // i18n:end'.length)}`

const localeFiles = new Map()
for (const locale of locales) {
  localeFiles.set(locale.code, `${JSON.stringify({ meta: locale.meta }, null, 2)}\n`)
}

let drifted = false
if (nextClient !== client) drifted = true
for (const [code, content] of localeFiles) {
  let current = null
  try {
    current = readFileSync(join(LOCALE_DIR, `${code}.json`), 'utf8')
  } catch {
    current = null
  }
  if (current !== content) drifted = true
}

if (checkOnly) {
  if (drifted) {
    console.error('build-i18n: generated output is out of date — run `npm run i18n`')
    process.exit(1)
  }
  console.log(`build-i18n: ${locales.length} locales in sync (${keys.length} keys each)`)
  process.exit(0)
}

if (nextClient !== client) writeFileSync(CLIENT, nextClient)
for (const [code, content] of localeFiles) writeFileSync(join(LOCALE_DIR, `${code}.json`), content)
console.log(`build-i18n: wrote client.js dictionaries and ${localeFiles.size} locale files (${keys.length} keys each)`)
