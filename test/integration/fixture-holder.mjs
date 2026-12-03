/**
 * Fixture used by the macOS integration test: starts one real assertion and
 * stays alive so the parent can SIGKILL it (crash-safety check).
 */

import { createPower } from '../../lib/power.js'

const config = { scope: 'system', caffeinatePath: '/usr/bin/caffeinate' }
const log = { info() {}, warn() {}, error() {} }

const power = createPower({ platform: process.platform, config, log })
const handle = power.start('system')

process.stdout.write(`${JSON.stringify({ hostPid: process.pid, assertionPid: handle?.child?.pid ?? null })}\n`)

// Keep the process alive until the parent kills it.
setInterval(() => {}, 1_000)
