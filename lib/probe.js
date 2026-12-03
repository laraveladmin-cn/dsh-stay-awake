/**
 * Reachability probe used before an automatic retry.
 *
 * A TCP handshake is the cheapest question that actually answers "can this
 * machine reach the provider again": it sends no request, no headers and no
 * prompt data, and it fails fast while the Wi-Fi is still coming up. DNS alone
 * would pass on a cached answer, and an HTTP request would look like traffic
 * the user never asked for.
 */

import { createConnection } from 'node:net'

/**
 * @param {object} options
 * @param {string} options.host
 * @param {number} options.port
 * @param {number} [options.timeoutMs]
 * @param {typeof createConnection} [options.createConnection] test seam
 * @returns {Promise<boolean>} true when the TCP handshake completed
 */
export function probeTcp({ host, port, timeoutMs = 4_000, createConnection: connect = createConnection }) {
  return new Promise((resolve) => {
    let settled = false
    /** @type {import('node:net').Socket | undefined} */
    let socket

    const finish = (reachable) => {
      if (settled) return
      settled = true
      try {
        socket?.destroy()
      } catch {
        // A socket already torn down by the failure itself is not an error.
      }
      resolve(reachable)
    }

    try {
      socket = connect({ host, port })
    } catch {
      resolve(false)
      return
    }

    socket.once('connect', () => finish(true))
    socket.once('timeout', () => finish(false))
    socket.once('error', () => finish(false))
    if (typeof socket.setTimeout === 'function') socket.setTimeout(timeoutMs)
  })
}
