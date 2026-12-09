// Pure gear-plan and shared motion helpers for the cost amount.
//
// This module is concatenated before the rolling odometer and the smooth
// chase, so both modes use the same clock and reduced-motion detection.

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

    // ---- shared clock and reduced-motion hook ----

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

