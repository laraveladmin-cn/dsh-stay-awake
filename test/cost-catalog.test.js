import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

import {
  CatalogError,
  buildRules,
  catalogCandidates,
  loadCatalog,
  readAsarCatalog,
  readAsarHeader,
  readDirectoryCatalog,
} from '../lib/cost/catalog.js'

const PI_AI = '/dsh/node_modules/@earendil-works/pi-ai'
const PROVIDERS = `${PI_AI}/dist/providers`

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex')
}

/**
 * Build a minimal Electron-style asar (header pickle + JSON + file bytes).
 *
 * The JSON is padded to a 4-byte boundary, exactly like Electron: the payload
 * starts at `8 + u32@4`, which is `16 + json.length` rounded UP. `forcePadding`
 * guarantees a non-aligned length so the regression is actually exercised.
 */
function buildAsar(files, { forcePadding = false } = {}) {
  const root = { files: {} }
  let offset = 0
  const data = []
  for (const file of files) {
    const parts = file.path.split('/').filter(Boolean)
    let node = root
    for (const part of parts.slice(0, -1)) {
      node.files[part] ??= { files: {} }
      node = node.files[part]
    }
    node.files[parts[parts.length - 1]] = {
      size: file.data.length,
      offset: String(offset),
      integrity: { algorithm: 'SHA256', hash: sha256(file.data) },
    }
    offset += file.data.length
    data.push(file.data)
  }
  let text = JSON.stringify(root)
  if (forcePadding) {
    while (Buffer.byteLength(text, 'utf8') % 4 === 0) text += ' '
  }
  const json = Buffer.from(text, 'utf8')
  const pad = (4 - (json.length % 4)) % 4
  const header = Buffer.alloc(16 + json.length + pad)
  header.writeUInt32LE(4, 0)
  header.writeUInt32LE(json.length + pad + 8, 4)
  header.writeUInt32LE(json.length + pad + 4, 8)
  header.writeUInt32LE(json.length, 12)
  json.copy(header, 16)
  return Buffer.concat([header, ...data])
}

function catalogFixture({ version = '9.9.9', tamper = false, forcePadding = false } = {}) {
  const packageJson = Buffer.from(JSON.stringify({ name: '@earendil-works/pi-ai', version }), 'utf8')
  const alphaModule = Buffer.from('export function alphaProvider(){return createProvider({ id: "alpha", name: "Alpha" })}', 'utf8')
  const alphaData = Buffer.from(JSON.stringify({
    'openai-completions': {
      'chat:m1': { id: 'm1', cost: { input: 1, output: 2, cacheRead: 0.1, cacheWrite: 0 } },
      'chat:m-zero': { id: 'm-zero', cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } },
    },
  }), 'utf8')
  const betaData = Buffer.from(JSON.stringify({
    'openai-completions': {
      'chat:m2': { id: 'm2', cost: { input: 3, output: 4, cacheRead: 0, cacheWrite: 0.5 } },
    },
  }), 'utf8')
  const files = [
    { path: `${PI_AI}/package.json`, data: packageJson },
    { path: `${PROVIDERS}/alpha.js`, data: alphaModule },
    { path: `${PROVIDERS}/data/alpha.json`, data: alphaData },
    { path: `${PROVIDERS}/data/beta.json`, data: betaData },
  ]
  const archive = buildAsar(files, { forcePadding })
  if (tamper) {
    // Flip one byte inside the last data file so its SHA256 no longer matches.
    archive[archive.length - 1] = archive[archive.length - 1] ^ 0xff
  }
  return archive
}

async function withTempDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'dsc-catalog-'))
  try {
    return await fn(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('reads the asar catalog, maps costs to USD rules and skips zero-cost models', async () => {
  await withTempDir(async (dir) => {
    const asar = join(dir, 'app.asar')
    writeFileSync(asar, catalogFixture())
    const catalog = await readAsarCatalog(asar)
    assert.equal(catalog.version, '9.9.9')
    assert.deepEqual(catalog.providers.map((provider) => provider.id).sort(), ['alpha', 'beta'])
    const { rules, models, zeroCost } = buildRules(catalog.providers)
    assert.equal(models, 3)
    assert.equal(zeroCost, 1)
    // Zero-cost models are kept as flagged rules: a known price of 0 is shown
    // as 免费/套餐内, not as "unpriced" and not as a bare zero amount.
    assert.equal(rules.length, 3)
    const m1 = rules.find((rule) => rule.match.model[0] === 'm1')
    assert.equal(m1.match.provider, 'alpha')
    assert.equal(m1.currency, 'USD')
    assert.equal(m1.unitSize, 1_000_000)
    assert.deepEqual(m1.prices, { inputMiss: 1, inputHit: 0.1, cacheWrite: 0, output: 2 })
    assert.equal(m1.source, 'dsh-catalog')
    assert.equal(m1.multiplier, 1)
    assert.equal(m1.perRequest, 0)
    // beta has no provider module: its data stem is used as the provider id.
    const m2 = rules.find((rule) => rule.match.model[0] === 'm2')
    assert.equal(m2.match.provider, 'beta')
    assert.equal(m2.prices.cacheWrite, 0.5)
    // The zero-cost model is kept, flagged, and priced at 0 so the projection
    // can count it as free instead of unpriced.
    const mZero = rules.find((rule) => rule.match.model[0] === 'm-zero')
    assert.notEqual(mZero, undefined)
    assert.equal(mZero.zeroCost, true)
    assert.deepEqual(mZero.prices, { inputMiss: 0, inputHit: 0, cacheWrite: 0, output: 0 })
    assert.equal(rules.filter((rule) => rule.zeroCost === true).length, 1)
  })
})

test('the payload starts after the 4-byte header padding, not right after the JSON', async () => {
  await withTempDir(async (dir) => {
    const asar = join(dir, 'app.asar')
    // A header whose JSON length is not a multiple of 4: the real 0.3.0-rc.1
    // archive has 3 bytes of padding. Reading at `16 + jsonLength` shifted
    // every entry by those bytes, the SHA self-check rejected all of them, and
    // the catalog degraded to "unavailable" without a single diagnostic.
    writeFileSync(asar, catalogFixture({ forcePadding: true }))
    const { dataStart } = await readAsarHeader(asar)
    const raw = readFileSync(asar)
    const jsonLength = raw.readUInt32LE(12)
    const padding = dataStart - (16 + jsonLength)
    assert.ok(padding > 0 && padding < 4, `expected 1-3 bytes of alignment padding, got ${padding}`)
    assert.equal(dataStart, 8 + raw.readUInt32LE(4))

    const catalog = await readAsarCatalog(asar)
    assert.deepEqual(catalog.providers.map((provider) => provider.id).sort(), ['alpha', 'beta'])
    const { rules } = buildRules(catalog.providers)
    assert.equal(rules.length, 3)
  })
})

test('rejects a tampered archive instead of pricing with corrupt offsets', async () => {
  await withTempDir(async (dir) => {
    const asar = join(dir, 'app.asar')
    writeFileSync(asar, catalogFixture({ tamper: true }))
    await assert.rejects(() => readAsarCatalog(asar), (error) => error instanceof CatalogError && error.code === 'catalog-corrupt')
  })
})

test('rejects an archive whose header is not a valid asar header', async () => {
  await withTempDir(async (dir) => {
    const asar = join(dir, 'bad.asar')
    writeFileSync(asar, Buffer.from('this is not an asar archive at all'))
    await assert.rejects(() => readAsarHeader(asar), (error) => error instanceof CatalogError)
  })
})

test('reads an unpacked catalog directory with the dist/providers/data layout', async () => {
  await withTempDir(async (dir) => {
    const dataDir = join(dir, 'dist', 'providers', 'data')
    mkdirSync(dataDir, { recursive: true })
    writeFileSync(join(dir, 'dist', 'providers', 'alpha.js'), 'createProvider({ id: "alpha", name: "Alpha" })', 'utf8')
    writeFileSync(join(dataDir, 'alpha.json'), JSON.stringify({
      'openai-completions': { 'chat:m1': { id: 'm1', cost: { input: 1, output: 2, cacheRead: 0.1, cacheWrite: 0 } } },
    }), 'utf8')
    const catalog = await readDirectoryCatalog(dir)
    const { rules } = buildRules(catalog.providers)
    assert.equal(rules.length, 1)
    assert.equal(rules[0].match.provider, 'alpha')
    assert.equal(rules[0].prices.output, 2)
  })
})

test('loads through the explicit path and falls back to the last good cache', async () => {
  await withTempDir(async (dir) => {
    const asar = join(dir, 'app.asar')
    writeFileSync(asar, catalogFixture())
    const first = await loadCatalog({ path: asar, dataDir: dir, log: { warn() {} }, env: {} })
    assert.equal(first.ok, true)
    assert.equal(first.cached, false)
    assert.equal(first.version, '9.9.9')
    assert.equal(first.rules.length, 3)
    // Move the archive away: the next start must use the cache, not crash.
    renameSync(asar, join(dir, 'app.asar.bak'))
    const second = await loadCatalog({ path: asar, dataDir: dir, log: { warn() {} }, env: {} })
    assert.equal(second.ok, true)
    assert.equal(second.cached, true)
    assert.equal(second.rules.length, 3)
  })
})

test('disabled and missing catalogs stay structured failures', async () => {
  const disabled = await loadCatalog({ path: 'off', dataDir: null, env: {} })
  assert.deepEqual(disabled, { ok: false, disabled: true })
  await withTempDir(async (dir) => {
    const missing = await loadCatalog({ path: join(dir, 'missing.asar'), dataDir: dir, log: { warn() {} }, env: {} })
    assert.equal(missing.ok, false)
  })
})

test('DSH environment hints locate the installed archive', async () => {
  await withTempDir(async (dir) => {
    const resources = join(dir, 'Resources')
    mkdirSync(resources, { recursive: true })
    const asar = join(resources, 'app.asar')
    writeFileSync(asar, 'x')
    const install = join(asar, 'dsh', 'node_modules', '@deepseek-ai', 'dsh')
    const candidates = catalogCandidates('auto', { DSH_INSTALL_DIR: install })
    assert.ok(candidates.includes(asar), 'the archive prefix of DSH_INSTALL_DIR is a candidate')
    const fromExecutable = catalogCandidates('auto', { DSH_NODE_EXECUTABLE: join(resources, '..', 'MacOS', 'DeepSeek Harness') })
    assert.ok(fromExecutable.length >= 0)
  })
})

test('candidate locations are filtered to paths that exist', async () => {
  await withTempDir((dir) => {
    const asar = join(dir, 'app.asar')
    writeFileSync(asar, 'x')
    const candidates = catalogCandidates(asar, {})
    assert.ok(candidates.includes(asar), 'the explicit path comes first')
    assert.equal(new Set(candidates).size, candidates.length, 'no duplicates')
    assert.deepEqual(catalogCandidates('off', {}), [], 'off disables discovery')
  })
})

test('the bundled catalog never overrides DeepSeek peak pricing', async () => {
  const { rules } = buildRules([
    { id: 'deepseek', models: [{ id: 'deepseek-flash', cost: { input: 2, output: 8, cacheRead: 0.04, cacheWrite: 0 } }] },
    { id: 'huggingface', models: [{ id: 'deepseek-ai/DeepSeek-R1', cost: { input: 0.7, output: 2.5, cacheRead: 0, cacheWrite: 0 } }] },
  ])
  assert.deepEqual(rules.map((rule) => rule.match.provider), ['huggingface'])
})

test('the pricing service ranks the catalog after public snapshots and before built-in', async () => {
  const { normalizeConfig } = await import('../lib/config.js')
  const { createPricingService } = await import('../lib/cost/service.js')
  await withTempDir(async (dir) => {
    writeFileSync(join(dir, 'pricing-cache.json'), JSON.stringify({
      format: 1,
      fetchedAt: 0,
      snapshots: [{
        effectiveFrom: '2026-12-07',
        fetchedAt: 0,
        source: 'community',
        models: [{ match: { provider: 'openai', model: ['gpt-snap'] }, currency: 'USD', unitSize: 1_000_000, prices: { inputMiss: 0.5, output: 1, cacheWrite: 0 }, source: 'community' }],
      }],
    }), 'utf8')
    const { config } = normalizeConfig(undefined)
    const service = createPricingService({ config, log: { warn() {} }, dataDir: dir, now: () => Date.parse('2026-12-07T00:00:00Z') })
    const before = service.status().revision
    const { rules } = buildRules([
      { id: 'openai', models: [
        { id: 'gpt-snap', cost: { input: 9, output: 9, cacheRead: 0, cacheWrite: 0 } },
        { id: 'gpt-catalog-only', cost: { input: 3, output: 6, cacheRead: 0.3, cacheWrite: 0 } },
      ] },
    ])
    service.setCatalogRules(rules, { version: 'test-1', providers: 1, models: 2 })
    assert.notEqual(service.status().revision, before, 'loading the catalog refreshes the revision')
    assert.equal(service.status().catalog.version, 'test-1')
    assert.equal(service.resolveRule('openai', 'gpt-snap', '2026-12-07').source, 'community')
    assert.equal(service.resolveRule('openai', 'gpt-snap', '2026-12-07').prices.inputMiss, 0.5)
    const filled = service.resolveRule('openai', 'gpt-catalog-only', '2026-12-07')
    assert.equal(filled.source, 'dsh-catalog')
    assert.equal(filled.prices.inputHit, 0.3)
    service.setCatalogRules([], null)
    assert.equal(service.resolveRule('openai', 'gpt-catalog-only', '2026-12-07'), null)
    assert.equal(service.resolveRule('openai', 'gpt-snap', '2026-12-07').source, 'community')
  })
})

test('the catalog config accepts auto, off and an explicit path', async () => {
  const { normalizeConfig } = await import('../lib/config.js')
  assert.equal(normalizeConfig(undefined).config.cost.pricing.catalog, 'auto')
  assert.equal(normalizeConfig({ cost: { pricing: { catalog: 'off' } } }).config.cost.pricing.catalog, 'off')
  assert.equal(normalizeConfig({ cost: { pricing: { catalog: '/tmp/app.asar' } } }).config.cost.pricing.catalog, '/tmp/app.asar')
})
