/**
 * Read-only access to the model catalog DSH ships with.
 *
 * DSH ships a catalog for every provider its settings can configure:
 * `@earendil-works/pi-ai/dist/providers/data/*.json`, with one entry per
 * model and a `cost` table in USD per million tokens. That catalog is the
 * host's own answer to "what does this model cost", so it covers providers the
 * public price tables do not (HuggingFace, Google, Together, gateways, …).
 *
 * The catalog lives inside the Electron `app.asar` on desktop installs and in
 * a normal directory for unpacked installs. This module reads both without
 * any dependency and without Electron APIs: the asar is a plain file whose
 * header (a JSON file tree) is followed by the file data.
 *
 * Everything here is best-effort: any failure returns a structured error and
 * the caller keeps using the public price sources.
 */

import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, open, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises'
import { dirname, join, sep } from 'node:path'

import { gatewaysFromProviders, sanitizeGateways } from './upstream.js'

// 2: zero-cost models are kept as rules flagged `zeroCost` (format 1 dropped
// them), so a 1.x cache must be rebuilt from the installation.
// 3: each provider keeps its models' official `baseUrl`s, which build the
// gateway host → upstream vendor index used to price wrapped provider routes.
const CACHE_FORMAT = 3
const CACHE_FILE = 'dsh-catalog-cache.json'
const MAX_HEADER_BYTES = 64 * 1024 * 1024
const MAX_DATA_FILE_BYTES = 1024 * 1024
const ASAR_JSON_OFFSET = 16

export class CatalogError extends Error {
  constructor(message, code = 'catalog-error') {
    super(message)
    this.name = 'CatalogError'
    this.code = code
  }
}

async function readAt(handle, position, length) {
  const buffer = Buffer.alloc(length)
  let read = 0
  while (read < length) {
    const { bytesRead } = await handle.read(buffer, read, length - read, position + read)
    if (bytesRead === 0) break
    read += bytesRead
  }
  if (read !== length) throw new CatalogError('short-read', 'catalog-truncated')
  return buffer
}

/** Read the asar header and locate the file-data section. */
export async function readAsarHeader(asarPath) {
  const info = await stat(asarPath)
  if (!info.isFile()) throw new CatalogError('not-a-file', 'catalog-not-file')
  const handle = await open(asarPath, 'r')
  try {
    if (info.size < ASAR_JSON_OFFSET) throw new CatalogError('too-small', 'catalog-invalid')
    const head = await readAt(handle, 0, ASAR_JSON_OFFSET)
    // Electron writes a Pickle header: the last of the three size words is the
    // JSON byte length; the JSON itself starts right after the 16-byte prefix.
    const jsonLength = head.readUInt32LE(12)
    if (!Number.isSafeInteger(jsonLength) || jsonLength <= 0 || jsonLength > MAX_HEADER_BYTES) {
      throw new CatalogError(`invalid-header-length:${jsonLength}`, 'catalog-invalid')
    }
    // The file-data section starts at 8 + the second Pickle size word, because
    // Electron pads the JSON to a 4-byte boundary: the payload begins at
    // `16 + jsonLength` rounded UP, never right after the JSON. Getting this
    // wrong is silent — the SHA self-check rejects every entry and the whole
    // catalog degrades to "unavailable". Real 0.3.0-rc.1 archive: jsonLength
    // 6,075,353, data starts at 6,075,372 (3 bytes of padding).
    const headerSize = head.readUInt32LE(4)
    if (!Number.isSafeInteger(headerSize)
      || headerSize < jsonLength + 8
      || headerSize > jsonLength + 8 + 4) {
      throw new CatalogError(`invalid-header-size:${headerSize}`, 'catalog-invalid')
    }
    if (ASAR_JSON_OFFSET + jsonLength > info.size) throw new CatalogError('header-overflow', 'catalog-invalid')
    const headerBuffer = await readAt(handle, ASAR_JSON_OFFSET, jsonLength)
    let header
    try {
      header = JSON.parse(headerBuffer.toString('utf8'))
    } catch {
      throw new CatalogError('header-json', 'catalog-invalid')
    }
    if (header === null || typeof header !== 'object' || header.files === undefined) {
      throw new CatalogError('header-shape', 'catalog-invalid')
    }
    return { header, dataStart: 8 + headerSize, fileSize: info.size, handle }
  } catch (error) {
    await handle.close()
    throw error
  }
}

function walkFiles(node, path, out) {
  if (node === null || typeof node !== 'object') return
  const files = node.files
  if (files !== null && typeof files === 'object') {
    for (const [name, child] of Object.entries(files)) walkFiles(child, `${path}/${name}`, out)
    return
  }
  if (typeof node.size !== 'undefined' && typeof node.offset !== 'undefined') {
    out.push({ path, size: Number(node.size), offset: Number(node.offset), integrity: node.integrity })
  }
}

function readAsarEntry(handle, dataStart, fileSize, entry) {
  if (!Number.isSafeInteger(entry.size) || entry.size < 0 || entry.size > MAX_DATA_FILE_BYTES) {
    throw new CatalogError('wrong-size', 'catalog-invalid')
  }
  if (!Number.isSafeInteger(entry.offset) || entry.offset < 0) {
    throw new CatalogError('wrong-offset', 'catalog-invalid')
  }
  if (dataStart + entry.offset + entry.size > fileSize) throw new CatalogError('entry-overflow', 'catalog-truncated')
  return readAt(handle, dataStart + entry.offset, entry.size)
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex')
}

/** Build pricing rules from the catalog models (excluding zero-cost entries). */
export function buildRules(providers) {
  const rules = []
  let models = 0
  let zeroCost = 0
  for (const provider of Array.isArray(providers) ? providers : []) {
    if (provider === null || typeof provider !== 'object' || typeof provider.id !== 'string') continue
    // DeepSeek keeps the official/bundled peak and off-peak rules: the catalog
    // stores one flat list price, which would overcharge off-peak requests.
    if (provider.id === 'deepseek') continue
    const seen = new Set()
    for (const model of Array.isArray(provider.models) ? provider.models : []) {
      if (model === null || typeof model !== 'object' || typeof model.id !== 'string' || model.id === '') continue
      if (seen.has(model.id)) continue
      seen.add(model.id)
      models += 1
      const cost = model.cost
      if (cost === null || typeof cost !== 'object') continue
      const inputMiss = finite(cost.input)
      const output = finite(cost.output)
      const inputHit = finite(cost.cacheRead)
      const cacheWrite = finite(cost.cacheWrite)
      if (inputMiss === null || output === null) continue
      // A plan/subscription model carries catalog cost 0. Pricing it as an
      // ordinary zero rule would render ¥0.0000 (the bug users report), so the
      // rule is kept but FLAGGED: the projection counts it as priced-and-free
      // and the client draws 免费/套餐内 instead of a number.
      const zero = inputMiss === 0 && output === 0
        && (inputHit === null || inputHit === 0)
        && (cacheWrite === null || cacheWrite === 0)
      if (zero) zeroCost += 1
      rules.push({
        match: { provider: provider.id, model: [model.id] },
        currency: 'USD',
        unitSize: 1_000_000,
        prices: zero
          ? { inputMiss: 0, inputHit: 0, cacheWrite: 0, output: 0 }
          : { inputMiss, inputHit, cacheWrite, output },
        tiers: [],
        multiplier: 1,
        perRequest: 0,
        source: 'dsh-catalog',
        ...(zero ? { zeroCost: true } : {}),
      })
    }
  }
  return { rules, models, zeroCost }
}

function finite(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

function providerIdFromModule(text, fallback) {
  const match = /createProvider\(\{\s*id:\s*"([^"]+)"/u.exec(text)
  return match === null ? fallback : match[1]
}

async function catalogVersionFrom(entries, readEntry) {
  const packageEntry = entries.find((entry) => entry.path.endsWith('/@earendil-works/pi-ai/package.json'))
  if (packageEntry !== undefined) {
    try {
      const parsed = JSON.parse((await readEntry(packageEntry)).toString('utf8'))
      if (parsed !== null && typeof parsed === 'object' && typeof parsed.version === 'string') return parsed.version
    } catch {
      // fall through to the content hash
    }
  }
  return null
}

async function collectFromEntryMap({ entries, readEntry }) {
  const dataPrefix = '/@earendil-works/pi-ai/dist/providers/data/'
  const dataFiles = entries.filter((entry) => {
    const path = entry.path.replaceAll(sep, '/')
    return path.includes(dataPrefix) && path.endsWith('.json') && !path.endsWith('.manifest.json')
  })
  if (dataFiles.length === 0) throw new CatalogError('no-catalog-data', 'catalog-missing')
  const modules = new Map()
  for (const entry of entries) {
    const path = entry.path.replaceAll(sep, '/')
    if (!path.includes('/@earendil-works/pi-ai/dist/providers/') || !path.endsWith('.js')) continue
    const stem = path.slice(path.lastIndexOf('/') + 1, -3)
    modules.set(stem, entry)
  }
  const providers = []
  let verified = 0
  let version = await catalogVersionFrom(entries, readEntry)
  const hash = createHash('sha256')
  for (const entry of dataFiles) {
    const path = entry.path.replaceAll(sep, '/')
    const stem = path.slice(path.lastIndexOf('/') + 1, -5)
    const moduleEntry = modules.get(stem)
    let providerId = stem
    if (moduleEntry !== undefined) {
      providerId = providerIdFromModule((await readEntry(moduleEntry)).toString('utf8'), stem)
    }
    const buffer = await readEntry(entry)
    hash.update(buffer)
    if (entry.integrity !== null && typeof entry.integrity === 'object' && typeof entry.integrity.hash === 'string') {
      if (sha256(buffer) !== entry.integrity.hash) throw new CatalogError(`integrity:${stem}`, 'catalog-corrupt')
      verified += 1
    }
    let catalog
    try {
      catalog = JSON.parse(buffer.toString('utf8'))
    } catch {
      throw new CatalogError(`json:${stem}`, 'catalog-corrupt')
    }
    const models = []
    const baseUrls = new Set()
    for (const group of Object.values(catalog ?? {})) {
      if (group === null || typeof group !== 'object') continue
      for (const model of Object.values(group)) {
        if (model === null || typeof model !== 'object' || typeof model.id !== 'string') continue
        const baseUrl = typeof model.baseUrl === 'string' ? model.baseUrl : undefined
        models.push({ id: model.id, cost: model.cost, ...(baseUrl === undefined ? {} : { baseUrl }) })
        if (baseUrl !== undefined) baseUrls.add(baseUrl)
      }
    }
    providers.push({ id: providerId, models, baseUrls: [...baseUrls] })
  }
  if (version === null) version = hash.digest('hex').slice(0, 12)
  return { version, providers, verified }
}

/** Read the catalog from an asar archive. Closes the archive before returning. */
export async function readAsarCatalog(asarPath) {
  const { header, dataStart, fileSize, handle } = await readAsarHeader(asarPath)
  try {
    const entries = []
    walkFiles(header, '', entries)
    const readEntry = (entry) => {
      const buffer = readAsarEntry(handle, dataStart, fileSize, entry)
      return buffer
    }
    // One integrity-checked entry proves offsets and framing are right.
    return await collectFromEntryMap({ entries, readEntry })
  } finally {
    await handle.close()
  }
}

/** Read the catalog from an unpacked installation (directory). */
export async function readDirectoryCatalog(root) {
  const normalized = root.endsWith(sep) ? root.slice(0, -1) : root
  const candidates = [join(normalized, 'dist', 'providers', 'data'), normalized]
  let dataDir = null
  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue
    try {
      const names = await readdir(candidate)
      if (names.some((name) => name.endsWith('.json') && name !== '.manifest.json')) {
        dataDir = candidate
        break
      }
    } catch {
      // try the next candidate
    }
  }
  if (dataDir === null) throw new CatalogError('no-catalog-data', 'catalog-missing')
  const providersDir = dirname(dataDir)
  const entries = []
  for (const name of await readdir(dataDir)) {
    if (!name.endsWith('.json') || name === '.manifest.json') continue
    const buffer = await readFile(join(dataDir, name))
    entries.push({
      path: `/@earendil-works/pi-ai/dist/providers/data/${name}`,
      size: buffer.length,
      offset: 0,
      integrity: null,
      buffer,
    })
  }
  try {
    for (const name of await readdir(providersDir)) {
      if (!name.endsWith('.js')) continue
      entries.push({
        path: `/@earendil-works/pi-ai/dist/providers/${name}`,
        size: 0,
        offset: 0,
        integrity: null,
        buffer: await readFile(join(providersDir, name)),
      })
    }
  } catch {
    // No provider modules: the data file stems still identify the providers.
  }
  const readEntry = (entry) => entry.buffer ?? Buffer.alloc(0)
  return collectFromEntryMap({ entries, readEntry })
}

/** Candidate locations for the installed catalog, most specific first. */
export function catalogCandidates(explicit = 'auto', env = (typeof process !== 'undefined' && process.env) || {}) {
  const candidates = []
  const push = (value) => {
    if (typeof value !== 'string' || value === '' || value === 'auto' || value === 'off') return
    if (candidates.includes(value)) return
    candidates.push(value)
  }
  if (explicit !== 'auto' && explicit !== 'off') push(explicit)
  const resources = (typeof process !== 'undefined' && typeof process.resourcesPath === 'string') ? process.resourcesPath : ''
  if (resources !== '') {
    push(join(resources, 'app.asar'))
    push(join(resources, 'app'))
  }
  const execPath = (typeof process !== 'undefined' && typeof process.execPath === 'string') ? process.execPath : ''
  if (execPath !== '') {
    const execDir = dirname(execPath)
    push(join(execDir, '..', 'Resources', 'app.asar'))
    push(join(execDir, '..', 'resources', 'app.asar'))
    push(join(execDir, 'resources', 'app.asar'))
    push(join(execDir, '..', 'Resources', 'app'))
    push(join(execDir, 'resources', 'app'))
  }
  // DSH exports its install location to child processes; that is the most
  // reliable hint on desktop (`.../app.asar/dsh/node_modules/@deepseek-ai/dsh`)
  // and for unpacked installs.
  const installDir = typeof env.DSH_INSTALL_DIR === 'string' ? env.DSH_INSTALL_DIR : ''
  if (installDir !== '') {
    const asarMarker = installDir.indexOf('.asar/')
    if (asarMarker >= 0) push(installDir.slice(0, asarMarker + '.asar'.length))
    let directory = installDir
    for (let depth = 0; depth < 8; depth += 1) {
      push(join(directory, 'node_modules', '@earendil-works', 'pi-ai'))
      push(join(directory, '@earendil-works', 'pi-ai'))
      const parent = dirname(directory)
      if (parent === directory) break
      directory = parent
    }
  }
  const nodeExecutable = typeof env.DSH_NODE_EXECUTABLE === 'string' ? env.DSH_NODE_EXECUTABLE : ''
  if (nodeExecutable !== '') {
    const executableDir = dirname(nodeExecutable)
    push(join(executableDir, '..', 'Resources', 'app.asar'))
    push(join(executableDir, '..', 'resources', 'app.asar'))
  }
  const argv1 = Array.isArray(process.argv) ? process.argv[1] : ''
  if (typeof argv1 === 'string' && argv1 !== '') {
    let directory = dirname(argv1)
    for (let depth = 0; depth < 8 && directory !== dirname(directory); depth += 1) {
      const packageDir = join(directory, 'node_modules', '@earendil-works', 'pi-ai')
      push(packageDir)
      push(join(packageDir, 'dist', 'providers', 'data'))
      directory = dirname(directory)
    }
  }
  return candidates.filter((candidate) => existsSync(candidate))
}

async function readCache(cachePath) {
  if (cachePath === null) return null
  try {
    const parsed = JSON.parse(await readFile(cachePath, 'utf8'))
    if (parsed === null || typeof parsed !== 'object' || parsed.format !== CACHE_FORMAT) return null
    if (!Array.isArray(parsed.rules)) return null
    return parsed
  } catch {
    return null
  }
}

async function writeCache(cachePath, payload) {
  if (cachePath === null) return
  try {
    const temporary = `${cachePath}.${process.pid}.tmp`
    await mkdir(dirname(cachePath), { recursive: true })
    await writeFile(temporary, JSON.stringify(payload), 'utf8')
    await rename(temporary, cachePath)
  } catch {
    // A failed cache write must never break pricing.
  }
}

/**
 * Load the catalog: try the archive (or unpacked directory), fall back to the
 * last good cache. Never throws; returns `{ ok, rules, … }` or `{ ok: false }`.
 *
 * @param {object} options
 * @param {string} [options.path] 'auto' | 'off' | explicit path
 * @param {string|null} [options.dataDir] plugin data directory for the cache
 * @param {{warn?: Function}} [options.log]
 * @param {() => number} [options.now]
 */
export async function loadCatalog({ path = 'auto', dataDir = null, log = null, now = Date.now, env = (typeof process !== 'undefined' && process.env) || {} } = {}) {
  if (path === 'off') return { ok: false, disabled: true }
  const cachePath = dataDir === null ? null : join(dataDir, CACHE_FILE)
  const cached = await readCache(cachePath)
  let lastError = null
  for (const candidate of catalogCandidates(path, env)) {
    try {
      const catalog = candidate.endsWith('.asar')
        ? await readAsarCatalog(candidate)
        : await readDirectoryCatalog(candidate)
      const { rules, models, zeroCost } = buildRules(catalog.providers)
      if (rules.length === 0) throw new CatalogError('no-priced-models', 'catalog-empty')
      const gateways = gatewaysFromProviders(catalog.providers)
      const result = {
        ok: true,
        version: catalog.version,
        rules,
        gateways,
        providers: catalog.providers.length,
        models,
        zeroCost,
        source: candidate,
        cached: false,
      }
      await writeCache(cachePath, {
        format: CACHE_FORMAT,
        version: result.version,
        builtAt: now(),
        providers: result.providers,
        models,
        zeroCost,
        rules,
        gateways,
      })
      return result
    } catch (error) {
      lastError = error
    }
  }
  if (cached !== null) {
    if (log !== null && typeof log.warn === 'function') {
      log.warn(`stay-awake: using cached DSH catalog ${cached.version ?? 'unknown'}${lastError === null ? '' : ` (${lastError.code ?? lastError.message})`}`)
    }
    return {
      ok: true,
      version: typeof cached.version === 'string' ? cached.version : 'cached',
      rules: cached.rules,
      gateways: sanitizeGateways(cached.gateways),
      providers: Number.isFinite(cached.providers) ? cached.providers : 0,
      models: Number.isFinite(cached.models) ? cached.models : 0,
      zeroCost: Number.isFinite(cached.zeroCost) ? cached.zeroCost : 0,
      source: 'cache',
      cached: true,
    }
  }
  if (log !== null && typeof log.warn === 'function') {
    log.warn(`stay-awake: DSH model catalog unavailable${lastError === null ? '' : ` (${lastError.code ?? lastError.message})`}`)
  }
  return { ok: false, error: lastError === null ? null : String(lastError.message ?? lastError) }
}
