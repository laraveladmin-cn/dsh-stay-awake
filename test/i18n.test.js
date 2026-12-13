import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { readClientSource } from './helpers/client-source.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const I18N_DIR = join(ROOT, 'i18n')

/** The shipped catalog: baselines first, then alphabetical. */
const EXPECTED = [
  'ar', 'de', 'en', 'es', 'fr', 'hi', 'id', 'it', 'ja', 'ko',
  'nl', 'pl', 'pt', 'ru', 'th', 'tr', 'vi', 'zh', 'zh-Hant',
]
/** Menu order: the two Chinese baselines first, then English, then alphabetical. */
const DISPLAY_ORDER = [
  'zh', 'zh-Hant', 'en', 'ar', 'de', 'es', 'fr', 'hi', 'id', 'it', 'ja', 'ko',
  'nl', 'pl', 'pt', 'ru', 'th', 'tr', 'vi',
]
const DSH_NATIVE = ['zh', 'en', 'ja', 'es', 'fr', 'de', 'ru', 'pt']
const LATIN = ['en', 'de', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'tr', 'id', 'vi']

function load(code) {
  return JSON.parse(readFileSync(join(I18N_DIR, `${code}.json`), 'utf8'))
}

test('every shipped locale has the identical key set and no empty value', () => {
  const files = readdirSync(I18N_DIR)
    .filter((name) => name.endsWith('.json'))
    .map((name) => name.slice(0, -5)).sort()
  assert.deepEqual(files, EXPECTED)

  const keys = Object.keys(load('zh').strings).sort()
  assert.ok(keys.length >= 56, `expected at least 56 keys, got ${keys.length}`)
  for (const required of ['panel.language', 'panel.languageFollow', 'support.open', 'support.title', 'support.hint', 'support.back', 'support.imageFailed', 'support.channel.alipay', 'support.channel.wechat', 'support.enlarge', 'support.close', 'support.openOriginal', 'sounds.title', 'sounds.manage', 'sounds.choose', 'sounds.reset', 'sounds.stop', 'sounds.playing', 'sounds.builtin', 'sounds.tooLarge', 'sounds.badFormat', 'sounds.uploadFailed', 'sounds.restorePrevious']) {
    assert.ok(keys.includes(required), `missing key ${required}`)
  }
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

test('locale aliases collapse every spelling onto one dictionary', () => {
  const owner = new Map()
  for (const code of EXPECTED) {
    const aliases = load(code).aliases
    assert.ok(Array.isArray(aliases) && aliases.length > 0, `${code}.aliases`)
    for (const alias of aliases) {
      assert.match(alias, /^[a-z]{2,8}(?:-[a-z0-9]{1,8})*$/u, `${code} alias ${alias}`)
      assert.ok(!owner.has(alias), `alias ${alias} claimed twice: ${owner.get(alias)} and ${code}`)
      owner.set(alias, code)
    }
    assert.equal(owner.get(code.toLowerCase()), code, `${code} must claim its own id`)
  }
  assert.equal(owner.get('zh-cn'), 'zh')
  assert.equal(owner.get('zh-tw'), 'zh-Hant')
  const client = readClientSource()
  assert.ok(client.includes('const LOCALE_ALIASES ='), 'client.js must embed the alias table')
  assert.ok(client.includes('"zh-cn":"zh"'), 'zh-CN must resolve to the Simplified dictionary')
  assert.ok(client.includes('"zh-tw":"zh-Hant"'), 'zh-TW must resolve to the Traditional dictionary')
})

test('every language name is translated into every interface language', () => {
  // One file per INTERFACE language under i18n/names/: a single 19x19 matrix
  // file made every translator edit touch the same 400-line blob.
  const names = Object.fromEntries(DISPLAY_ORDER.map((ui) => [
    ui,
    JSON.parse(readFileSync(join(I18N_DIR, 'names', `${ui}.json`), 'utf8')),
  ]))
  assert.deepEqual(Object.keys(names).sort(), [...DISPLAY_ORDER].sort())
  for (const ui of DISPLAY_ORDER) {
    const table = names[ui]
    assert.deepEqual(Object.keys(table).sort(), [...DISPLAY_ORDER].sort(), `${ui} table`)
    for (const target of DISPLAY_ORDER) {
      const value = table[target]
      assert.equal(typeof value, 'string', `${ui} -> ${target}`)
      assert.ok(value.trim() !== '', `${ui} -> ${target} is empty`)
    }
  }
  assert.equal(names.zh.en, '英语')
  assert.equal(names.en.zh, 'Simplified Chinese')
  assert.equal(names.en.en, 'English')

  const client = readClientSource()
  assert.ok(client.includes('const LANGUAGE_NAMES ='), 'the name table must be embedded')
  assert.ok(client.includes('languageOptionLabel'), 'options must render native（translated）')
})

test('language names are one file per interface language', () => {
  const files = readdirSync(join(I18N_DIR, 'names'))
    .filter((name) => name.endsWith('.json'))
    .map((name) => name.slice(0, -5))
    .sort()
  assert.deepEqual(files, [...DISPLAY_ORDER].sort(), 'i18n/names/ must match the shipped locales')
  // The old single matrix file must not come back: two sources of truth drift.
  assert.ok(!existsSync(join(I18N_DIR, 'language-names.json')), 'i18n/language-names.json is superseded by i18n/names/')
})

test('every locale declares a detail document with previews and a QQ community card', () => {
  const repo = 'https://github.com/laraveladmin-cn/dsh-stay-awake/blob/main'
  const readmeUrl = (code) => code === 'zh' ? `${repo}/README.md` : `${repo}/docs/readme/${code}.md`
  const labels = new Map(EXPECTED.map((code) => [code, load(code).label]))
  const qqImage = 'https://cdn.jsdelivr.net/gh/laraveladmin-cn/dsh-stay-awake@main/docs/images/qq-group.png'

  for (const code of EXPECTED) {
    const detail = load(code).meta.detail
    assert.equal(detail, `docs/DETAIL.${code}.md`, `${code} meta.detail`)
    const doc = readFileSync(join(ROOT, detail), 'utf8').trim()
    const lines = doc.split('\n').filter(Boolean)
    assert.equal(lines.length, 7, `${detail} must be a language line, three previews and a QQ card`)

    const nav = lines[0]
    for (const target of DISPLAY_ORDER) {
      const name = labels.get(target)
      if (target === code) {
        assert.ok(nav.includes(`**${name}**`), `${detail} must bold the current language ${name}`)
      } else {
        assert.ok(
          nav.includes(`[${name}](${readmeUrl(target)})`),
          `${detail} must link ${name} to ${readmeUrl(target)}`,
        )
      }
    }

    const expectedImages = [
      `images/indicator.${code}.svg`,
      `images/panel.${code}.svg`,
      ['zh', 'zh-Hant', 'en'].includes(code) ? `images/detail.${code}.svg` : 'images/detail.en.svg',
      qqImage,
    ]
    const imageLines = lines.map((line) => /^!\[[^\]]+\]\(([^)]+)\)$/u.exec(line)).filter(Boolean)
    assert.deepEqual(imageLines.map((match) => match[1]), expectedImages, `${detail} preview order`)
    assert.ok(doc.includes('391528810'), `${detail} must include the QQ group number`)
    for (const image of expectedImages.slice(0, 3)) {
      const svg = readFileSync(join(ROOT, 'docs', image), 'utf8')
      assert.ok(svg.includes('<svg'), `${image} must exist and be an SVG`)
    }
    assert.ok(!doc.includes('](images/qq-group.png)'), `${detail} must use the external QQ image URL`)
  }

  // The Chinese README keeps the real capture; it must stay a real WebP. WebP keeps the
  // same 1600px capture at ~1/14 the bytes, which is what makes the market card and the
  // lightbox finish loading on a mainland connection instead of timing out.
  const webp = readFileSync(join(ROOT, 'docs', 'preview.webp'))
  assert.equal(webp.subarray(0, 4).toString('latin1'), 'RIFF', 'preview.webp must be a RIFF container')
  assert.equal(webp.subarray(8, 12).toString('latin1'), 'WEBP', 'preview.webp must be a WebP image')
  assert.ok(webp.length > 20_000, 'preview.webp should be the real screenshot')
})

test('the generated detail documents are up to date', () => {
  execFileSync(process.execPath, [join(ROOT, 'scripts', 'build-details.mjs'), '--check'], { stdio: 'pipe' })
})

test('right-to-left locales are declared in the data and generated', () => {
  const rtl = EXPECTED.filter((code) => load(code).rtl === true)
  assert.deepEqual(rtl, ['ar'], 'Arabic is the only RTL locale shipped today')
  for (const code of EXPECTED) {
    const flag = load(code).rtl
    assert.ok(flag === undefined || typeof flag === 'boolean', `${code}.rtl`)
  }
  const client = readClientSource()
  assert.ok(client.includes('const RTL_LOCALES = ["ar"]'), 'client.js must embed the RTL list')
  assert.ok(client.includes("dir: rtl ? 'rtl' : 'ltr'"), 'the panel and pill must switch dir')
  assert.ok(client.includes('text-align:start'), 'panel copy aligns with the reading direction')
})

test('client.js embeds every locale and owns its language choice', () => {
  const client = readClientSource()
  for (const code of EXPECTED) {
    assert.ok(client.includes(`"${code}":`), `client.js is missing embedded ${code}`)
  }
  const idsMatch = client.match(/const LANGUAGE_IDS = (\[[^\]]*\])/)
  assert.ok(idsMatch !== null, 'client.js must embed LANGUAGE_IDS')
  assert.deepEqual(JSON.parse(idsMatch[1]), DISPLAY_ORDER, 'LANGUAGE_IDS must list every locale in menu order')
  assert.ok(client.includes('const LANGUAGE_LABELS ='), 'native labels must be embedded')
  // The popover picks its own language, so it must not add languages to the
  // shared DSH catalog or register dictionaries under DSH's locale.
  assert.ok(!client.includes('addLanguage'), 'the popover must not mutate the DSH language menu')
  assert.ok(!client.includes('locale.register'), 'dictionary registration is superseded by LANGAUGE resolution')
})

test('the 免 badge label stays short enough for the inline row (A30)', () => {
  // A30: the badge sits in front of the currency symbol on a single line, so it
  // must stay ≤6 characters and be a plain word (no emoji). `tr` shipped
  // "Ücretsiz" (8) and `vi` "Miễn phí" (8) before this guard existed.
  const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u
  for (const code of EXPECTED) {
    const value = load(code).strings['cost.gift']
    assert.equal(typeof value, 'string', `${code}.cost.gift`)
    const length = [...value].length
    assert.ok(length <= 6, `${code}.cost.gift ${JSON.stringify(value)} is ${length} chars (max 6)`)
    assert.ok(length > 0, `${code}.cost.gift is empty`)
    assert.ok(!EMOJI.test(value), `${code}.cost.gift must not use emoji: ${JSON.stringify(value)}`)
  }
  // The two baselines are named explicitly so a careless translate cannot pass.
  assert.equal(load('zh').strings['cost.gift'], '免')
  assert.equal(load('en').strings['cost.gift'], 'Free')
  // A Latin locale must never carry Chinese text for this key.
  for (const code of LATIN) {
    assert.ok(!/[\u4e00-\u9fff]/u.test(load(code).strings['cost.gift']), `${code}.cost.gift contains Chinese`)
  }
})
