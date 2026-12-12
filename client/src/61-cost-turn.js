// Per-turn and per-message cost affordances.
    function CostTurnTail({ turn, seq, sessionId, useProjection, store, t }) {
      const snapshot = useStore(store)
      const setting = costSetting(store)
      const view = useProjection(COST_KEY)
      const tipHover = useCostTipHover()
      const [dialog, setDialog] = React.useState(null)
      const triggerRef = React.useRef(null)
      const turnNumber = typeof turn === 'number' ? turn : Number(turn?.turn ?? NaN)
      if (!setting.active || !Number.isSafeInteger(turnNumber) || view === null || view === undefined) return null
      const summary = turnSummaryFor(view, turnNumber)
      if (summary === null || !costHasUsage(summary)) return null
      // Turns with an inline amount in the host action row render there instead
      // (CostMessageAction). The inline component registers its turn so this
      // fallback line disappears even when the host wire predates messageId.
      if (typeof summary.messageId === 'string' && summary.messageId !== '') return null
      const inlineTurns = snapshot.inlineCostTurns
      if (inlineTurns instanceof Set && inlineTurns.has(turnNumber)) return null
      const currency = setting.currency
      const amount = costAmountText(summary.cost ?? summary, currency, setting.decimals)
      const converted = summary.converted?.[currency.toLowerCase()] === true
      const rows = turnCostRows(t, summary, setting)
      // A finished turn's figure is final, so the animation never chases: it
      // renders at its value with `active: false`.
      const amountNodes = costAmountNodes(summary, setting, t, h, summary.cost ?? summary, false)
      return h(React.Fragment, null,
        h('span', { className: 'dsc-root dsc-turn', dir: 'auto' },
          h('button', {
            type: 'button',
            ref: triggerRef,
            className: 'dsc-trigger',
            'aria-haspopup': 'dialog',
            'aria-expanded': dialog !== null,
            'data-dsc-trigger': 'true',
            onMouseEnter: (event) => { markCostAnchor(event.currentTarget); tipHover.show(event) },
            onMouseLeave: tipHover.scheduleClose,
            onClick: (event) => {
              markCostAnchor(event.currentTarget)
              triggerRef.current = event.currentTarget
              // Resolve the rect before setState: React may run the updater
              // during a later render, when event.currentTarget is already null.
              const rect = costTriggerRect(event)
              setDialog((current) => (current === null ? rect : null))
            },
          },
          // Unit-aware: `63-cost-units.js` decides between credits, money and
          // the mixed pair, and puts the 免 label in front of the MONEY only.
          // Computed once: two calls would mount two independent animation
          // instances and run the smooth-chase state machine twice.
          ...amountNodes),
          summary.subCost !== undefined && summary.subCost?.cny > 0 ? h('span', { className: 'dsc-badge' }, t('cost.withSub')) : null),
        tipHover.tip !== null && dialog === null ? h(CostTip, { rows, rect: tipHover.tip, t, onMouseEnter: tipHover.cancel, onMouseLeave: tipHover.scheduleClose }) : null,
        dialog !== null ? h(CostDetails, { turn: turnNumber, sessionId, view, t, setting, currency, decimals: setting.decimals, status: snapshot.status, rect: dialog, anchorElement: triggerRef.current, onClose: () => setDialog(null) }) : null)
    }

    /**
     * Per-turn amount shown in the host's message action row. The host opens
     * `conversation.chat.assistant-actions` for the closing assistant message,
     * so its `messageId` resolves the turn through the projection wire; the
     * trigger then lives directly after the "usage" element in that row.
     */
    function CostMessageAction({ messageId, sessionId, useProjection, store, t }) {
      const snapshot = useStore(store)
      const setting = costSetting(store)
      const view = useProjection(COST_KEY)
      const tipHover = useCostTipHover()
      const [dialog, setDialog] = React.useState(null)
      const placeholderRef = React.useRef(null)
      const triggerRef = React.useRef(null)
      const [hostSlot, setHostSlot] = React.useState(null)
      const [inlineFallback, setInlineFallback] = React.useState(false)
      const [domTurn, setDomTurn] = React.useState(null)
      // The host usage button is the row's dialog trigger; aligning our card to
      // its rect (not to the bare ¥ text) keeps both dialogs on one baseline.
      const [rowAnchor, setRowAnchor] = React.useState(null)
      React.useLayoutEffect(() => {
        const placeholder = placeholderRef.current
        if (placeholder === null || typeof document === 'undefined') return undefined
        // The usage trigger is the only dialog button in the action row; custom
        // performance-usage modes may omit it, so fall back to the slot's own
        // position in the icon cluster instead of dropping the amount.
        const row = placeholder.parentElement
        // The host marks the enclosing turn wrapper with data-turn-tail. This
        // boundary is load-bearing: a turn whose footer omits the usage trigger
        // used to keep walking ancestors and find the *next* turn's usage, so
        // several historical amounts piled into the newest action row.
        const turnRoot = typeof placeholder.closest === 'function' ? placeholder.closest('[data-turn-tail]') : null
        // Resolve the turn from the wrapper when the wire has no messageId yet
        // (older host code).
        let resolvedTurn = null
        try {
          const parsed = turnRoot === null ? NaN : Number(turnRoot.getAttribute('data-turn-tail'))
          if (Number.isSafeInteger(parsed)) resolvedTurn = parsed
        } catch {
          resolvedTurn = null
        }
        setDomTurn(resolvedTurn)
        // Walk up to this turn's action row and find the trailing group holding
        // the usage trigger (a dialog button) plus the timestamp. Some host
        // builds may wrap slot children, so resolve by structure rather than by
        // one fixed parent. Never leave the turn wrapper: when the host omits
        // the usage trigger (custom performance-usage modes) keep the amount in
        // the icon cluster instead of borrowing another turn's footer.
        const boundary = turnRoot === null ? row : turnRoot
        let endInfo = null
        let usage = null
        for (let node = row; node !== null; node = node.parentElement) {
          const last = node.lastElementChild
          const candidate = last === null ? null : last.querySelector('button[aria-haspopup="dialog"]')
          if (candidate !== null) {
            endInfo = last
            usage = candidate
            break
          }
          if (node === boundary) break
        }
        if (endInfo === null || usage === null) {
          setInlineFallback(true)
          return undefined
        }
        // A hot-reloaded bundle can leave an unreferenced slot behind in the
        // same footer; remove it before mounting this instance's trigger so one
        // action row always shows exactly one amount.
        const stale = endInfo.querySelectorAll('.dsc-inline-slot')
        for (const old of Array.from(stale)) old.remove()
        const slot = document.createElement('span')
        slot.className = 'dsc-inline-slot'
        usage.after(slot)
        setHostSlot(slot)
        setRowAnchor(usage)
        setInlineFallback(false)
        return () => {
          if (slot.parentNode !== null) slot.parentNode.removeChild(slot)
        }
      }, [messageId])
      const entry = view !== null && view !== undefined && Array.isArray(view.turns)
        ? view.turns.find((item) => item.messageId === messageId)
        : undefined
      const turnNumber = entry !== undefined ? entry.turn : Number.isSafeInteger(domTurn) ? domTurn : NaN
      // Claim the turn for the action row so the turn-tail fallback line hides
      // in the same paint (a passive effect would flash the old line once).
      React.useLayoutEffect(() => {
        if (!Number.isSafeInteger(turnNumber) || !setting.active) return undefined
        const claim = () => {
          const current = store.get().inlineCostTurns
          const next = new Set(current instanceof Set ? current : [])
          next.add(turnNumber)
          return next
        }
        store.set({ inlineCostTurns: claim() })
        return () => {
          const current = store.get().inlineCostTurns
          const next = new Set(current instanceof Set ? current : [])
          next.delete(turnNumber)
          store.set({ inlineCostTurns: next })
        }
      }, [turnNumber, setting.enabled])
      const summary = Number.isSafeInteger(turnNumber) ? turnSummaryFor(view, turnNumber) : null
      const placeholder = h('span', { key: 'placeholder', ref: placeholderRef, style: { display: 'none' } })
      // A turn the host stopped before it billed anything has no amount to
      // anchor next to the usage display; the hidden placeholder keeps the
      // slot mount stable without claiming a row.
      if (!setting.active || !Number.isSafeInteger(turnNumber) || summary === null || !costHasUsage(summary)) return placeholder
      const currency = setting.currency
      const amount = costAmountText(summary.cost ?? summary, currency, setting.decimals)
      const converted = summary.converted?.[currency.toLowerCase()] === true
      const rows = turnCostRows(t, summary, setting)
      // Same as the turn-tail fallback: the figure is final, so no chasing.
      const amountNodes = costAmountNodes(summary, setting, t, h, summary.cost ?? summary, false)
      const dialogRect = (event) => {
        const base = costTriggerRect(event)
        if (rowAnchor === null || typeof rowAnchor.getBoundingClientRect !== 'function' || rowAnchor.isConnected === false) return base
        try {
          const rect = rowAnchor.getBoundingClientRect()
          return { left: base.left, top: rect.top, bottom: rect.bottom }
        } catch {
          return base
        }
      }
      const trigger = h('button', {
        type: 'button',
        ref: triggerRef,
        className: 'dsc-action',
        dir: 'auto',
        title: t('cost.turnDetail'),
        'aria-haspopup': 'dialog',
        'aria-expanded': dialog !== null,
        'data-dsc-trigger': 'true',
        onMouseEnter: (event) => tipHover.show(event),
        onMouseLeave: tipHover.scheduleClose,
        onClick: (event) => {
          triggerRef.current = event.currentTarget
          const rect = dialogRect(event)
          setDialog((current) => (current === null ? rect : null))
        },
      },
      // Unit-aware, exactly like the turn-tail fallback: on a real session the
      // host supplies `messageId`, which makes CostTurnTail return null and THIS
      // inline action row the one the user actually sees. Leaving it money-only
      // meant credits never appeared next to the usage display.
      ...amountNodes)
      return h(React.Fragment, null,
        placeholder,
        hostSlot !== null ? portalTo(trigger, hostSlot) : inlineFallback ? trigger : null,
        tipHover.tip !== null && dialog === null ? h(CostTip, { rows, rect: tipHover.tip, t, onMouseEnter: tipHover.cancel, onMouseLeave: tipHover.scheduleClose }) : null,
        dialog !== null ? h(CostDetails, { turn: turnNumber, sessionId, view, t, setting, currency, decimals: setting.decimals, status: snapshot.status, rect: dialog, anchorElement: triggerRef.current, onClose: () => setDialog(null) }) : null)
    }
