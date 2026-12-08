/**
 * Generates `market/index.json` — a plugin-market index in format 1 — from this
 * package's own manifest, so the same file can be served to DSH's Discover tab.
 *
 * The index is shipped inside the npm package, which means a stable URL:
 *   https://cdn.jsdelivr.net/npm/@laraveladmin/dsh-stay-awake/market/index.json
 *
 * Usage: node scripts/build-index.mjs [--timestamp <unixSeconds>]
 */

import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

const timestampArg = process.argv.indexOf('--timestamp')
const publishTimestamp = timestampArg >= 0
  ? Number(process.argv[timestampArg + 1])
  : Math.floor(Date.now() / 1000)
if (!Number.isInteger(publishTimestamp) || publishTimestamp <= 0) {
  console.error('build-index: --timestamp must be a positive integer (unix seconds)')
  process.exit(1)
}

const PACKAGE = manifest.name
const UNPINNED = `https://cdn.jsdelivr.net/npm/${PACKAGE}`
const repositoryUrl = (manifest.repository?.url ?? '').replace(/^git\+/, '')

const index = {
  format: 1,
  title: { en: 'Stay Awake', zh: '守夜' },
  description: {
    en: 'Keeps the host awake only while unattended DSH work runs, rings when a task finishes, and itemizes each turn\'s and the session\'s model cost from auto-updated public prices in 18 display currencies. Discussion QQ group: 391528810.',
    zh: '只在无人值守仍有工作在进行时保持系统不休眠，任务结束时给出提示音；并把每轮与会话的模型费用（输入/命中/缓存写/输出与峰谷分项）按 18 种显示币种显示在对话里，价目每日自动更新。交流 QQ 群：391528810。',
  },
  metadata: {
    categories: {
      desktop: { title: { en: 'Desktop', zh: '桌面' } },
    },
    labels: {},
    sortKeys: {},
  },
  plugins: [
    {
      name: PACKAGE,
      title: { en: 'Stay Awake', zh: '守夜' },
      description: {
        en: 'Keeps the host awake only while unattended DSH work is still running — agent turns, background jobs and manual compaction — then releases automatically. Rings once when a task finishes, and prices every turn and session from host usage events, itemized by input/cache/output and peak/off-peak, in 18 display currencies (CNY/USD exact, others converted from the latest public rates and marked ≈), using prices that update daily with no hand-maintained list. Discussion QQ group: 391528810.',
        zh: '只在会话执行、后台任务或手动压缩等「无人值守仍在继续」的工作存在时保持系统不休眠，工作结束自动释放；任务结束时响一声提示音；并按宿主 usage 事件与每日自动更新的公开价目，把每轮与会话费用按输入/命中/缓存写/输出与峰谷分项、以 18 种显示币种显示（CNY/USD 精确，其他按最新公开汇率换算并标 ≈），无需手工维护价目表。交流 QQ 群：391528810。',
      },
      icon: `${UNPINNED}/icon.svg`,
      author: manifest.author ?? 'laraveladmin',
      homepage: repositoryUrl,
      repository: { url: repositoryUrl },
      metadata: {
        category: 'desktop',
        keywords: manifest.keywords ?? [],
        labels: [],
        sortKeys: {},
      },
      versions: [
        {
          version: manifest.version,
          publishTimestamp,
          source: { type: 'npm' },
          engines: { dsh: manifest.engines?.dsh ?? '>=0.2.0' },
        },
      ],
    },
  ],
}

const PACKAGE_URL = `https://cdn.jsdelivr.net/npm/${PACKAGE}/market/index.json`

/** Ask jsDelivr to drop its cached copy of the unpinned index URL. */
async function purgeCdn() {
  try {
    const response = await fetch(`https://purge.jsdelivr.net/npm/${PACKAGE}/market/index.json`)
    console.log(`build-index: purge ${response.status} for ${PACKAGE_URL}`)
  } catch (error) {
    console.warn(`build-index: purge failed: ${error instanceof Error ? error.message : String(error)}`)
  }
}

if (process.argv.includes('--purge-only')) {
  await purgeCdn()
  process.exit(0)
}

mkdirSync(join(root, 'market'), { recursive: true })
writeFileSync(join(root, 'market', 'index.json'), `${JSON.stringify(index, null, 2)}\n`, 'utf8')
console.log(`build-index: wrote market/index.json for ${PACKAGE}@${manifest.version}`)
