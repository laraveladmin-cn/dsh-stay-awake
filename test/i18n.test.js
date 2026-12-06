import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const I18N_DIR = join(ROOT, 'i18n')

/** The shipped catalog: baselines first, then alphabetical. */
const EXPECTED = [
  'ar', 'de', 'en', 'es', 'fr', 'hi', 'id', 'it', 'ja', 'ko',
  'nl', 'pl', 'pt', 'ru', 'tr', 'vi', 'zh', 'zh-Hant',
]
/** DSH ships these itself; the rest must be contributed through addLanguage. */
const DSH_NATIVE = ['zh', 'en', 'ja', 'es', 'fr', 'de', 'ru', 'pt']
const LATIN = ['en', 'de', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'tr', 'id', 'vi']

function load(code) {
  return JSON.parse(readFileSync(join(I18N_DIR, `${code}.json`), 'utf8'))
}

test('every shipped locale has the identical key set and no empty value', () => {
  const files = readdirSync(I18N_DIR).filter((name) => name.endsWith('.json'))
    .map((name) => name.slice(0, -5)).sort()
  assert.deepEqual(files, EXPECTED)

  const keys = Object.keys(load('zh').strings).sort()
  assert.ok(keys.length >= 54, `expected at least 54 keys, got ${keys.length}`)
  for (const code of EXPECTED) {
    const locale = load(code)
    assert.deepEqual(Object.keys(locale.strings).sort(), keys, `key set of ${code}`)
    for (const [key, value] of Object.entries(locale.strings)) {
      assert.equal(typeof value, 'string', `${code}.${key}`)
      assert.ok(value.trim() !== '', `${code}.${key} is empty`)
    }
  }
})

test('labels are unique, self-described, and fallbacks resolve', () => {
  const labels = new Set()
  for (const code of EXPECTED) {
    const locale = load(code)
    assert.ok(locale.label.trim() !== '', `${code} label`)
    assert.ok(!labels.has(locale.label), `duplicate label ${locale.label}`)
    labels.add(locale.label)
    if (DSH_NATIVE.includes(code)) {
      assert.equal(locale.fallback ?? null, null, `${code} should not declare a fallback`)
    } else {
      assert.ok(EXPECTED.includes(locale.fallback), `${code} fallback ${locale.fallback}`)
      assert.ok(!DSH_NATIVE.includes(code), `${code} is contributed, not native`)
    }
    assert.ok(locale.meta.title.trim() !== '', `${code} meta.title`)
    assert.ok(locale.meta.description.trim() !== '', `${code} meta.description`)
  }
  for (const code of ['zh', 'zh-Hant', 'en']) assert.equal(load(code).fallback ?? null, code === 'zh-Hant' ? 'zh' : null)
})

test('latin-script locales contain no CJK or Hangul text', () => {
  const cjk = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/u
  for (const code of LATIN) {
    for (const [key, value] of Object.entries(load(code).strings)) {
      assert.ok(!cjk.test(value), `${code}.${key} still contains CJK/Hangul: ${value}`)
    }
  }
})

test('the generated bundle and locale files match i18n/', () => {
  execFileSync(process.execPath, [join(ROOT, 'scripts', 'build-i18n.mjs'), '--check'], { stdio: 'pipe' })
})

test('right-to-left locales are declared in the data and generated', () => {
  const rtl = EXPECTED.filter((code) => load(code).rtl === true)
  assert.deepEqual(rtl, ['ar'], 'Arabic is the only RTL locale shipped today')
  for (const code of EXPECTED) {
    const flag = load(code).rtl
    assert.ok(flag === undefined || typeof flag === 'boolean', `${code}.rtl`)
  }
  const client = readFileSync(join(ROOT, 'client.js'), 'utf8')
  assert.ok(client.includes('const RTL_LOCALES = ["ar"]'), 'client.js must embed the RTL list')
  assert.ok(client.includes("dir: rtl ? 'rtl' : 'ltr'"), 'the panel and pill must switch dir')
  assert.ok(client.includes('text-align:start'), 'panel copy aligns with the reading direction')
})

test('client.js embeds every locale and contributes only the non-native ones', () => {
  const client = readFileSync(join(ROOT, 'client.js'), 'utf8')
  for (const code of EXPECTED) {
    assert.ok(client.includes(`"${code}": {`), `client.js is missing embedded ${code}`)
  }
  const extras = client.slice(client.indexOf('const EXTRA_LANGUAGES'))
  for (const code of ['zh-Hant', 'ko', 'it', 'nl', 'pl', 'tr', 'hi', 'id', 'vi', 'ar']) {
    assert.ok(extras.includes(`"id": "${code}"`), `EXTRA_LANGUAGES is missing ${code}`)
  }
  for (const code of DSH_NATIVE) {
    assert.ok(!extras.includes(`"id": "${code}"`), `EXTRA_LANGUAGES must not re-add native ${code}`)
  }
})
