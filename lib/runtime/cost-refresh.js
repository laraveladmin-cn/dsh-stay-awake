/**
 * Public-source refresh scheduling, off the startup path.
 *
 * The pricing service can refresh its official/community snapshots (DeepSeek
 * price list, ECB rates, gov.cn holidays). Doing that on every plugin load
 * would spend network on a cache that is still fresh, so this module only hits
 * the network when the last successful refresh is older than the configured
 * interval (default 24h).
 *
 * Extracted from `start.js` so the activation file stays under the 800-line
 * structure budget; the behaviour is unchanged.
 */

/**
 * Start the background refresh loop.
 *
 * Returns a disposer. A no-op (not even a timer) when the feature is off, the
 * master switch is off, the update mode is not `auto`, or the host injected a
 * clock — tests stay offline unless they explicitly ask for a refresh.
 *
 * @param {object} options
 * @param {ReturnType<import('../cost/service.js').createPricingService>} options.cost
 * @param {{ enabled: boolean, cost: object }} options.config normalized plugin config
 * @param {{ warn: Function }} options.log
 * @param {() => number} options.clockNow
 * @param {boolean} [options.autoRefresh] test seam; defaults to "no injected clock"
 * @param {(fn: Function, label?: string) => unknown} [options.effect] host effect registrar
 * @returns {() => void} dispose
 */
import { describe } from './status.js'

export function startCostRefresh({ cost, config, log, clockNow, autoRefresh, effect }) {
  const enabled = autoRefresh ?? true
  if (!enabled) return () => {}
  if (!config.enabled || !config.cost.enabled) return () => {}
  if (config.cost.pricingUpdate.mode !== 'auto') return () => {}
  const register = typeof effect === 'function' ? effect : (fn, label) => fn()

  let disposed = false
  const run = () => {
    if (disposed) return
    Promise.resolve(cost.refresh()).catch((error) => {
      log.warn(`stay-awake: cost refresh failed: ${describe(error)}`)
    })
  }
  // N6: check on activation and then periodically, but only hit the network
  // when the last successful refresh is older than the configured interval
  // (default 24h). A fresh cache therefore makes plugin reloads cheap.
  const intervalHours = Math.max(1, Number(config.cost.pricingUpdate.intervalHours) || 24)
  const minAgeMs = intervalHours * 60 * 60 * 1000
  const refreshIfDue = () => {
    // Pausing the plugin (master switch) also pauses public-source updates.
    if (!config.enabled) return
    const fetchedAt = Number(cost.status()?.fetchedAt ?? 0)
    if (fetchedAt > 0 && clockNow() - fetchedAt < minAgeMs) return
    run()
  }

  register(() => {
    refreshIfDue()
    const timer = setInterval(refreshIfDue, Math.min(6, intervalHours) * 60 * 60 * 1000)
    if (typeof timer.unref === 'function') timer.unref()
    return () => {
      disposed = true
      clearInterval(timer)
    }
  }, 'stay-awake: cost refresh')

  return () => {
    disposed = true
  }
}
