// "Smooth chase" composer cost amount.
//
// This is the calm alternative to the gear wheel: the amount is plain text,
// always with the configured decimals, and the displayed value moves toward
// the newest confirmed cumulative total at the measured burn rate plus a
// gentle gap correction. It never overshoots the confirmed target and never
// moves backwards. When the turn ends it settles exactly and stops.

    function CostSmoothAmount({ value, currency, decimals = 4, active = false }) {
      const precise = Math.max(0, Math.min(8, Number.isFinite(decimals) ? Math.round(decimals) : 4))
      const numeric = typeof value === 'number' && Number.isFinite(value) && value >= 0
      const exactText = costText(numeric ? value : null, currency, precise)
      const reduced = useCostReducedMotion()
      const textRef = React.useRef(null)
      const frameRef = React.useRef(0)
      const stateRef = React.useRef(null)
      const latestRef = React.useRef(null)
      latestRef.current = { numeric, currency, precise, active, reduced }
      if (stateRef.current === null) {
        const now = costRollNow()
        stateRef.current = {
          display: numeric ? value : 0,
          target: numeric ? value : 0,
          rate: 0,
          lastAt: now,
          lastEvent: now,
          lastFrame: now,
          settleDeadline: 0,
          settling: false,
          settled: false,
        }
      }

      function write(amount) {
        const latest = latestRef.current
        const node = textRef.current
        if (node === null || node === undefined) return
        const text = costText(latest.numeric ? amount : null, latest.currency, latest.precise)
        if (node.textContent !== text) node.textContent = text
      }

      function cancelFrame() {
        if (frameRef.current !== 0 && typeof globalThis.cancelAnimationFrame === 'function') {
          globalThis.cancelAnimationFrame(frameRef.current)
        }
        frameRef.current = 0
      }

      function ensureFrame() {
        if (frameRef.current !== 0) return
        if (typeof globalThis.requestAnimationFrame !== 'function') {
          const state = stateRef.current
          state.display = state.target
          write(state.display)
          return
        }
        frameRef.current = globalThis.requestAnimationFrame(tick)
      }

      function tick(now) {
        frameRef.current = 0
        const state = stateRef.current
        const latest = latestRef.current
        if (!latest.numeric) {
          write(0)
          return
        }
        let dt = (now - state.lastFrame) / 1000
        if (!(dt > 0) || dt > 0.25) dt = 0
        else dt = Math.min(0.055, dt)
        state.lastFrame = now
        if (state.display > state.target) state.display = state.target
        if (latest.reduced) {
          state.display = state.target
          state.rate = 0
          write(state.display)
          return
        }
        if (latest.active) {
          if (state.display < state.target) {
            // Move at the recently measured spend rate, then let the gap
            // correction pull the display toward the confirmed total. The
            // target is a hard ceiling, so this cannot predict unseen cost.
            state.display += state.rate * dt
            const gap = state.target - state.display
            if (gap > 0) state.display += gap * Math.min(1, dt * 0.35)
            if (state.display > state.target) state.display = state.target
          }
          if (now - state.lastEvent > 1600) state.rate *= Math.exp(-dt * 1.4)
          if (now - state.lastEvent > 4200) state.rate *= Math.exp(-dt * 2.6)
        } else {
          const gap = state.target - state.display
          state.display += gap * Math.min(1, dt * 8)
          state.rate *= Math.exp(-dt * 5)
          if (now >= state.settleDeadline || Math.abs(state.target - state.display) < 0.5 * 10 ** -latest.precise) {
            state.display = state.target
          }
        }
        // At half a displayed unit the text already reads the target; snap the
        // invisible remainder so an active but quiet turn does not keep an
        // animation frame alive forever.
        if (state.display < state.target && state.target - state.display < 0.5 * 10 ** -latest.precise) {
          state.display = state.target
        }
        write(state.display)
        if (state.display < state.target - 1e-12) {
          ensureFrame()
        } else {
          state.display = state.target
          if (!latest.active) {
            state.rate = 0
            state.settling = false
            state.settled = true
            write(state.target)
          }
        }
      }

      React.useLayoutEffect(() => {
        const state = stateRef.current
        const latest = latestRef.current
        const now = costRollNow()
        if (!latest.numeric) {
          cancelFrame()
          write(0)
          return
        }
        if (value > state.target) {
          const elapsed = Math.max(0.001, (now - state.lastAt) / 1000)
          const instant = (value - state.target) / elapsed
          const idle = Math.max(0, now - state.lastEvent)
          const damped = state.rate * Math.exp(-idle / 2500)
          state.rate = damped * 0.55 + instant * 0.45
          state.target = value
          state.lastEvent = now
        }
        state.lastAt = now
        if (latest.reduced) {
          cancelFrame()
          state.display = state.target
          state.rate = 0
          state.settling = false
          state.settled = true
          write(state.display)
          return
        }
        if (!latest.active) {
          if (state.settled) {
            // A late sample after the end window is shown immediately: no
            // second chase, no long trailing motion.
            cancelFrame()
            state.display = state.target
            state.rate = 0
            state.lastFrame = now
            write(state.display)
            return
          }
          if (!state.settling) {
            state.settling = true
            // The one-second window is anchored to the moment the turn ends,
            // not to every later price/cost update.
            state.settleDeadline = now + COST_ROLL_FINAL_MS - COST_ROLL_FINAL_GUARD_MS
          }
          state.rate *= 0.5
        } else {
          state.settling = false
          state.settled = false
          state.settleDeadline = 0
        }
        if (!latest.active && state.display === state.target) {
          state.settling = false
          state.settled = true
          cancelFrame()
          write(state.display)
          return
        }
        write(state.display)
        ensureFrame()
      }, [value, active, numeric, reduced, currency, precise])

      React.useEffect(() => () => {
        cancelFrame()
      }, [])

      const figure = h('span', { key: 'figure', className: 'dsc-smooth-figure', ref: textRef, 'aria-hidden': 'true' })
      const sr = h('span', { key: 'sr', className: 'dsc-sr-only' }, exactText)
      return h('span', { className: 'dsc-amount dsc-smooth-amount' }, sr, figure)
    }
