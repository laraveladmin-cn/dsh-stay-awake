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

const community = {
  zh: { heading: '加入讨论', body: 'QQ 群：**391528810**，扫码加入讨论。', alt: 'LaravelAdmin QQ 群二维码' },
  'zh-Hant': { heading: '加入討論', body: 'QQ 群：**391528810**，掃碼加入討論。', alt: 'LaravelAdmin QQ 群 QR 碼' },
  en: { heading: 'Join the discussion', body: 'QQ group: **391528810** — scan to join.', alt: 'LaravelAdmin QQ group QR code' },
  ar: { heading: 'انضم إلى النقاش', body: 'مجموعة QQ: **391528810** — امسح الرمز للانضمام.', alt: 'رمز QR لمجموعة QQ الخاصة بـ LaravelAdmin' },
  de: { heading: 'Mitdiskutieren', body: 'QQ-Gruppe: **391528810** – zum Beitreten scannen.', alt: 'QR-Code der LaravelAdmin-QQ-Gruppe' },
  es: { heading: 'Únete a la conversación', body: 'Grupo QQ: **391528810** — escanea para unirte.', alt: 'Código QR del grupo QQ de LaravelAdmin' },
  fr: { heading: 'Rejoindre la discussion', body: 'Groupe QQ : **391528810** — scannez pour rejoindre.', alt: 'QR code du groupe QQ LaravelAdmin' },
  hi: { heading: 'चर्चा में शामिल हों', body: 'QQ समूह: **391528810** — जुड़ने के लिए स्कैन करें।', alt: 'LaravelAdmin QQ समूह का QR कोड' },
  id: { heading: 'Bergabung dalam diskusi', body: 'Grup QQ: **391528810** — pindai untuk bergabung.', alt: 'Kode QR grup QQ LaravelAdmin' },
  it: { heading: 'Unisciti alla discussione', body: 'Gruppo QQ: **391528810** — scansiona per unirti.', alt: 'Codice QR del gruppo QQ LaravelAdmin' },
  ja: { heading: 'ディスカッションに参加', body: 'QQ グループ：**391528810** — スキャンして参加。', alt: 'LaravelAdmin QQ グループの QR コード' },
  ko: { heading: '토론에 참여하기', body: 'QQ 그룹: **391528810** — 스캔하여 참여하세요.', alt: 'LaravelAdmin QQ 그룹 QR 코드' },
  nl: { heading: 'Doe mee aan de discussie', body: 'QQ-groep: **391528810** — scan om deel te nemen.', alt: 'QR-code van de LaravelAdmin QQ-groep' },
  pl: { heading: 'Dołącz do dyskusji', body: 'Grupa QQ: **391528810** — zeskanuj, aby dołączyć.', alt: 'Kod QR grupy QQ LaravelAdmin' },
  pt: { heading: 'Participe da discussão', body: 'Grupo QQ: **391528810** — escaneie para entrar.', alt: 'QR code do grupo QQ LaravelAdmin' },
  ru: { heading: 'Присоединяйтесь к обсуждению', body: 'QQ-группа: **391528810** — отсканируйте, чтобы присоединиться.', alt: 'QR-код группы QQ LaravelAdmin' },
  th: { heading: 'ร่วมพูดคุย', body: 'กลุ่ม QQ: **391528810** — สแกนเพื่อเข้าร่วม', alt: 'คิวอาร์โค้ดกลุ่ม QQ LaravelAdmin' },
  tr: { heading: 'Tartışmaya katılın', body: 'QQ grubu: **391528810** — katılmak için tarayın.', alt: 'LaravelAdmin QQ grup QR kodu' },
  vi: { heading: 'Tham gia thảo luận', body: 'Nhóm QQ: **391528810** — quét để tham gia.', alt: 'Mã QR nhóm QQ LaravelAdmin' },
}
const QQ_IMAGE = 'https://cdn.jsdelivr.net/gh/laraveladmin-cn/dsh-stay-awake@main/docs/images/qq-group.png'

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
  const qq = community[code]
  const section = `## ${qq.heading}\n\n${qq.body}\n\n![${qq.alt}](${QQ_IMAGE})`
  const document = `${nav}\n\n${images.join('\n\n')}\n\n${section}\n`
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
