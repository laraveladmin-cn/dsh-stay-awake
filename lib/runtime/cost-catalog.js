/**
 * Loads the host's model catalog into the pricing service, off the startup
 * path.
 *
 * DSH ships a catalog for every provider its settings can configure; the
 * public price sources stay authoritative where they exist, and the catalog
 * only fills the routes they cannot price. The loader never throws: a missing
 * or unreadable catalog leaves pricing on the public sources.
 */

import { loadCatalog } from '../cost/catalog.js'

/**
 * @param {object} options
 * @param {ReturnType<import('../cost/service.js').createPricingService>} options.cost
 * @param {{cost: object}} options.config normalized plugin config
 * @param {string|null} options.dataDir plugin data directory for the cache
 * @param {{warn: Function}} options.log
 * @param {() => number} [options.now]
 * @param {typeof loadCatalog} [options.loader] test seam
 * @returns {() => void} dispose: ignores a late result after unload
 */
export function startCatalogLoader({ cost, config, dataDir, log, now = Date.now, loader = loadCatalog }) {
  if (config.cost.enabled !== true || config.cost.pricing.catalog === 'off') return () => {}
  let disposed = false
  Promise.resolve()
    .then(() => loader({ path: config.cost.pricing.catalog, dataDir, log, now }))
    .then((loadedCatalog) => {
      if (disposed) return
      if (loadedCatalog === null || loadedCatalog?.ok !== true || !Array.isArray(loadedCatalog.rules)) return
      cost.setCatalogRules(loadedCatalog.rules, {
        version: loadedCatalog.version ?? null,
        providers: loadedCatalog.providers ?? 0,
        models: loadedCatalog.models ?? 0,
        zeroCost: loadedCatalog.zeroCost ?? 0,
        cached: loadedCatalog.cached === true,
        source: loadedCatalog.source ?? null,
      }, loadedCatalog.gateways ?? {})
    })
    .catch((error) => log.warn(`stay-awake: DSH catalog load failed: ${error?.message ?? error}`))
  return () => {
    disposed = true
  }
}
