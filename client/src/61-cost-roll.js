// Animated composer-dock cost amount.
//
// The amount always shows every configured decimal. While a turn is holding
// the machine awake, every confirmed cumulative sample is appended to a
// playback queue; the wheel starts one sample behind and then follows the
// queue back-to-back. A lone increment waits for the next sample to supply a
// reserve, but starts by itself once its own real interval has elapsed. If the
// host stops sending samples, the queue drains and the wheel rests on the last
// confirmed amount. Segments are chained, so a steady stream keeps moving
// instead of starting a fresh burst for every update.
//
// A wheel may only move after the wheel below it has completed a full ten-cell
// revolution. Carry counts are derived from the real (phase-correct) wheel
// coordinates, not from the raw delta, so an amount that starts at 8 and grows
// by 26 moves the tens wheel three cells (not two and a half). Every animated
// segment ends on an exact integer cell, so a resting amount never shows a
// clipped digit.

    const COST_ROLL_MIN_MS = 160
    const COST_ROLL_MAX_MS = 4000
    const COST_ROLL_DEFAULT_INTERVAL_MS = 600
    const COST_ROLL_FINAL_MS = 1000
    const COST_ROLL_FINAL_GUARD_MS = 50
    const COST_ROLL_FAST_FINISH_MS = 150

    // ---- cost roll engine (pure) ----

    function costRollQuantize(value, precision) {
      return Number(Number(value).toFixed(precision))
    }

    function costRollPlaces(precision, integerLength) {
      const places = []
      for (let index = 0; index < integerLength; index += 1) places.push(integerLength - 1 - index)
      for (let index = 0; index < precision; index += 1) places.push(-(index + 1))
      return places
    }

    // The digit a wheel shows at a coordinate. Cost is non-negative, so a
    // plain division by the place unit is enough; the epsilon absorbs binary
    // floating-point noise at exact cell boundaries.
    function costRollDigit(value, place) {
      const unit = 10 ** place
      return Math.floor(value / unit + 1e-9) % 10
    }

    function costRollMagnitude(value) {
      let magnitude = Math.floor(Math.log10(value))
      while (value < 10 ** magnitude - 1e-12) magnitude -= 1
      while (value >= 10 ** (magnitude + 1) - 1e-12) magnitude += 1
      return magnitude
    }

    // The lowest wheel that is animated. Whole-unit increments start at the
    // units wheel (a +100 change must turn the units wheel ten times, not the
    // four decimal wheels a million times). Fractional increments start two
    // places below their leading digit, clamped to the visible precision.
    function costRollBasePlace(delta, precision) {
      if (!(delta > 0)) return null
      if (delta >= 1 - 1e-12) return 0
      return Math.max(-precision, costRollMagnitude(delta) - 2)
    }

    // Whole cells travelled by a wheel between two cumulative amounts. The
    // floor terms (not floor(delta / 10^place)) make the count phase-aware:
    // 8 -> 34 moves the tens wheel three cells because the units wheel passes
    // the ten, twenty and thirty marks.
    function costRollSteps(from, to, place) {
      const unit = 10 ** place
      return Math.floor(to / unit + 1e-9) - Math.floor(from / unit + 1e-9)
    }

    function costRollSample(frames, elapsed) {
      if (frames.length === 0) return 0
      if (elapsed <= 0) return frames[0].pos
      for (let index = 1; index < frames.length; index += 1) {
        const current = frames[index]
        if (elapsed > current.t + 1e-9) continue
        const previous = frames[index - 1]
        if (current.t <= previous.t + 1e-9) return current.pos
        return previous.pos + (current.pos - previous.pos) * ((elapsed - previous.t) / (current.t - previous.t))
      }
      return frames[frames.length - 1].pos
    }

    /**
     * Build one playback segment.
     *
     * The lowest active wheel moves linearly for the whole segment. Every
     * higher wheel stays put until the wheel below has completed ten cells,
     * then rolls one cell quickly. Carry triggers are computed from the actual
     * coordinates of the lower wheel (including its starting digit), and a
     * short tail is reserved for the highest carries and folded into the
     * requested duration at the end.
     *
     * @returns {null | {
     *   from: number, to: number, duration: number, places: number[],
     *   frames: Array<Array<{ t: number, pos: number }>>,
     *   basePlace: number, baseSteps: number,
     * }} one plan per wheel, indexed like `places`.
     */
    function costRollBuildPlan(from, to, precision, integerLength, duration) {
      from = costRollQuantize(from, precision)
      to = costRollQuantize(to, precision)
      if (!(to > from)) return null
      const targetLength = Math.max(1, String(Math.floor(to)).length)
      const layoutLength = Math.max(1, Math.min(16, Math.round(integerLength) || targetLength))
      const safeLength = Math.max(1, Math.min(16, Math.max(targetLength, layoutLength)))
      const basePlace = costRollBasePlace(to - from, precision)
      if (basePlace === null) return null
      const places = costRollPlaces(precision, safeLength)
      if (!places.includes(basePlace)) return null
      const totalWanted = Math.max(1, Number.isFinite(duration) ? duration : COST_ROLL_DEFAULT_INTERVAL_MS)
      const unit = 10 ** basePlace
      // Floor, not round: when the base is a decimal place and `from` has
      // smaller digits (for example 0.0599 -> 0.1599 at the thousandths
      // wheel), rounding would turn 59.9 into 60 and lose the 9 phase.
      const baseStart = Math.floor(from / unit + 1e-9)
      const baseEnd = Math.floor(to / unit + 1e-9)
      const baseSteps = baseEnd - baseStart
      if (baseSteps <= 0) return null

      const frames = places.map(() => [{ t: 0, pos: 0 }])
      const frameIndex = new Map(places.map((place, index) => [place, index]))
      const frameOf = (place) => frames[frameIndex.get(place)]
      frameOf(basePlace)[0] = { t: 0, pos: 0 }
      frameOf(basePlace)[1] = { t: totalWanted, pos: baseSteps }

      const moveBudget = Math.max(8, Math.min(90, totalWanted * 0.06))
      let previousStart = baseStart
      let previousCompletions = null
      for (let step = 1; step < places.length; step += 1) {
        const place = basePlace + step
        if (!places.includes(place)) break
        const steps = costRollSteps(from, to, place)
        const triggers = []
        if (step === 1) {
          const span = baseEnd - baseStart
          let boundary = (Math.floor(baseStart / 10 + 1e-9) + 1) * 10
          while (boundary <= baseEnd + 1e-9) {
            triggers.push(((boundary - baseStart) / span) * totalWanted)
            boundary += 10
          }
        } else {
          for (let index = 0; index < previousCompletions.length; index += 1) {
            if ((previousStart + index + 1) % 10 === 0) triggers.push(previousCompletions[index])
          }
        }
        // The phase count and the trigger list are two views of the same
        // crossings. Keep the animation ending on the target digit even if a
        // future rounding edge were to disagree by a cell.
        if (triggers.length > steps) triggers.length = steps
        while (triggers.length < steps) triggers.push(totalWanted)
        const wheelFrames = frameOf(place)
        wheelFrames.length = 0
        wheelFrames.push({ t: 0, pos: 0 })
        const completions = []
        for (let index = 0; index < triggers.length; index += 1) {
          const start = triggers[index]
          const next = index + 1 < triggers.length ? triggers[index + 1] : Number.POSITIVE_INFINITY
          const move = Math.max(0.5, Math.min(moveBudget, next - start))
          wheelFrames.push({ t: start, pos: index })
          wheelFrames.push({ t: start + move, pos: index + 1 })
          completions.push(start + move)
        }
        if (triggers.length === 0) wheelFrames.push({ t: totalWanted, pos: 0 })
        previousStart = Math.floor(from / 10 ** place + 1e-9)
        previousCompletions = completions
      }

      // Wheels below the base are not part of the gear train. Their final
      // digit still has to be exact, so they roll the shortest forward path at
      // the start of the segment instead of spinning through thousands of
      // irrelevant revolutions.
      const preRoll = Math.min(totalWanted, Math.max(40, totalWanted * 0.18))
      for (const place of places) {
        if (place >= basePlace) continue
        const fromDigit = costRollDigit(from, place)
        const toDigit = costRollDigit(to, place)
        const steps = ((toDigit - fromDigit) % 10 + 10) % 10
        const wheelFrames = frameOf(place)
        wheelFrames.length = 0
        wheelFrames.push({ t: 0, pos: 0 })
        if (steps > 0) wheelFrames.push({ t: preRoll, pos: steps })
        else wheelFrames.push({ t: totalWanted, pos: 0 })
      }

      let natural = 0
      for (const wheelFrames of frames) natural = Math.max(natural, wheelFrames[wheelFrames.length - 1].t)
      if (natural > totalWanted + 1e-9) {
        const scale = totalWanted / natural
        for (const wheelFrames of frames) {
          for (const frame of wheelFrames) frame.t *= scale
        }
        natural = totalWanted
      }

      // Safety net: every wheel must finish on the digit of the exact target.
      for (let index = 0; index < places.length; index += 1) {
        const wheelFrames = frames[index]
        const last = wheelFrames[wheelFrames.length - 1]
        const startDigit = costRollDigit(from, places[index])
        const targetDigit = costRollDigit(to, places[index])
        const forward = ((targetDigit - startDigit - last.pos) % 10 + 10) % 10
        if (forward > 0) wheelFrames.push({ t: natural, pos: last.pos + forward })
      }

      return {
        from,
        to,
        duration: natural,
        places,
        frames,
        basePlace,
        baseSteps,
      }
    }

    // ---- cost roll component ----

    function costRollNow() {
      const performance = globalThis.performance
      return typeof performance?.now === 'function' ? performance.now() : Date.now()
    }

    function costRollDuration(gap) {
      return Math.max(
        COST_ROLL_MIN_MS,
        Math.min(COST_ROLL_MAX_MS, Number.isFinite(gap) && gap > 0 ? gap : COST_ROLL_DEFAULT_INTERVAL_MS),
      )
    }

    function useCostReducedMotion() {
      const [reduced, setReduced] = React.useState(() => {
        try {
          return typeof globalThis.matchMedia === 'function'
            && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches === true
        } catch {
          return false
        }
      })
      React.useEffect(() => {
        if (typeof globalThis.matchMedia !== 'function') return undefined
        const media = globalThis.matchMedia('(prefers-reduced-motion: reduce)')
        const sync = () => setReduced(media.matches === true)
        sync()
        if (typeof media.addEventListener === 'function') {
          media.addEventListener('change', sync)
          return () => media.removeEventListener('change', sync)
        }
        if (typeof media.addListener === 'function') {
          media.addListener(sync)
          return () => media.removeListener(sync)
        }
        return undefined
      }, [])
      return reduced
    }

    function CostRollAmount({ value, currency, decimals = 4, active = false }) {
      const precise = Math.max(0, Math.min(8, Number.isFinite(decimals) ? Math.round(decimals) : 4))
      const numeric = typeof value === 'number' && Number.isFinite(value) && value >= 0
      const reduced = useCostReducedMotion()
      const roundedValue = numeric ? costRollQuantize(value, precise) : null
      const exactText = costText(numeric ? value : null, currency, precise)
      const tiny = numeric && value > 0 && value < 10 ** -precise / 2
      const engine = React.useRef(null)
      // Keep enough integer columns for anything already queued, not only for
      // the newest sample, so a width change cannot cut off a pending amount.
      // Width comes from the rounded display value: 99.99999 at four decimals
      // is shown as 100.0000 and needs a hundreds column.
      let widthValue = roundedValue ?? 0
      if (numeric && engine.current !== null) {
        const current = engine.current
        // Queued values may still carry the old precision after a settings
        // change, so round them before deciding how many integer columns are
        // needed.
        widthValue = Math.max(
          widthValue,
          costRollQuantize(current.displayed, precise),
          costRollQuantize(current.lastQueuedValue, precise),
        )
        if (current.segment !== null) widthValue = Math.max(widthValue, costRollQuantize(current.segment.to, precise))
        for (const item of current.queue) widthValue = Math.max(widthValue, costRollQuantize(item.to, precise))
      }
      const integerLength = numeric ? String(Math.max(0, Math.floor(widthValue))).length : 1
      const places = numeric ? costRollPlaces(precise, integerLength) : []
      const placesKey = `${precise}:${integerLength}`
      const nodesRef = React.useRef({})
      const frameRef = React.useRef(0)
      const loneTimerRef = React.useRef(0)
      const callbacksRef = React.useRef(null)
      if (callbacksRef.current === null) callbacksRef.current = new Map()

      function refFor(place) {
        const cache = callbacksRef.current
        let callback = cache.get(place)
        if (callback === undefined) {
          callback = (node) => {
            if (node === null || node === undefined) delete nodesRef.current[place]
            else nodesRef.current[place] = node
          }
          cache.set(place, callback)
        }
        return callback
      }

      function cancelFrame() {
        if (frameRef.current !== 0 && typeof globalThis.cancelAnimationFrame === 'function') {
          globalThis.cancelAnimationFrame(frameRef.current)
        }
        frameRef.current = 0
      }

      function apply(node, coordinate) {
        if (node === null || node === undefined) return
        // Remember the unwrapped coordinate so leading zero columns can be
        // collapsed without reading the clipped strip back out of the DOM.
        node.__costRollCoord = coordinate
        const strip = node.firstElementChild
        const cellHeight = node.clientHeight
        if (strip !== null && cellHeight > 0) {
          const wrapped = ((coordinate % 10) + 10) % 10
          strip.style.top = `${(-wrapped * cellHeight).toFixed(3)}px`
        }
      }

      function updateLeading(reset) {
        if (reset === true) {
          for (const place of places) {
            const node = nodesRef.current[place]
            if (node !== null && node !== undefined) node.__costRollRevealed = false
          }
        }
        let visibleHigher = false
        for (const place of places) {
          if (place < 0) continue
          const node = nodesRef.current[place]
          if (node === null || node === undefined) continue
          if (place === 0) {
            const wasHidden = node.style.display === 'none'
            if (node.style.display !== '') node.style.display = ''
            if (wasHidden) apply(node, Number.isFinite(node.__costRollCoord) ? node.__costRollCoord : 0)
            continue
          }
          const coordinate = Number.isFinite(node.__costRollCoord) ? node.__costRollCoord : 0
          const wrapped = ((coordinate % 10) + 10) % 10
          const digit = Math.floor(wrapped + 1e-9) % 10
          const moving = wrapped > 1e-6 && wrapped < 10 - 1e-6
          const lower = nodesRef.current[place - 1]
          const lowerCoordinate = lower !== null && lower !== undefined && Number.isFinite(lower.__costRollCoord)
            ? lower.__costRollCoord
            : 0
          const lowerDigit = Math.floor(((lowerCoordinate % 10) + 10) % 10 + 1e-9) % 10
          // Once a column has appeared in a segment it stays until the segment
          // ends: the carry must not make the amount look like it collapsed.
          // At rest only a genuinely significant digit is shown. During a
          // segment the next column is revealed one decade early so the carry
          // never makes the visible amount collapse.
          const show = node.__costRollRevealed === true
            || visibleHigher
            || digit !== 0
            || (reset !== true && (moving || lowerDigit === 9))
          const display = show ? '' : 'none'
          const wasHidden = node.style.display === 'none'
          if (node.style.display !== display) node.style.display = display
          if (show) {
            node.__costRollRevealed = true
            visibleHigher = true
            // A node hidden at rest has no measurable height, so its strip was
            // not positioned. Position it now that the column is visible.
            if (wasHidden) apply(node, coordinate)
          }
        }
      }

      function applyValue(amount) {
        for (const place of places) apply(nodesRef.current[place], costRollDigit(amount, place))
        updateLeading(true)
      }

      function applyPlan(plan, elapsed) {
        for (let index = 0; index < plan.places.length; index += 1) {
          const place = plan.places[index]
          // Plan positions are relative to the segment start; the wheel's
          // starting digit is the offset that turns a carry count into a
          // displayed digit.
          const start = costRollDigit(plan.from, place)
          apply(nodesRef.current[place], start + costRollSample(plan.frames[index], elapsed))
        }
        // A leading column appears as soon as the wheel below reaches 9, so
        // the carry is already on screen when the lower digits wrap.
        updateLeading(false)
      }

      function scheduleFrame() {
        if (frameRef.current !== 0 || typeof globalThis.requestAnimationFrame !== 'function') return
        frameRef.current = globalThis.requestAnimationFrame(tick)
      }

      function clearLoneTimer() {
        if (loneTimerRef.current !== 0) globalThis.clearTimeout(loneTimerRef.current)
        loneTimerRef.current = 0
      }

      // A lone confirmed increment is normally held back for the next sample
      // to supply a playback reserve. If that sample never arrives, start the
      // increment once its own real interval has elapsed; the amount is then
      // one beat late instead of frozen until the turn ends.
      function scheduleLoneTimer(state) {
        clearLoneTimer()
        if (state.segment !== null || state.finalizing || !state.active || state.queue.length !== 1) return
        const item = state.queue[0]
        const wait = Math.max(0, item.enqueuedAt + item.duration - costRollNow())
        loneTimerRef.current = globalThis.setTimeout(() => {
          loneTimerRef.current = 0
          const current = engine.current
          if (current !== state || current.segment !== null || current.finalizing || !current.active) return
          if (current.queue.length === 0) return
          const next = current.queue[0]
          if (costRollNow() + 1 < next.enqueuedAt + next.duration) {
            scheduleLoneTimer(current)
            return
          }
          startNext(current, true)
        }, wait)
      }

      function settleAt(state, amount) {
        cancelFrame()
        clearLoneTimer()
        state.segment = null
        state.queue = []
        state.finalizing = false
        state.finalTarget = null
        state.finalDeadline = 0
        state.displayed = amount
        state.lastQueuedValue = amount
        state.lastQueuedAt = costRollNow()
        applyValue(amount)
      }

      /**
       * Play the next queued increment. From idle a single increment is held
       * back: it is the one-beat delay, and the next sample supplies the
       * reserve that keeps playback continuous. Once a chain is running it is
       * drained even when only one increment is queued, because that
       * increment has already arrived and its target is confirmed.
       */
      function startNext(state, force) {
        if (state.segment !== null || state.finalizing || state.queue.length === 0) return false
        if (!force && state.queue.length < 2) return false
        clearLoneTimer()
        while (state.queue.length > 0) {
          const item = state.queue.shift()
          const from = costRollQuantize(Math.max(state.displayed, item.from), precise)
          const to = costRollQuantize(item.to, precise)
          if (!(to > from + 1e-12)) {
            state.displayed = Math.max(state.displayed, to)
            applyValue(state.displayed)
            continue
          }
          const plan = costRollBuildPlan(from, to, precise, integerLength, item.duration)
          if (plan === null) {
            state.displayed = to
            applyValue(to)
            continue
          }
          state.segment = {
            from,
            to,
            plan,
            startedAt: costRollNow(),
            duration: plan.duration,
            warp: null,
            final: false,
          }
          state.displayed = from
          applyPlan(plan, 0)
          scheduleFrame()
          return true
        }
        return false
      }

      function startFinalSegment(state, now) {
        const target = state.finalTarget
        const from = state.displayed
        if (!(target > from)) {
          settleAt(state, from)
          return false
        }
        const deadline = state.finalDeadline || now + COST_ROLL_FINAL_MS
        // Leave one frame of slack so the last carry still lands inside the
        // promised one second rather than one frame after it.
        const duration = Math.max(80, deadline - now - COST_ROLL_FINAL_GUARD_MS)
        const plan = costRollBuildPlan(from, target, precise, integerLength, duration)
        if (plan === null) {
          settleAt(state, target)
          return false
        }
        state.segment = {
          from,
          to: target,
          plan,
          startedAt: now,
          duration: plan.duration,
          warp: null,
          final: true,
        }
        state.displayed = from
        applyPlan(plan, 0)
        scheduleFrame()
        return true
      }

      function beginFinal(state, target, now) {
        clearLoneTimer()
        state.queue = []
        state.finalizing = true
        state.finalTarget = Math.max(target, state.finalTarget ?? 0, state.displayed)
        state.lastQueuedValue = Math.max(state.lastQueuedValue ?? 0, state.finalTarget)
        if (state.finalDeadline === 0) state.finalDeadline = now + COST_ROLL_FINAL_MS
        if (state.segment !== null) {
          if (state.segment.warp === null) {
            const elapsed = Math.min(state.segment.duration, Math.max(0, now - state.segment.startedAt))
            const finishIn = Math.max(30, Math.min(COST_ROLL_FAST_FINISH_MS, state.segment.duration - elapsed))
            state.segment.warp = { at: now, elapsed, finishIn }
          }
          scheduleFrame()
          return
        }
        if (state.finalTarget > state.displayed) startFinalSegment(state, now)
        else settleAt(state, state.displayed)
      }

      function finishFinal(state, now) {
        clearLoneTimer()
        state.queue = []
        state.finalizing = false
        state.finalTarget = null
        state.finalDeadline = 0
        state.lastQueuedValue = state.displayed
        state.lastQueuedAt = now
        applyValue(state.displayed)
      }

      function tick(now) {
        frameRef.current = 0
        const state = engine.current
        if (state === null) return
        const segment = state.segment
        if (segment !== null) {
          let elapsed = now - segment.startedAt
          if (segment.warp !== null) {
            const ratio = segment.warp.finishIn > 0 ? (now - segment.warp.at) / segment.warp.finishIn : 1
            elapsed = segment.warp.elapsed + (segment.duration - segment.warp.elapsed) * Math.min(1, Math.max(0, ratio))
          }
          if (elapsed >= segment.duration - 1e-6) {
            state.displayed = segment.to
            applyValue(segment.to)
            state.segment = null
            if (state.finalizing) {
              if (state.finalTarget > state.displayed) {
                startFinalSegment(state, now)
              } else {
                finishFinal(state, now)
              }
              return
            }
            if (state.queue.length > 0 && startNext(state, true)) return
            state.lastQueuedValue = Math.max(state.lastQueuedValue, state.displayed)
            if (!state.active) {
              const target = Math.max(state.lastQueuedValue, state.finalTarget ?? 0)
              if (target > state.displayed) {
                beginFinal(state, target, now)
                return
              }
            }
            return
          }
          applyPlan(segment.plan, Math.max(0, elapsed))
          scheduleFrame()
          return
        }
        if (state.finalizing) {
          if (state.finalTarget > state.displayed) startFinalSegment(state, now)
          else finishFinal(state, now)
          return
        }
        if (state.queue.length >= 2) {
          startNext(state, false)
          return
        }
        if (!state.active) {
          const target = Math.max(state.lastQueuedValue, state.finalTarget ?? 0)
          if (target > state.displayed) beginFinal(state, target, now)
        }
      }

      function createState(amount, now) {
        return {
          precision: precise,
          placesKey,
          displayed: amount,
          queue: [],
          lastQueuedValue: amount,
          lastQueuedAt: now,
          segment: null,
          finalizing: false,
          finalTarget: null,
          finalDeadline: 0,
          active,
          plain: false,
        }
      }

      function sync() {
        const now = costRollNow()
        const amount = numeric ? costRollQuantize(value, precise) : null
        let state = engine.current
        if (amount === null || tiny) {
          cancelFrame()
          if (state !== null) {
            clearLoneTimer()
            state.plain = true
            state.queue = []
            state.segment = null
            state.finalizing = false
          }
          return
        }
        if (state === null) {
          engine.current = createState(amount, now)
          applyValue(amount)
          return
        }
        if (state.plain) {
          cancelFrame()
          clearLoneTimer()
          state.plain = false
          state.queue = []
          state.segment = null
          state.finalizing = false
          state.finalTarget = null
          state.finalDeadline = 0
          state.displayed = amount
          state.lastQueuedValue = amount
          state.lastQueuedAt = now
          applyValue(amount)
          return
        }
        const activeChanged = state.active !== active
        state.active = active
        // A width/precision change remounts only the affected columns. Keep
        // the queue and continue from the current segment's end instead of
        // throwing away confirmed samples; this is also what keeps the
        // change from flashing a half-rolled digit.
        let forceStart = false
        if (state.precision !== precise || state.placesKey !== placesKey) {
          forceStart = state.segment !== null
          clearLoneTimer()
          const forward = state.segment !== null ? state.segment.to : state.displayed
          cancelFrame()
          state.precision = precise
          state.placesKey = placesKey
          state.segment = null
          state.displayed = costRollQuantize(Math.max(state.displayed, forward), precise)
          state.finalizing = false
          state.finalTarget = null
          state.finalDeadline = 0
          applyValue(state.displayed)
        }
        if (reduced) {
          settleAt(state, Math.max(amount, state.displayed, state.lastQueuedValue ?? 0))
          return
        }
        if (!active) {
          if (activeChanged) state.finalDeadline = 0
          const target = Math.max(
            amount,
            state.lastQueuedValue,
            state.finalTarget ?? 0,
            state.displayed,
            state.segment !== null ? state.segment.to : 0,
          )
          if (target > state.displayed) beginFinal(state, target, now)
          else if (state.segment === null) {
            state.finalizing = false
            state.queue = []
            applyValue(state.displayed)
          }
          return
        }
        state.finalizing = false
        state.finalTarget = null
        state.finalDeadline = 0
        if (amount > state.lastQueuedValue) {
          const duration = costRollDuration(now - state.lastQueuedAt)
          state.queue.push({ from: state.lastQueuedValue, to: amount, duration, enqueuedAt: now })
          state.lastQueuedValue = amount
          state.lastQueuedAt = now
        }
        if (!startNext(state, forceStart)) scheduleLoneTimer(state)
      }

      React.useLayoutEffect(() => {
        sync()
      }, [value, active, numeric, tiny, reduced, precise, integerLength])

      React.useEffect(() => () => {
        cancelFrame()
        clearLoneTimer()
      }, [])

      if (!numeric || tiny) return h('span', { className: 'dsc-amount' }, exactText)

      const prefix = `${approximateCurrency(currency) ? '\u2248' : ''}${COST_SYMBOLS[currency] ?? ''}`
      const nodeFor = (place) => h(
        'span',
        {
          key: `place:${place}`,
          className: 'dsc-roll-digit',
          'data-place': String(place),
          ref: refFor(place),
        },
        h('span', { className: 'dsc-roll-strip' },
          Array.from({ length: 21 }, (_, digit) => h(
            'span', { key: digit, className: 'dsc-roll-cell' }, String(digit % 10),
          ))),
      )
      const visual = []
      if (prefix !== '') visual.push(h('span', { key: 'prefix', className: 'dsc-roll-fixed' }, prefix))
      for (const place of places) if (place >= 0) visual.push(nodeFor(place))
      if (precise > 0) visual.push(h('span', { key: 'point', className: 'dsc-roll-sep' }, '.'))
      for (const place of places) if (place < 0) visual.push(nodeFor(place))
      return h(
        'span',
        { className: 'dsc-amount dsc-roll-amount' },
        h('span', { className: 'dsc-sr-only', key: 'sr' }, exactText),
        h('span', { className: 'dsc-roll-visual', key: 'visual', 'aria-hidden': 'true', dir: 'ltr' }, visual),
      )
    }
