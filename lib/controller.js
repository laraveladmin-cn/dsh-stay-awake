/**
 * Assertion state machine.
 *
 *   idle ──wanted──▶ holding ──!wanted──▶ releasing ──timer & !wanted──▶ idle
 *     ▲                 │                    │
 *     │                 │ unexpected exit    │ wanted returns / assertion dies
 *     └──!wanted── failed ◀──backoff&wanted── holding
 *
 * Invariants:
 * - at most one assertion process, except while a scope change replaces it;
 * - `holding` always owns a live handle;
 * - every timer is cancelled before the state that armed it changes.
 */

const RETRY_MIN_MS = 1_000
const RETRY_MAX_MS = 60_000

export function createController({
  config,
  power,
  log,
  now = Date.now,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  supported = true,
}) {
  let state = 'idle'
  let handle = null
  let releaseTimer = null
  let maxHoldTimer = null
  let retryTimer = null
  let retryDelay = RETRY_MIN_MS
  let heldSince = null
  let manualUntil = 0
  let manualForever = false
  let lastError = null
  let lastErrorCode = null
  let disposed = false
  let sources = { agents: 0, maintenance: 0, jobs: 0 }

  function wanted() {
    if (disposed) return false
    if (!config.enabled) return false
    if (manualForever || now() < manualUntil) return true
    return sources.agents + sources.maintenance + sources.jobs > 0
  }

  function clearRelease() {
    if (releaseTimer !== null) {
      clearTimer(releaseTimer)
      releaseTimer = null
    }
  }

  function clearMaxHold() {
    if (maxHoldTimer !== null) {
      clearTimer(maxHoldTimer)
      maxHoldTimer = null
    }
  }

  function clearRetry() {
    if (retryTimer !== null) {
      clearTimer(retryTimer)
      retryTimer = null
    }
  }

  function cancelTimers() {
    clearRelease()
    clearMaxHold()
    clearRetry()
  }

  function acquire() {
    clearRetry()
    const next = supported ? power.start(config.scope) : null
    if (next === null) {
      state = 'failed'
      lastErrorCode = supported ? 'backend-failed' : 'unsupported'
      lastError = supported ? 'backend failed to start' : 'no power backend for this platform'
      log.error(`stay-awake: ${lastError}`)
      scheduleRetry()
      return
    }

    handle = next
    state = 'holding'
    heldSince = now()
    lastError = null
    lastErrorCode = null
    retryDelay = RETRY_MIN_MS
    log.info(`holding (${config.scope}) via ${next.launch.kind}`)
    watch(next)
    armMaxHold()
  }

  /** Replace the assertion in place (scope change): start the new one, then stop the old. */
  function rebuild() {
    const previous = handle
    handle = null
    if (previous !== null) {
      previous.expected = true
      Promise.resolve(power.stop(previous)).catch(() => {})
    }
    acquire()
  }

  function watch(assertion) {
    assertion.exited.then(() => {
      if (handle !== assertion || assertion.expected) return
      handle = null
      if (state === 'releasing') {
        clearRelease()
        state = 'idle'
        log.warn('stay-awake: assertion exited while releasing; nothing left to do')
        return
      }
      if (state !== 'holding') return
      clearMaxHold()
      state = 'failed'
      lastErrorCode = 'exited'
      lastError = 'assertion exited unexpectedly'
      log.error(`stay-awake: ${lastError} (${describeExit(assertion.exit)})`)
      scheduleRetry()
    })
  }

  function armMaxHold() {
    if (!config.maxHoldHours) return
    clearMaxHold()
    maxHoldTimer = setTimer(() => {
      maxHoldTimer = null
      if (state !== 'holding' || handle === null) return
      log.info('stay-awake: max hold reached; rebuilding the assertion')
      const previous = handle
      handle = null
      previous.expected = true
      Promise.resolve(power.stop(previous)).catch(() => {})
      if (wanted()) acquire()
      else enterReleasing()
    }, config.maxHoldHours * 3_600_000)
  }

  function scheduleRetry() {
    clearRetry()
    const delay = retryDelay
    retryDelay = Math.min(retryDelay * 2, RETRY_MAX_MS)
    retryTimer = setTimer(() => {
      retryTimer = null
      if (wanted()) acquire()
      else state = 'idle'
    }, delay)
  }

  function enterReleasing() {
    if (config.releaseDelayMs <= 0) {
      releaseNow()
      return
    }
    state = 'releasing'
    clearRelease()
    releaseTimer = setTimer(() => {
      releaseTimer = null
      if (state === 'releasing' && !wanted()) releaseNow()
    }, config.releaseDelayMs)
  }

  function releaseNow() {
    cancelTimers()
    const previous = handle
    handle = null
    state = 'idle'
    heldSince = null
    retryDelay = RETRY_MIN_MS
    if (previous !== null) {
      previous.expected = true
      Promise.resolve(power.stop(previous)).catch((error) => {
        log.warn(`stay-awake: releasing the assertion failed: ${describeExit(error)}`)
      })
    }
    log.info('released')
  }

  function reconcile() {
    if (disposed) return
    if (wanted()) {
      clearRelease()
      if (state === 'holding') return
      if (state === 'releasing') {
        // The assertion was never torn down, so returning to holding is free.
        state = 'holding'
        return
      }
      acquire()
      return
    }

    if (state === 'holding') {
      enterReleasing()
      return
    }
    if (state === 'releasing') return
    if (state === 'failed') {
      clearRetry()
      state = 'idle'
    }
  }

  return {
    /** @param {{agents:number, maintenance:number, jobs:number}} next */
    update(next) {
      sources = next
      reconcile()
    },

    /**
     * Force one working state even without activity (UI "hold for N minutes").
     * `Infinity` holds until `cancelHold()`, without timing out.
     */
    hold(minutes = 30) {
      if (!config.enabled) return this.status()
      if (minutes === Infinity) return this.holdForever()
      const bounded = Math.max(1, Math.min(24 * 60, Number.isFinite(minutes) ? minutes : 30))
      manualForever = false
      manualUntil = now() + bounded * 60_000
      reconcile()
      return this.status()
    },

    /** Hold without an expiry until `cancelHold()` (UI "always hold"). */
    holdForever() {
      if (!config.enabled) return this.status()
      manualForever = true
      manualUntil = 0
      reconcile()
      return this.status()
    },

    /**
     * Recompute the wanted state. Cheap and idempotent; used by the status
     * route so an expired manual hold releases on the next poll instead of
     * waiting for the 60s reconcile interval.
     */
    refresh() {
      reconcile()
      return this.status()
    },

    /**
     * Drop a manual hold without touching the configured switch. Cancelling is
     * an explicit user decision, so if nothing else needs the machine awake
     * release immediately instead of waiting out the idle release debounce.
     */
    cancelHold() {
      manualForever = false
      manualUntil = 0
      if (!wanted() && handle !== null) {
        releaseNow()
        return this.status()
      }
      reconcile()
      return this.status()
    },

    /**
     * Apply a change that must take effect immediately.
     * Disabling bypasses the release debounce; changing the scope rebuilds the
     * assertion (new one first, old one after).
     */
    configure(patch = {}) {
      const previousScope = config.scope
      if (typeof patch.enabled === 'boolean') config.enabled = patch.enabled
      if (patch.scope === 'system' || patch.scope === 'display') config.scope = patch.scope

      if (!wanted()) {
        if (handle !== null) {
          clearRelease()
          releaseNow()
        } else {
          cancelTimers()
          state = 'idle'
        }
        return this.status()
      }

      if (config.scope !== previousScope && handle !== null) {
        rebuild()
        return this.status()
      }

      reconcile()
      return this.status()
    },

    status() {
      return {
        enabled: config.enabled,
        state,
        holding: handle !== null,
        scope: config.scope,
        sources,
        since: heldSince,
        manualUntil: !manualForever && manualUntil > now() ? manualUntil : null,
        manualForever,
        lastError,
        lastErrorCode,
      }
    },

    dispose() {
      disposed = true
      cancelTimers()
      const previous = handle
      handle = null
      state = 'idle'
      if (previous !== null) {
        previous.expected = true
        Promise.resolve(power.stop(previous)).catch(() => {})
      }
    },
  }
}

function describeExit(exit) {
  if (exit === null || exit === undefined) return 'unknown'
  if (exit.error !== undefined) return exit.error
  if (exit.signal !== null) return `signal ${exit.signal}`
  return `code ${exit.code}`
}
