/**
 * Wires the xdpool credit meter into the plugin, off the startup path.
 *
 * Mirrors `cost-catalog.js`: resolve a base URL, start an async probe, hand the
 * meter to the pricing service, and return a disposer that ignores a late
 * result after unload. Nothing here throws — a host without a web server, or a
 * host where xdpool is not installed, simply leaves the credit display off and
 * every other feature working.
 */

import { createXdpoolClient } from '../cost/xdpool-client.js'
import { createXdpoolMeter } from '../cost/xdpool-meter.js'

/**
 * Resolve the loopback base URL for the host's web server.
 *
 * WHY NOT `ctx.webServer.port`
 *
 * The host's `webServer` service exposes only `register()` — there is no `port`
 * field to read (verified against dsh-xdpool 3.3.1, which is the only other
 * consumer of that service in this profile). A hard-coded port would break on
 * every install but the author's.
 *
 * So the port is learned from a real request: the browser calls this plugin's
 * own `/api/stay-awake` route with a `Host` header, and that header names the
 * exact host and port the web server is listening on. `learnBaseUrl` records it
 * on the first request; until then no probe is attempted.
 *
 * A configured `baseUrl` wins, so a user can point at a relay.
 *
 * @param {object} xdpoolConfig normalized `cost.xdpool` config
 * @returns {string} the configured base URL, or '' when unset
 */
export function configuredBaseUrl(xdpoolConfig) {
  const configured = typeof xdpoolConfig?.baseUrl === 'string' ? xdpoolConfig.baseUrl.trim() : ''
  return configured === '' ? '' : configured.replace(/\/+$/u, '')
}

/**
 * Derive a loopback base URL from a `Host` header.
 *
 * Only a loopback host is accepted: the plugin must not be talked into probing
 * an arbitrary remote origin by a spoofed header, and xdpool's routes are
 * loopback-only anyway. The port is kept; the host is forced to `127.0.0.1`
 * because that is what the host's own listener answers on.
 *
 * @param {unknown} hostHeader e.g. `127.0.0.1:58454` or `localhost:58454`
 * @returns {string} '' when the header is unusable
 */
export function baseUrlFromHostHeader(hostHeader) {
  if (typeof hostHeader !== 'string') return ''
  const trimmed = hostHeader.trim()
  if (trimmed === '') return ''
  // Strip the port off an IPv6 literal (`[::1]:58454`) before splitting.
  const match = /^(\[[^\]]+\]|[^:]+):(\d{1,5})$/u.exec(trimmed)
  if (match === null) return ''
  const host = match[1].toLowerCase()
  const port = Number(match[2])
  if (!Number.isInteger(port) || port < 1 || port > 65_535) return ''
  const loopback = host === '127.0.0.1' || host === 'localhost' || host === '[::1]' || host === '::1'
  if (!loopback) return ''
  return `http://127.0.0.1:${port}`
}

/**
 * Start the meter and attach it to the pricing service.
 *
 * The probe is DEFERRED until a base URL is known. The host gives a plugin no
 * way to read its listening port, so the first browser request to
 * `/api/stay-awake` teaches it (see `learnBaseUrl`). Until then the meter is
 * attached but empty, which the projection reads as "no credits yet" — never as
 * an error.
 *
 * @param {object} options
 * @param {object} options.ctx cordis context
 * @param {ReturnType<import('../cost/service.js').createPricingService>} options.cost
 * @param {{ enabled: boolean, cost: object }} options.config normalized plugin config
 * @param {{ warn?: Function, info?: Function }} options.log
 * @param {() => number} [options.now]
 * @param {object} [options.deps] test seams (`client`, `meter`, `baseUrl`, `fetchImpl`)
 * @returns {{ dispose: () => void, learnBaseUrl: (hostHeader: unknown) => void }}
 */
export function startXdpoolMeter({ ctx, cost, config, log, now = Date.now, deps = {} }) {
  const xdpoolConfig = config?.cost?.xdpool ?? {}
  const noop = { dispose() {}, learnBaseUrl() {} }
  // Off, or the whole cost feature off, means no probe at all.
  if (config?.cost?.enabled !== true) return noop
  if (xdpoolConfig.mode === 'off') return noop

  let disposed = false
  let started = false
  let client = deps.client ?? null
  let meter = deps.meter ?? null
  let baseUrl = deps.baseUrl ?? configuredBaseUrl(xdpoolConfig)
  // An injected meter means the caller already knows its origin (tests, or a
  // host that supplies one); it does not need a learned base URL.
  const hasInjectedMeter = deps.meter !== undefined

  /** Build the client+meter once a base URL exists, then probe. */
  const begin = () => {
    if (disposed || started) return
    if (baseUrl === '' && !hasInjectedMeter) return
    started = true
    client ??= createXdpoolClient({
      baseUrl,
      fetchImpl: deps.fetchImpl ?? globalThis.fetch,
      timeoutMs: Number(xdpoolConfig.timeoutMs) > 0 ? Number(xdpoolConfig.timeoutMs) : 1500,
    })
    meter ??= createXdpoolMeter({ client, config, log, now })
    // Attach before probing so the projection can read `status()` from the very
    // first event; the probe only fills it in.
    cost.setXdpoolState(meter)
    Promise.resolve()
      .then(() => meter.probe())
      .then(() => {
        if (disposed) return
        if (meter.status().available !== true) {
          log.info?.('stay-awake: xdpool not detected; credit display stays off')
        }
      })
      .catch((error) => {
        log.warn?.(`stay-awake: xdpool probe failed: ${error?.message ?? error}`)
      })
  }

  // A configured base URL (or a test seam) starts immediately; otherwise the
  // first real request does it.
  begin()

  return {
    /**
     * Learn the host's origin from a request's `Host` header and start.
     *
     * Called on every `/api/stay-awake` request; only the first usable header
     * has an effect, so a later spoofed one cannot move an established base.
     */
    learnBaseUrl(hostHeader) {
      if (started || hasInjectedMeter || baseUrl !== '') return
      const learned = baseUrlFromHostHeader(hostHeader)
      if (learned === '') return
      baseUrl = learned
      begin()
    },
    dispose() {
      disposed = true
      meter?.dispose()
      cost.setXdpoolState(null)
    },
  }
}
