/**
 * Resolve a DSH provider route to the upstream vendor that actually bills it.
 *
 * Provider route ids are chosen by whoever registers the adapter: DSH's own
 * channels (`deepseek-account`, `deepseek-official`) and third-party wrappers
 * (`dsh-customizer-deepseek`, a user-named gateway, …) can all serve the same
 * upstream API. Matching on the route id alone therefore breaks every time a
 * new wrapper appears.
 *
 * The stable fact is the request's API base URL (its gateway): a route whose
 * configured `baseURL` is `https://api.deepseek.com/…` is billed against the
 * DeepSeek list no matter what the route is called. The host → vendor index is
 * derived from DSH's own pi-ai catalog (every provider's official `baseUrl`),
 * with the few hosts the plugin can price offline as a built-in baseline.
 *
 * Only direct vendor hosts are mapped. A relay or loopback gateway is NOT
 * guessed to be a vendor: its operator may bill differently, so an unknown
 * gateway stays unpriced rather than borrowing someone else's list.
 */

import { providerCandidates } from './providers.js'

/** Hosts the plugin can map before the DSH catalog finishes loading. */
export const KNOWN_GATEWAYS = Object.freeze({
  'api.deepseek.com': Object.freeze(['deepseek']),
  'api.xiaomimimo.com': Object.freeze(['xiaomi']),
})

/** Prefix used by dsh-customizer for its dynamic provider routes. */
export const CUSTOMIZER_ROUTE_PREFIX = 'dsh-customizer-'

const HOST_PATTERN = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/u
const IPV4_PATTERN = /^\d{1,3}(?:\.\d{1,3}){3}$/u
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

/**
 * Extract the lower-cased hostname from an API base URL. Accepts a bare host
 * (assumed HTTPS) and rejects non-HTTP(S) schemes and unparseable values.
 * @param {unknown} baseUrl
 * @returns {string}
 */
export function gatewayHost(baseUrl) {
  if (typeof baseUrl !== 'string') return ''
  const trimmed = baseUrl.trim()
  if (trimmed === '') return ''
  let url
  try {
    url = new URL(trimmed)
  } catch {
    try {
      url = new URL(`https://${trimmed}`)
    } catch {
      return ''
    }
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return ''
  return url.hostname.toLowerCase().replace(/\.$/u, '')
}

/**
 * Whether a host is a public DNS name that can identify a vendor endpoint.
 * Loopback, private networks, IP literals and catalog placeholders such as
 * `{location}-aiplatform.googleapis.com` are not vendor evidence: the same
 * local/private gateway can front any upstream.
 * @param {string} host
 * @returns {boolean}
 */
export function isPublicGatewayHost(host) {
  if (typeof host !== 'string' || host.length === 0 || host.length > 253) return false
  if (!HOST_PATTERN.test(host)) return false
  if (host.includes('{') || host.includes('}')) return false
  if (IPV4_PATTERN.test(host)) return false
  if (host.includes(':')) return false
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return false
  return true
}

/**
 * Upstream provider ids for one API gateway URL, most direct first.
 *
 * @param {unknown} baseUrl
 * @param {Record<string, string[]>|null} [gateways] catalog-derived index
 * @returns {string[]}
 */
export function providerIdsForGateway(baseUrl, gateways = null) {
  const host = gatewayHost(baseUrl)
  if (!isPublicGatewayHost(host)) return []
  const out = []
  const add = (ids) => {
    if (!Array.isArray(ids)) return
    for (const id of ids) {
      if (typeof id === 'string' && id !== '' && !out.includes(id)) out.push(id)
    }
  }
  if (Object.hasOwn(KNOWN_GATEWAYS, host)) add(KNOWN_GATEWAYS[host])
  if (gateways !== null && typeof gateways === 'object' && Object.hasOwn(gateways, host)) add(gateways[host])
  return out
}

/**
 * Build the host → provider-id index from catalog provider entries.
 *
 * Only public direct-vendor hosts are kept; shared gateway hosts keep every
 * owning provider id so the pricing selector can pick the one whose rule
 * actually lists the model.
 *
 * @param {Array<{id?: unknown, models?: Array<{baseUrl?: unknown}>}>} providers
 * @returns {Record<string, string[]>}
 */
export function gatewaysFromProviders(providers) {
  const out = {}
  for (const provider of Array.isArray(providers) ? providers : []) {
    if (provider === null || typeof provider !== 'object') continue
    if (typeof provider.id !== 'string' || provider.id === '') continue
    for (const model of Array.isArray(provider.models) ? provider.models : []) {
      if (model === null || typeof model !== 'object') continue
      const host = gatewayHost(model.baseUrl)
      if (!isPublicGatewayHost(host)) continue
      const list = Object.hasOwn(out, host) ? out[host] : (out[host] = [])
      if (!list.includes(provider.id)) list.push(provider.id)
    }
  }
  return out
}

/**
 * Validate a persisted/catalog host index at the boundary. Invalid hosts and
 * ids are dropped instead of poisoning pricing.
 * @param {unknown} raw
 * @returns {Record<string, string[]>}
 */
export function sanitizeGateways(raw) {
  const out = {}
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const key of Object.keys(raw)) {
    if (FORBIDDEN_KEYS.has(key)) continue
    const host = key.toLowerCase()
    if (!isPublicGatewayHost(host)) continue
    const ids = []
    for (const id of Array.isArray(raw[key]) ? raw[key] : []) {
      if (typeof id === 'string' && id !== '' && !ids.includes(id)) ids.push(id)
    }
    if (ids.length > 0) out[host] = ids
  }
  return out
}

/**
 * Validate route hints (provider route id → `{ baseUrl }`). The cache only
 * carries the endpoint URL — never tokens, headers or other credential data.
 * @param {unknown} raw
 * @returns {Record<string, {baseUrl: string}>}
 */
export function sanitizeRouteHints(raw) {
  const out = {}
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const key of Object.keys(raw)) {
    if (FORBIDDEN_KEYS.has(key) || typeof key !== 'string' || key === '') continue
    const value = raw[key]
    if (value === null || typeof value !== 'object') continue
    const baseUrl = typeof value.baseUrl === 'string' ? value.baseUrl.trim() : ''
    if (baseUrl === '') continue
    out[key] = { baseUrl }
  }
  return out
}

/**
 * Provider ids to try for one route, in precedence order:
 *   1. the raw route id and its curated alias;
 *   2. the upstream vendor identified by the route's API gateway URL;
 *   3. for dsh-customizer's wrapper routes, the vendor suffix after its prefix
 *      (a last-resort fallback while the live endpoint is still being read).
 *
 * @param {unknown} provider raw DSH route id
 * @param {{baseUrl?: string}|null} [hint]
 * @param {Record<string, string[]>|null} [gateways]
 * @returns {string[]}
 */
export function routeCandidates(provider, hint = null, gateways = null) {
  if (typeof provider !== 'string' || provider === '') return []
  const out = []
  const add = (id) => {
    if (typeof id === 'string' && id !== '' && !out.includes(id)) out.push(id)
  }
  for (const id of providerCandidates(provider)) add(id)

  const upstream = hint !== null && typeof hint === 'object' && typeof hint.baseUrl === 'string'
    ? providerIdsForGateway(hint.baseUrl, gateways)
    : []
  for (const id of upstream) {
    for (const candidate of providerCandidates(id)) add(candidate)
  }

  if (provider.startsWith(CUSTOMIZER_ROUTE_PREFIX)) {
    const tail = provider.slice(CUSTOMIZER_ROUTE_PREFIX.length)
    if (tail !== '') {
      for (const candidate of providerCandidates(tail)) add(candidate)
    }
  }
  return out
}
