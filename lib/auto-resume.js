/**
 * The automatic retry runner.
 *
 * One detached tick loop (wired in `index.js`) asks the tracker whether a turn
 * is retryable, waits until the probe says the network is actually back, then
 * presses DSH's own retry door once. Nothing here talks to the model: the retry
 * is an empty `retry`-source user message, exactly like the Retry button.
 */

import { probeTcp } from './probe.js'

/**
 * @param {object} options
 * @param {ReturnType<import('./resume.js').createResumeTracker>} options.tracker
 * @param {Record<string, any>} options.config live normalized config (mutated by the popover)
 * @param {{ warn: (message: string) => void, info?: (message: string) => void }} options.log
 * @param {(options: { host: string, port: number, timeoutMs: number }) => Promise<boolean>} [options.probe]
 * @param {(sessionId: string, kind: 'turn' | 'goal' | 'autonomous') => Promise<{ ok: true } | { ok: false, reason: string }>} options.retry
 * @param {() => number} [options.now]
 * @param {number} [options.pollMs] cadence of the host tick loop, used to spot sleep pauses
 */
export function createAutoResume({ tracker, config, log, probe = probeTcp, retry, now = Date.now, pollMs = 5_000 }) {
  let inFlight = false
  let lastProbeAt = 0
  let lastTickAt = null
  /** @type {'idle' | 'waiting' | 'retrying' | 'failed'} */
  let state = 'idle'
  let failure = null

  function view() {
    return {
      enabled: config.autoResume === true,
      state: config.autoResume === true ? state : 'idle',
      failure: state === 'failed' ? failure : null,
      retries: tracker.stats().sent,
      lastSentAt: tracker.stats().lastSentAt,
      probeHost: config.autoResumeProbeHost,
      probePort: config.autoResumeProbePort,
    }
  }

  function setEnabled(enabled) {
    if (enabled !== true) {
      state = 'idle'
      failure = null
      tracker.clear()
    }
  }

  async function tick() {
    const at = now()
    // While the host slept, no probe could run and no offline time passed for
    // the user. A gap well beyond the timer cadence is a suspend (or a stalled
    // event loop); give that time back to every pending failure before
    // pending() applies the window. The 60s floor avoids treating ordinary
    // timer coalescing as sleep.
    if (lastTickAt !== null) {
      const gap = at - lastTickAt
      if (gap > Math.max(60_000, pollMs * 3)) tracker.deferPending(gap - pollMs)
    }
    lastTickAt = at
    if (config.autoResume !== true) {
      state = 'idle'
      return
    }
    if (tracker.pending().length === 0) {
      if (state !== 'retrying') state = 'idle'
      return
    }
    state = 'waiting'
    if (inFlight) return
    if (at - lastProbeAt < config.autoResumeProbeIntervalMs) return
    lastProbeAt = at
    inFlight = true
    try {
      const reachable = await probe({
        host: config.autoResumeProbeHost,
        port: config.autoResumeProbePort,
        timeoutMs: 4_000,
      })
      if (!reachable) return
      // Re-read after the probe: the user may have taken over meanwhile.
      const [next] = tracker.pending()
      if (next === undefined) return
      tracker.recordSend(next.sessionId)
      state = 'retrying'
      const result = await retry(next.sessionId, next.kind ?? 'turn')
      if (result?.ok === true) {
        state = 'idle'
        log.info?.(`stay-awake: retried session ${next.sessionId} after the network came back`)
      } else {
        failure = result?.reason ?? 'retry failed'
        tracker.recordRejected(next.sessionId, failure)
        state = 'failed'
        log.warn(`stay-awake: automatic retry was rejected for ${next.sessionId}: ${failure}`)
      }
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error)
      state = 'failed'
      log.warn(`stay-awake: automatic retry failed: ${failure}`)
    } finally {
      inFlight = false
    }
  }

  return { tick, view, setEnabled }
}
