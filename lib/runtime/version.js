/** Plugin version, read once from package.json (cosmetic; missing is fine). */

import { readFileSync } from 'node:fs'

let VERSION = '0.0.0'
try {
  VERSION = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version
} catch {
  // A packaged copy without package.json still works; the version is cosmetic.
}

export { VERSION }
