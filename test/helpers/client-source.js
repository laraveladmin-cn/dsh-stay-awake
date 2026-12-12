/**
 * Read the hand-written browser-client sources in bundle order.
 *
 * `client.js` is generated and minified, so tests that need to inspect code
 * structure use this helper instead of the shipped artifact. The order must
 * match `scripts/build-client.mjs`; the structure test keeps the two in sync.
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const SRC = join(ROOT, 'client', 'src')

export const CLIENT_MODULES = [
  '00-entry.js',
  '01-i18n.js',
  '10-styles.js',
  '20-store.js',
  '30-status.js',
  '40-indicator.js',
  '50-panel.js',
  '51-sounds.js',
  '60-cost.js',
  '61-cost-turn.js',
  '61-cost-roll-engine.js',
  '61-cost-roll.js',
  '61-cost-smooth.js',
  '62-cost-panel.js',
  '63-cost-units.js',
  '90-apply.js',
]

export function readClientSource() {
  return CLIENT_MODULES.map((name) => readFileSync(join(SRC, name), 'utf8')).join('\n')
}
