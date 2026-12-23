// Client state store and shared formatting helpers.
    function createStore() {
      let state = { open: false, support: false, sounds: false, status: null, failures: 0, notice: null, localeRevision: 0 }
      const listeners = new Set()
      const store = {
        get: () => state,
        set(patch) {
          state = { ...state, ...patch }
          for (const listener of [...listeners]) listener()
        },
        subscribe(listener) {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
        toggle() {
          store.set({ open: !state.open, support: false, sounds: false, notice: null })
        },
        close() {
          if (state.open) store.set({ open: false, support: false, sounds: false })
        },
      }
      return store
    }

    /**
     * Live wall-clock ticker for the two duration rows.
     *
     * A plain setInterval(1000) starts at the panel-open phase, not on a
     * second boundary; the status poll also re-renders the panel every 3s (or
     * 400ms while a cue plays). Together those made one displayed second last
     * ~0.5s and the next ~1.5s. Instead, a self-correcting timeout is armed
     * for the next boundary of the live anchors and the panel renders from
     * this `now` snapshot, so unrelated re-renders cannot advance the digits.
     */
    function useTick(active, since, manualUntil) {
      const [now, setNow] = React.useState(() => Date.now())
      useLayoutEffect(() => {
        if (!active) return undefined
        let timer = null
        let cancelled = false
        const arm = () => {
          if (cancelled) return
          const current = Date.now()
          setNow(current)
          const delay = nextTickDelay(current, since, manualUntil)
          if (Number.isFinite(delay)) timer = globalThis.setTimeout(arm, delay)
        }
        arm()
        return () => {
          cancelled = true
          if (timer !== null) globalThis.clearTimeout(timer)
        }
      }, [active, since, manualUntil])
      return now
    }

    /**
     * Milliseconds from `now` to the next displayed-second change.
     *
     * Elapsed time rounds down and changes at `since + n*1000`. A countdown
     * rounds up (00:00:01 must stay visible until the hold really expires)
     * and changes at `manualUntil - n*1000`. Returns Infinity when neither
     * anchor is live.
     */
    function nextTickDelay(now, since, manualUntil) {
      let delay = Infinity
      if (typeof since === 'number' && Number.isFinite(since) && since > 0) {
        const elapsed = now - since
        if (elapsed < 0) delay = 1000 - elapsed
        else delay = 1000 - (elapsed % 1000)
      }
      if (typeof manualUntil === 'number' && Number.isFinite(manualUntil)) {
        const remaining = manualUntil - now
        if (remaining > 0) delay = Math.min(delay, ((remaining - 1) % 1000) + 1)
      }
      return delay
    }

    function useStore(store) {
      const [snapshot, setSnapshot] = React.useState(store.get())
      React.useEffect(() => store.subscribe(() => setSnapshot(store.get())), [store])
      return snapshot
    }

    function formatSeconds(total) {
      const hours = String(Math.floor(total / 3600)).padStart(2, '0')
      const minutes = String(Math.floor((total % 3600) / 60)).padStart(2, '0')
      const seconds = String(total % 60).padStart(2, '0')
      return `${hours}:${minutes}:${seconds}`
    }

    /** Elapsed clock (rounds down). */
    function formatDuration(ms) {
      return formatSeconds(Math.max(0, Math.floor(ms / 1000)))
    }

    /** Countdown (rounds up: a remaining 0.4s is still "00:00:01"). */
    function formatCountdown(ms) {
      return formatSeconds(Math.max(0, Math.ceil(ms / 1000)))
    }

    function classify(status, failures) {
      if (status === null) {
        return failures >= 1 ? { key: 'unknown', tone: 'error' } : { key: 'connecting', tone: 'idle' }
      }
      if (failures >= UNKNOWN_AFTER_FAILURES) return { key: 'unknown', tone: 'error' }
      if (status.enabled === false) return { key: 'disabled', tone: 'idle' }
      if (status.state === 'failed') return { key: 'failed', tone: 'error' }
      if (status.holding === true) return { key: 'holding', tone: 'success' }
      if (status.state === 'releasing') return { key: 'releasing', tone: 'idle' }
      return { key: 'idle', tone: 'idle' }
    }

    function toneColor(tone) {
      if (tone === 'success') return 'var(--dsw-alias-state-success-primary)'
      if (tone === 'error') return 'var(--dsw-alias-state-error-primary)'
      return 'var(--dsw-alias-state-idle-primary)'
    }

    const KNOWN_BACKENDS = new Set(['caffeinate', 'setthreadexecutionstate', 'systemd-inhibit'])

    /** Localized backend name; the raw identifier stays available as a tooltip. */
    function backendInfo(t, status) {
      const id = status && status.backend
      if (typeof id !== 'string' || id === '') return { text: t('unit.none') }
      if (KNOWN_BACKENDS.has(id)) return { text: t(`backend.${id}`), raw: id }
      return { text: id }
    }

    /** Known error codes are localized; an unknown one gets a generic message plus the raw text. */
    function errorInfo(t, status) {
      if (status.lastErrorCode === 'exited') return { text: t('error.exited') }
      if (status.lastErrorCode === 'backend-failed') return { text: t('error.backend') }
      if (status.lastErrorCode === 'unsupported') return { text: t('error.unsupported') }
      if (typeof status.lastError === 'string' && status.lastError !== '') {
        return { text: t('error.unknown'), raw: status.lastError }
      }
      return null
    }

    /**
     * Transient feedback, rendered by replacing the footer's hint line instead
     * of adding a row: the panel is bottom-anchored with `height: fit-content`,
     * so a new row moved its top edge on every click. `stale` is not transient
     * (it asks the user to restart something) and keeps its own persistent row.
     */
    function noticeStatus(t, snapshot) {
      const notice = snapshot.notice
      if (notice === null || notice === undefined || notice === 'stale') return null
      if (notice === 'testPlayed') return { text: `\u2713 ${t('panel.testPlayed')}` }
      if (notice === 'testUnavailable') return { text: t('panel.testUnavailable'), tone: 'error' }
      if (notice === 'resumeRetried') return { text: `\u2713 ${t('panel.resumeRetried')}` }
      if (notice === 'resumeFailed') return { text: t('panel.resumeFailed'), tone: 'error' }
      if (notice === 'soundTooLarge') return { text: t('sounds.tooLarge'), tone: 'error' }
      if (notice === 'soundBadFormat') return { text: t('sounds.badFormat'), tone: 'error' }
      if (notice === 'soundUploadFailed') return { text: t('sounds.uploadFailed'), tone: 'error' }
      if (notice === 'soundStopped') return { text: `\u2713 ${t('sounds.stop')}` }
      if (notice === 'failed') {
        return {
          text: `${t('panel.saveFailed')}${snapshot.noticeStatus ? ` (${snapshot.noticeStatus})` : ''}`,
          tone: 'error',
        }
      }
      return { text: `\u2713 ${t('panel.saved')}` }
    }

    const useLayoutEffect = typeof React.useLayoutEffect === 'function' ? React.useLayoutEffect : React.useEffect

    /**
     * Place the popover above its trigger, clamped to the viewport.
     *
     * CSS anchor positioning kept the panel attached but did not keep it inside
     * a smaller window: anchoring `left` to the trigger let a wide panel run
     * off the right edge, and the `@position-try` fallbacks only moved it
     * vertically. Measuring here means a resized window, a scrolled composer
     * and a re-wrapped toolbar all end with the panel fully on screen.
     * @param {HTMLElement} panel
     */
    function placePanel(panel) {
      const doc = globalThis.document
      const win = globalThis.window
      if (!panel || !doc || !win) return
      const viewportW = win.innerWidth || doc.documentElement?.clientWidth || 0
      const viewportH = win.innerHeight || doc.documentElement?.clientHeight || 0
      if (viewportW === 0 || viewportH === 0) return
      const margin = 12
      // Same distance as the dock statistics dialogs (activity/usage) and the cost
      // card: 4px between the trigger and the panel, whichever side it opens on.
      const gap = 4
      const clamp = (value, min, max) => Math.min(Math.max(value, min), max)
      // The height cap belongs to the viewport, not to the content: a taller
      // panel scrolls instead of poking out of a short window.
      panel.style.maxHeight = `${Math.max(160, viewportH - margin * 2)}px`
      const width = panel.offsetWidth
      const height = panel.offsetHeight
      const trigger = doc.querySelector('[data-dsa-anchor="stay-awake"]')
      const rect = trigger && typeof trigger.getBoundingClientRect === 'function' ? trigger.getBoundingClientRect() : null
      const anchored = rect !== null && (rect.width > 0 || rect.height > 0)
        && rect.bottom > 0 && rect.top < viewportH
      // RTL panels grow from the trigger's right edge, the same way an LTR
      // panel grows from its left edge.
      const rtl = panel.getAttribute('dir') === 'rtl'
      let left
      let top
      if (anchored) {
        const preferred = rtl ? rect.right - width : rect.left
        left = clamp(preferred, margin, Math.max(margin, viewportW - width - margin))
        const above = rect.top - gap - height
        if (above >= margin) {
          top = above
        } else {
          const below = rect.bottom + gap
          top = below + height <= viewportH - margin ? below : Math.max(margin, viewportH - height - margin)
        }
      } else {
        // Trigger hidden (narrow layout) or scrolled away: stay reachable above
        // the composer instead of anchoring to a zero-sized box.
        left = clamp(Math.round((viewportW - width) / 2), margin, Math.max(margin, viewportW - width - margin))
        top = Math.max(margin, viewportH - height - 120)
      }
      panel.style.left = `${Math.round(left)}px`
      panel.style.top = `${Math.round(Math.max(margin, top))}px`
      panel.dataset.positioned = 'true'
    }
