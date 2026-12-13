/**
 * Provider ids that must borrow another provider's price rules.
 *
 * These are curated, not guessed. Each mapping is between two ids for the same
 * upstream API, verified two ways: the model ids and base URL family match the
 * host's own model catalog, and every model the target price table covers is
 * billed at exactly the catalog price. Models a target table does not list stay
 * unpriced — the plugin never borrows a different vendor's price.
 *
 * - `deepseek-account` / `deepseek-official` → `deepseek`: DSH exposes the
 *   sign-in channel (`deepseek-account`) and the API-key channel
 *   (`deepseek-official`, also the provider `dsh-base` hands its default agent
 *   model) as two ids. Both serve the same DeepSeek models, billed against the
 *   same official peak/off-peak list.
 * - `xiaomi` → `xiaomi_mimo`: DSH's first-party Xiaomi MiMo provider
 *   (api.xiaomimimo.com); the community table names it `xiaomi_mimo`.
 * - `moonshotai` / `moonshotai-cn` → `moonshot`: Moonshot's international and
 *   China endpoints bill the same US-dollar list prices.
 * - `google-vertex` → `vertex_ai-language-models`: Gemini models on Vertex AI.
 * - `zai-coding-cn` → `zai`: Z.ai's China coding endpoint.
 * - `minimax-cn` → `minimax`: MiniMax's China endpoint.
 *
 * An alias is a fallback, never an override: a rule that explicitly matches
 * the raw provider wins inside every source group (config > file > refreshed
 * snapshot > built-in), so a provider-specific price still takes precedence.
 * Unknown providers are not aliased — they stay unpriced, as before.
 */

export const PROVIDER_ALIASES = Object.freeze({
  'deepseek-account': 'deepseek',
  'deepseek-official': 'deepseek',
  xiaomi: 'xiaomi_mimo',
  moonshotai: 'moonshot',
  'moonshotai-cn': 'moonshot',
  'google-vertex': 'vertex_ai-language-models',
  'zai-coding-cn': 'zai',
  'minimax-cn': 'minimax',
})

/**
 * Providers to try, most specific first: the raw id, then the provider whose
 * price rules it may borrow. Ids without an alias yield just themselves.
 * @param {unknown} provider
 * @returns {string[]}
 */
export function providerCandidates(provider) {
  if (typeof provider !== 'string' || provider === '') return []
  const alias = PROVIDER_ALIASES[provider]
  if (alias === undefined || alias === provider) return [provider]
  return [provider, alias]
}
