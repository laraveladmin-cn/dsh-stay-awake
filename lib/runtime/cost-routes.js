/**
 * Learn each provider route's API gateway URL and hand it to the pricing
 * service, so billing follows the request endpoint instead of a hard-coded
 * list of wrapper provider ids.
 *
 * Two host-owned sources are read, both best-effort and without credentials:
 *
 *   1. `ctx.settings.describe({ redactSecrets: true })` — every profile entry's
 *      live, redacted config. Any `providers` dict (llm-pi-ai, custom gateways)
 *      contributes `route → baseURL`.
 *   2. `ctx.credentials.readRecord('dsh-customizer/model')` — dsh-customizer's
 *      active model grant. Its public metadata names the upstream provider and
 *      the OpenAI-compatible `baseUrl` it actually calls; the token in the same
 *      record is deliberately never copied, logged or persisted here.
 *
 * Hints are refreshed when provider adapters change and when a request header
 * arrives (the same-route adapter swap does not emit a topology event). The
 * pricing read side stays synchronous: it only reads the cached hints.
 */

export const CUSTOMIZER_MODEL_RECORD = 'dsh-customizer/model'

function plainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function baseUrlOf(profile) {
  if (!plainObject(profile)) return ''
  for (const key of ['baseURL', 'baseUrl', 'base_url']) {
    const value = profile[key]
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
  }
  return ''
}

/**
 * Extract `route → { baseUrl }` hints from DSH settings descriptors.
 * @param {unknown} descriptors result of `ctx.settings.describe(...)`
 * @returns {Record<string, {baseUrl: string}>}
 */
export function hintsFromSettings(descriptors) {
  const hints = {}
  for (const descriptor of Array.isArray(descriptors) ? descriptors : []) {
    if (!plainObject(descriptor) || !plainObject(descriptor.value)) continue
    const providers = descriptor.value.providers
    if (!plainObject(providers)) continue
    for (const [route, profile] of Object.entries(providers)) {
      const baseUrl = baseUrlOf(profile)
      if (route === '' || baseUrl === '') continue
      hints[route] = { baseUrl }
    }
  }
  return hints
}

/**
 * Extract the dsh-customizer route hint from its model grant record.
 * Returns `{}` for an absent/foreign record.
 * @param {unknown} record credential record `{ kind, payload }`
 * @returns {Record<string, {baseUrl: string}>}
 */
export function hintsFromModelRecord(record) {
  if (!plainObject(record) || record.kind !== 'grant' || !plainObject(record.payload)) return {}
  const payload = record.payload
  if (typeof payload.provider !== 'string' || payload.provider === '') return {}
  const baseUrl = typeof payload.baseUrl === 'string' && payload.baseUrl.trim() !== ''
    ? payload.baseUrl.trim()
    : typeof payload.base_url === 'string' ? payload.base_url.trim() : ''
  if (baseUrl === '') return {}
  return { [`dsh-customizer-${payload.provider}`]: { baseUrl } }
}

/**
 * Start the live route resolver.
 *
 * @param {object} options
 * @param {object} options.ctx cordis context
 * @param {ReturnType<import('../cost/service.js').createPricingService>} options.cost
 * @param {{info?: Function, warn?: Function}} [options.log]
 * @param {object} [options.deps] test seams
 * @param {() => unknown} [options.deps.readSettings]
 * @param {() => Promise<unknown>} [options.deps.readRecord]
 * @returns {() => void} disposer
 */
export function startRouteResolver({ ctx, cost, log = {}, deps = {} }) {
  let disposed = false
  let running = null
  let again = false
  let lastSignature = ''

  const readSettings = typeof deps.readSettings === 'function'
    ? deps.readSettings
    : () => {
        try {
          const settings = typeof ctx?.get === 'function' ? ctx.get('settings') : undefined
          return typeof settings?.describe === 'function' ? settings.describe({ redactSecrets: true }) : []
        } catch {
          return []
        }
      }
  const readRecord = typeof deps.readRecord === 'function'
    ? deps.readRecord
    : async () => {
        try {
          const credentials = typeof ctx?.get === 'function' ? ctx.get('credentials') : undefined
          return typeof credentials?.readRecord === 'function'
            ? await credentials.readRecord(CUSTOMIZER_MODEL_RECORD)
            : null
        } catch {
          return null
        }
      }

  function apply(hints) {
    const signature = JSON.stringify(hints)
    if (signature === lastSignature) return
    lastSignature = signature
    try {
      cost.setRouteHints(hints)
    } catch (error) {
      log.warn?.(`stay-awake: route hint update failed: ${error?.message ?? error}`)
    }
  }

  async function refresh() {
    if (disposed) return
    if (running !== null) {
      again = true
      return running
    }
    running = (async () => {
      do {
        again = false
        let descriptors = []
        try {
          descriptors = readSettings()
        } catch {
          descriptors = []
        }
        const hints = { ...hintsFromSettings(descriptors) }
        let record = null
        try {
          record = await readRecord()
        } catch {
          record = null
        }
        if (disposed) return
        Object.assign(hints, hintsFromModelRecord(record))
        apply(hints)
      } while (again && !disposed)
    })()
    try {
      await running
    } finally {
      running = null
    }
  }

  // First read is async only because the credential record is; it settles
  // before the first turn's usage event in practice, and the wrapper-route
  // suffix fallback prices that turn even if it has not.
  void refresh()

  const disposers = []
  if (typeof ctx?.on === 'function') {
    try {
      disposers.push(ctx.on('llm/adapters-updated', () => { void refresh() }))
      disposers.push(ctx.on('session/event', (_session, event) => {
        if (event?.type === 'request/header') void refresh()
      }))
      disposers.push(ctx.on('settings/document-updated', () => { void refresh() }))
    } catch {
      // A host without these events still resolves once at startup.
    }
  }

  return () => {
    disposed = true
    for (const dispose of disposers) {
      try {
        dispose?.()
      } catch {
        // Unloading is best effort.
      }
    }
  }
}
