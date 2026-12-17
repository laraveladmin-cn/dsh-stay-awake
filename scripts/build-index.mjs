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
    en: 'Keeps the host awake only while unattended DSH work runs, rings completion/failure/question cues, retries failed turns after the network returns, and itemizes each turn\'s and the session\'s model cost from daily auto-updated public prices in 18 display currencies. 19 UI languages. QQ group: 391528810.',
    zh: '只在无人值守仍有工作在进行时保持系统不休眠，完成/失败/需要回答时给出提示音，断网恢复后自动重试失败轮次；并按每日自动更新的公开价目，把每轮与会话的模型费用分项、以 18 种显示币种显示。19 种界面语言。交流 QQ 群：391528810。',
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
        en: 'Keeps the host awake only while unattended DSH work runs — agent turns, background jobs and manual compaction — with a manual hold timer (30 minutes, 2 hours, 4 hours, 8 hours, or until canceled), then releases automatically. Plays completion/failure/question cues (custom sounds and work-hours schedule), retries failed turns once the network returns, and shows per-turn and session costs from host usage events (input/cache/output, peak/off-peak, subagent scope, free/in-plan labels, 18 display currencies, money/credits/both modes) using daily auto-updated public prices, with the DSH model catalog as fallback. Cost data never reads prompts or replies and is not uploaded. 19 UI languages. QQ group: 391528810.',
        zh: '只在会话执行、后台任务或手动压缩等「无人值守仍在继续」的工作存在时保持系统不休眠，工作结束自动释放；也可手动保持 30 分钟 / 2 小时 / 4 小时 / 8 小时或一直保持（直到取消）；完成/失败/需要回答时有提示音，支持自定义音效与工作时间音效；断网恢复后自动重试失败轮次；按宿主 usage 事件显示每轮/会话费用（输入、缓存写/命中、输出与峰谷分项，子代理可并入或分开，免费/套餐内标注，18 种显示币种，金额/积分/双显）并使用每日自动更新的公开价目，DSH 模型目录兜底；只读用量事件，不读提示词/回复、不上传。19 种界面语言。交流 QQ 群：391528810。',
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
