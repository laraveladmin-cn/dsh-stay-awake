// Animated composer-dock cost amount.
//
// The amount always shows every configured decimal. When a turn is holding the
// machine awake, each wheel turns by the value delta in its own decimal place,
// and the animation follows the host sample cadence with almost no dead time
// between samples. If the host stops sending samples the wheels settle on the
// last exact amount; when the hold ends every wheel snaps to whole digits.

    const COST_ROLL_MIN_MS = 160
    const COST_ROLL_MAX_MS = 4000
    const COST_ROLL_DEFAULT_INTERVAL_MS = 600
    const COST_ROLL_FINAL_MS = 1000


    // A decimal wheel advances one cell for every whole unit of the value in
    // its own place. A +100 change therefore turns the units wheel 10 full
    // revolutions, the tens wheel 1 revolution and the hundreds wheel 1 cell.
    function costRollSteps(deltaValue, place) {
      if (!(deltaValue > 0)) return 0
      const raw = deltaValue / 10 ** place
      return raw >= 1 ? Math.floor(raw) : 0
    }

    // Limit a large value jump to the wheels that its magnitude actually
    // reaches. A +100 jump must not first spin the four decimal wheels in
    // millions of steps; it should act on units, tens and hundreds only.
    function costRollInRange(deltaValue, place) {
      if (!(deltaValue > 0)) return false
      const highest = Math.floor(Math.log10(deltaValue))
      return highest >= 0 ? place >= 0 && place <= highest : place <= highest
    }

    // A carry wheel moves one cell only when the lower wheel completes a
    // full ten-cell revolution. Frames are piecewise-linear keyframes; the
    // wheel holds between carries and rolls one cell after each trigger.
    function costRollCarryFrames(start, steps, interval, moveDuration, offset) {
      const frames = [{ t: 0, pos: start }]
      for (let index = 1; index <= steps; index += 1) {
        const trigger = offset + index * interval
        frames.push({ t: trigger, pos: start + index - 1 })
        frames.push({ t: trigger + moveDuration, pos: start + index })
      }
      return frames
    }

    function costRollSample(frames, elapsed) {
      if (elapsed <= 0) return frames[0].pos
      for (let index = 1; index < frames.length; index += 1) {
        const current = frames[index]
        if (elapsed > current.t) continue
        const previous = frames[index - 1]
        if (current.t <= previous.t) return current.pos
        return previous.pos + (current.pos - previous.pos) * ((elapsed - previous.t) / (current.t - previous.t))
      }
      return frames[frames.length - 1].pos
    }

    function costRollNow() {
      const performance = globalThis.performance
      return typeof performance?.now === 'function' ? performance.now() : Date.now()
    }

    function useCostReducedMotion() {
      const [reduced, setReduced] = React.useState(false)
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
      const text = numeric ? value.toFixed(precise) : ''
      const integerLength = numeric ? text.split('.')[0].length : 1
      const exactText = costText(numeric ? value : null, currency, precise)
      const [shape, setShape] = React.useState(() => ({ precision: precise, integerLength }))
      const rootRef = React.useRef(null)
      const nodesRef = React.useRef([])
      const statesRef = React.useRef([])
      const frameRef = React.useRef(0)
      const lastValueRef = React.useRef(null)
      const displayedTargetRef = React.useRef(null)
      const sampleHistoryRef = React.useRef([])

      React.useEffect(() => {
        if (shape.precision !== precise || shape.integerLength !== integerLength) {
          setShape({ precision: precise, integerLength })
        }
      }, [shape.precision, shape.integerLength, precise, integerLength])

      function digitPlaces(precision, length) {
        const places = []
        for (let index = 0; index < length; index += 1) places.push(length - 1 - index)
        for (let index = 0; index < precision; index += 1) places.push(-(index + 1))
        return places
      }

      function currentDigits(precision, length, atValue = value) {
        if (typeof atValue !== 'number' || !Number.isFinite(atValue)) return []
        const fixed = atValue.toFixed(precision)
        const digits = fixed.split('.').join('')
        const places = digitPlaces(precision, length)
        return places.map((place) => Number(digits[place >= 0 ? length - 1 - place : length - place - 1]) || 0)
      }

      function sampleDuration(gap) {
        return Math.max(
          COST_ROLL_MIN_MS,
          Math.min(COST_ROLL_MAX_MS, Number.isFinite(gap) && gap > 0 ? gap : COST_ROLL_DEFAULT_INTERVAL_MS),
        )
      }

      function apply(node, coordinate) {
        if (node === null || node === undefined) return
        const strip = node.firstElementChild
        const cellHeight = node.clientHeight
        if (strip !== null && cellHeight > 0) {
          // A wheel may need many turns for a large value delta (for example
          // +100 turns the units wheel ten times). The strip has eleven cells
          // (0-9 and a wrap back to 0), so wrapping the coordinate keeps the
          // visible glyph seamless while the reel keeps spinning.
          const wrapped = ((coordinate % 10) + 10) % 10
          strip.style.top = `${(-wrapped * cellHeight).toFixed(3)}px`
        }
      }

      function cancelFrame() {
        if (frameRef.current !== 0 && typeof globalThis.cancelAnimationFrame === 'function') {
          globalThis.cancelAnimationFrame(frameRef.current)
        }
        frameRef.current = 0
      }

      function scheduleFrame() {
        if (frameRef.current !== 0 || typeof globalThis.requestAnimationFrame !== 'function') return
        frameRef.current = globalThis.requestAnimationFrame(function costRollFrame(now) {
          frameRef.current = 0
          let pending = false
          const states = statesRef.current
          const nodes = nodesRef.current
          for (let index = 0; index < states.length; index += 1) {
            const state = states[index]
            if (state?.anim === null || state?.anim === undefined) continue
            const elapsed = now - state.anim.started
            const frames = state.anim.frames
            const end = frames[frames.length - 1].t
            if (elapsed >= end) {
              state.current = state.anim.target
              state.anim = null
              apply(nodes[index], state.current)
              continue
            }
            pending = true
            state.current = costRollSample(frames, elapsed)
            apply(nodes[index], state.current)
          }
          if (pending) scheduleFrame()
        })
      }

      function digitPosition(state, now) {
        if (state.anim === null || state.anim === undefined) return state.current
        return costRollSample(state.anim.frames, now - state.anim.started)
      }

      function settleAt(targetValue) {
        cancelFrame()
        const digits = currentDigits(shape.precision, shape.integerLength, targetValue)
        statesRef.current = digits.map((digit) => ({ current: digit, anim: null }))
        displayedTargetRef.current = targetValue
        sampleHistoryRef.current = []
        for (let index = 0; index < nodesRef.current.length; index += 1) {
          apply(nodesRef.current[index], digits[index] ?? 0)
        }
      }

      function settleDigits() {
        settleAt(value)
      }

      function animateTo(targetValue, duration, final) {
        const digits = currentDigits(shape.precision, shape.integerLength, targetValue)
        if (digits.length === 0) return
        const places = digitPlaces(shape.precision, shape.integerLength)
        const states = statesRef.current
        const nodes = nodesRef.current
        const now = costRollNow()
        const base = displayedTargetRef.current
        const targetDelta = typeof base === 'number' && Number.isFinite(base) ? targetValue - base : 0
        if (!(targetDelta > 0)) {
          // Cost is monotonic while work runs. Never animate (or snap) a
          // wheel backwards just because a later sample is numerically lower
          // than the already displayed target.
          if (Math.abs(targetDelta) < 1e-12) settleAt(targetValue)
          return
        }
        const ordered = []
        for (let index = 0; index < digits.length; index += 1) {
          const target = digits[index]
          let state = states[index]
          if (state === undefined || state === null || !Number.isFinite(state.current)) {
            state = { current: target, anim: null }
            states[index] = state
            apply(nodes[index], target)
            continue
          }
          const rendered = digitPosition(state, now)
          const from = ((rendered % 10) + 10) % 10
          const fromDigit = Math.floor(from) % 10
          let steps = costRollSteps(targetDelta, places[index])
          if (steps === 0 && target !== fromDigit) steps = 1
          if (steps === 0) {
            if (state.anim !== null && state.anim !== undefined) {
              // Let an earlier stage finish; it already has the right target.
              continue
            }
            state.current = target
            apply(nodes[index], target)
            continue
          }
          if (!costRollInRange(targetDelta, places[index]) && target === fromDigit) {
            // A large jump leaves lower decimal wheels visually unscaled.
            state.current = target
            state.anim = null
            apply(nodes[index], target)
            continue
          }
          ordered.push({ index, place: places[index], target, from, steps })
        }
        ordered.sort((left, right) => left.place - right.place)
        const basePlan = ordered[0]
        const baseCell = duration / basePlan.steps
        const schedules = new Map()
        schedules.set(basePlan.index, [
          { t: 0, pos: basePlan.from },
          { t: duration, pos: basePlan.from + basePlan.steps },
        ])
        let interval = 10 * baseCell
        let offset = 0
        for (let level = 1; level < ordered.length; level += 1) {
          const plan = ordered[level]
          const moveDuration = Math.max(1, Math.min(80, interval * 0.25))
          schedules.set(plan.index, costRollCarryFrames(plan.from, plan.steps, interval, moveDuration, offset))
          offset += moveDuration
          interval *= 10
        }
        let total = 0
        for (const frames of schedules.values()) {
          total = Math.max(total, frames[frames.length - 1].t)
        }
        // Keep the final catch-up within the promised one second even when the
        // last carry needs a short tail.
        if (final && total > COST_ROLL_FINAL_MS) {
          const scale = COST_ROLL_FINAL_MS / total
          for (const frames of schedules.values()) {
            for (const frame of frames) frame.t *= scale
          }
        }
        for (const plan of ordered) {
          const state = states[plan.index]
          state.current = plan.from
          state.anim = { frames: schedules.get(plan.index), started: now, target: plan.target }
          apply(nodes[plan.index], plan.from)
        }
        displayedTargetRef.current = targetValue
        if (ordered.length > 0) scheduleFrame()
      }

      React.useLayoutEffect(() => {
        cancelFrame()
        const hasHistory = sampleHistoryRef.current.length > 0
        // A precision/integer-width change remounts the digit nodes. Keep the
        // delayed playback cursor; only a fresh mount starts from the newest
        // known value.
        const base = hasHistory && Number.isFinite(displayedTargetRef.current)
          ? displayedTargetRef.current
          : value
        const digits = currentDigits(shape.precision, shape.integerLength, base)
        statesRef.current = digits.map((digit) => ({ current: digit, anim: null }))
        displayedTargetRef.current = base
        if (!hasHistory) {
          lastValueRef.current = value
          sampleHistoryRef.current = []
        }
        for (let index = 0; index < nodesRef.current.length; index += 1) {
          apply(nodesRef.current[index], digits[index] ?? 0)
        }
      }, [shape.precision, shape.integerLength])

      React.useEffect(() => {
        if (!numeric || reduced) {
          settleDigits()
          return
        }
        const now = costRollNow()
        if (active !== true) {
          const target = Number.isFinite(displayedTargetRef.current) ? displayedTargetRef.current : value
          if (value > target + 1e-12) {
            animateTo(value, COST_ROLL_FINAL_MS, true)
            sampleHistoryRef.current = []
          } else if (Math.abs(value - target) <= 1e-12) {
            settleDigits()
          }
          return
        }
        const history = sampleHistoryRef.current
        if (history.length === 0) {
          history.push({ value, at: now })
          lastValueRef.current = value
          displayedTargetRef.current = value
          return
        }
        if (lastValueRef.current === value) return
        history.push({ value, at: now })
        if (history.length > 8) history.splice(0, history.length - 8)
        lastValueRef.current = value
        if (history.length < 3) return
        const targetSample = history[history.length - 2]
        const previousSample = history[history.length - 3]
        animateTo(targetSample.value, sampleDuration(targetSample.at - previousSample.at), false)
      }, [value, active, numeric, reduced, shape.precision, shape.integerLength])

      React.useEffect(() => () => {
        cancelFrame()
        statesRef.current = []
      }, [])

      const tiny = numeric && value > 0 && value < 10 ** -precise / 2
      if (!numeric || tiny) return h('span', { className: 'dsc-amount' }, exactText)
      if (shape.precision !== precise || shape.integerLength !== integerLength) {
        return h('span', { className: 'dsc-amount' }, exactText)
      }

      const prefix = `${approximateCurrency(currency) ? '\u2248' : ''}${COST_SYMBOLS[currency] ?? ''}`
      const places = digitPlaces(shape.precision, shape.integerLength)
      const digitNodes = places.map((place, index) => h(
        'span',
        {
          key: `d${index}`,
          className: 'dsc-roll-digit',
          'data-place': String(place),
          ref: (node) => { nodesRef.current[index] = node },
        },
        h('span', { className: 'dsc-roll-strip' },
          Array.from({ length: 21 }, (_, digit) => h(
            'span', { key: digit, className: 'dsc-roll-cell' }, String(digit % 10),
          ))),
      ))
      const visual = []
      if (prefix !== '') visual.push(h('span', { key: 'prefix', className: 'dsc-roll-fixed' }, prefix))
      visual.push(...digitNodes.slice(0, shape.integerLength))
      if (shape.precision > 0) visual.push(h('span', { key: 'point', className: 'dsc-roll-sep' }, '.'))
      visual.push(...digitNodes.slice(shape.integerLength))
      return h(
        'span',
        { className: 'dsc-amount dsc-roll-amount', ref: rootRef },
        h('span', { className: 'dsc-sr-only', key: 'sr' }, exactText),
        h('span', { className: 'dsc-roll-visual', key: 'visual', 'aria-hidden': 'true', dir: 'ltr' }, visual),
      )
    }
