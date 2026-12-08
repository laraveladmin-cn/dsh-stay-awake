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
    const COST_ROLL_DURATION_RATIO = 0.98


    // A decimal wheel advances one cell for every whole unit of the value in
    // its own place. A +100 change therefore turns the units wheel 10 full
    // revolutions, the tens wheel 1 revolution and the hundreds wheel 1 cell.
    function costRollSteps(deltaValue, place) {
      if (!(deltaValue > 0)) return 0
      const raw = deltaValue / 10 ** place
      return raw >= 1 ? Math.round(raw) : 0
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
      const lastTickAtRef = React.useRef(0)
      const lastValueRef = React.useRef(null)
      const intervalRef = React.useRef(COST_ROLL_DEFAULT_INTERVAL_MS)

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

      function currentDigits(precision, length) {
        if (!numeric) return []
        const fixed = value.toFixed(precision)
        const digits = fixed.split('.').join('')
        const places = digitPlaces(precision, length)
        return places.map((place) => Number(digits[place >= 0 ? length - 1 - place : length - place - 1]) || 0)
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
            const progress = elapsed <= 0 ? 0 : Math.min(1, elapsed / state.anim.duration)
            const eased = 1 - (1 - progress) ** 3
            if (progress >= 1) {
              state.current = state.anim.target
              state.anim = null
              apply(nodes[index], state.current)
              continue
            }
            pending = true
            apply(nodes[index], state.anim.from + state.anim.delta * eased)
          }
          if (pending) scheduleFrame()
        })
      }

      function digitPosition(state, now) {
        if (state.anim === null || state.anim === undefined) return state.current
        const elapsed = now - state.anim.started
        if (elapsed <= 0) return state.anim.from
        const progress = Math.min(1, elapsed / state.anim.duration)
        const eased = 1 - (1 - progress) ** 3
        return state.anim.from + state.anim.delta * eased
      }

      function syncDigits(animate) {
        const digits = currentDigits(shape.precision, shape.integerLength)
        if (digits.length === 0) return
        const states = statesRef.current
        const nodes = nodesRef.current
        const places = digitPlaces(shape.precision, shape.integerLength)
        const now = costRollNow()
        const previousValue = lastValueRef.current
        const valueDelta = previousValue === null ? 0 : value - previousValue
        if (valueDelta !== 0) {
          const previous = lastTickAtRef.current
          if (previous > 0) {
            const gap = now - previous
            if (gap >= 80 && gap <= 5000) intervalRef.current = gap
          }
          lastTickAtRef.current = now
          lastValueRef.current = value
        }
        if (!animate || !(valueDelta > 0)) {
          cancelFrame()
          for (let index = 0; index < digits.length; index += 1) {
            const state = states[index]
            if (state === undefined || state === null) continue
            state.current = digits[index]
            state.anim = null
            apply(nodes[index], digits[index])
          }
          return
        }
        const duration = Math.max(
          COST_ROLL_MIN_MS,
          Math.min(COST_ROLL_MAX_MS, intervalRef.current * COST_ROLL_DURATION_RATIO),
        )
        let changed = false
        for (let index = 0; index < digits.length; index += 1) {
          const target = digits[index]
          let state = states[index]
          if (state === undefined || state === null || !Number.isFinite(state.current)) {
            state = { current: target, anim: null }
            states[index] = state
            apply(nodes[index], target)
            continue
          }
          const place = places[index]
          const rendered = digitPosition(state, now)
          const from = ((rendered % 10) + 10) % 10
          const fromDigit = Math.floor(from) % 10
          let steps = costRollSteps(valueDelta, place)
          if (steps === 0 && target !== fromDigit) steps = 1
          if (steps === 0) {
            // A sub-precision change does not move this wheel. Keep a roll
            // that is already in flight, otherwise settle it exactly.
            if (state.anim !== null && state.anim !== undefined) continue
            state.current = target
            apply(nodes[index], target)
            continue
          }
          // The wheel turns by the same number of whole steps as the value
          // changed in this decimal place: +100 moves the units wheel ten
          // full turns, the tens wheel one turn, and the hundreds wheel one
          // step. The animation duration is shared, so a lower wheel also
          // visibly spins faster than a higher one.
          state.current = from
          state.anim = { from, delta: steps, target, started: now, duration }
          changed = true
          apply(nodes[index], from)
        }
        if (changed) scheduleFrame()
      }

      React.useLayoutEffect(() => {
        cancelFrame()
        const digits = currentDigits(shape.precision, shape.integerLength)
        statesRef.current = digits.map((digit) => ({ current: digit, anim: null }))
        lastTickAtRef.current = costRollNow()
        lastValueRef.current = value
        for (let index = 0; index < nodesRef.current.length; index += 1) {
          apply(nodesRef.current[index], digits[index] ?? 0)
        }
      }, [shape.precision, shape.integerLength])

      function settleDigits() {
        cancelFrame()
        const digits = currentDigits(shape.precision, shape.integerLength)
        statesRef.current = digits.map((digit) => ({ current: digit, anim: null }))
        lastTickAtRef.current = costRollNow()
        lastValueRef.current = value
        for (let index = 0; index < nodesRef.current.length; index += 1) {
          apply(nodesRef.current[index], digits[index] ?? 0)
        }
      }

      React.useEffect(() => {
        if (!numeric || active !== true || reduced) {
          settleDigits()
          return undefined
        }
        syncDigits(true)
        return undefined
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
