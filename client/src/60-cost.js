// Cost formatting, layout and detail widgets.
    const COST_KEY = 'stayAwakeCost'
    const COST_ANIMATIONS = ['smooth', 'roll', 'none']
    const COST_ANIMATION_DEFAULT = 'smooth'
    const COST_CURRENCY_CODES = ['CNY', 'TWD', 'HKD', 'USD', 'EUR', 'GBP', 'JPY', 'KRW', 'INR', 'IDR', 'THB', 'VND', 'RUB', 'TRY', 'PLN', 'SAR', 'AED', 'BRL']
    const COST_SYMBOLS = {
      CNY: '\u00a5', TWD: 'NT$', HKD: 'HK$', USD: '$', EUR: '\u20ac', GBP: '\u00a3',
      JPY: '\u00a5', KRW: '\u20a9', INR: '\u20b9', IDR: 'Rp', THB: '\u0e3f', VND: '\u20ab',
      RUB: '\u20bd', TRY: '\u20ba', PLN: 'z\u0142', SAR: 'SR', AED: '\u062f.\u0625', BRL: 'R$',
    }
    // Display currency defaults per shipped UI language (see lib/cost/currencies.js).
    const COST_LANGUAGE_CURRENCY = {
      zh: 'CNY', 'zh-Hant': 'TWD', en: 'USD', ar: 'SAR', de: 'EUR', es: 'EUR', fr: 'EUR',
      hi: 'INR', id: 'IDR', it: 'EUR', ja: 'JPY', ko: 'KRW', nl: 'EUR', pl: 'PLN',
      pt: 'EUR', ru: 'RUB', th: 'THB', tr: 'TRY', vi: 'VND',
    }
    // Set by costSetting() on every render: CNY/USD come straight from the wire,
    // other currencies are converted with the latest public FX rates and shown
    // with a leading "≈".
    let activeDisplayFx = null

    function formatCost(value, currency, decimals = 4) {
      const symbol = COST_SYMBOLS[currency] ?? ''
      if (typeof value !== 'number' || !Number.isFinite(value)) return '\u2014'
      const digits = Math.max(0, Math.min(8, Number.isFinite(decimals) ? Math.round(decimals) : 4))
      if (value > 0 && value < 10 ** -digits / 2) return `<${symbol}${(10 ** -digits).toFixed(digits)}`
      return `${symbol}${value.toFixed(digits)}`
    }

    function displayFx(currency) {
      if (activeDisplayFx === null || activeDisplayFx.currency !== currency) return null
      if (currency === 'CNY' || currency === 'USD') return null
      const rate = activeDisplayFx.rates?.[currency]
      const usdPerCny = activeDisplayFx.usdPerCny
      if (!Number.isFinite(rate) || rate <= 0 || !Number.isFinite(usdPerCny)) return null
      return { rate, usdPerCny }
    }

    function approximateCurrency(currency) {
      return displayFx(currency) !== null
    }

    function costValue(row, currency) {
      if (row === null || row === undefined) return null
      if (currency === 'CNY' || currency === 'USD') {
        const value = row[currency === 'USD' ? 'usd' : 'cny']
        return typeof value === 'number' && Number.isFinite(value) ? value : null
      }
      const fx = displayFx(currency)
      if (fx === null) return null
      if (typeof row.cny === 'number' && Number.isFinite(row.cny)) return (row.cny * fx.usdPerCny) / fx.rate
      if (typeof row.usd === 'number' && Number.isFinite(row.usd)) return row.usd / fx.rate
      return null
    }

    function costText(value, currency, decimals) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '\u2014'
      return `${approximateCurrency(currency) ? '\u2248' : ''}${formatCost(value, currency, decimals)}`
    }

    function costAmountText(row, currency, decimals) {
      return costText(costValue(row, currency), currency, decimals)
    }

    /** Token-bucket costs for the selected display currency. */
    function costPartsFor(summary, currency) {
      const parts = summary?.bucketCost
      if (parts === null || parts === undefined) return null
      if (currency === 'CNY') return parts.cny ?? null
      if (currency === 'USD') return parts.usd ?? null
      const cny = parts.cny
      const fx = displayFx(currency)
      if (cny === null || cny === undefined || fx === null) return null
      return {
        miss: (cny.miss * fx.usdPerCny) / fx.rate,
        hit: (cny.hit * fx.usdPerCny) / fx.rate,
        write: (cny.write * fx.usdPerCny) / fx.rate,
        out: (cny.out * fx.usdPerCny) / fx.rate,
      }
    }

    /**
     * A money figure as a NODE so it can animate.
     *
     * Every number in the cost UI goes through here: the same `smooth` / `roll`
     * setting then applies to the dock, the hover cards, the turn dialog and the
     * statistics panel. Without `setting` it degrades to plain text (callers
     * that only have a currency still work).
     */
    function costMoneyValue(row, setting, decimals) {
      const resolved = setting ?? { currency: 'CNY', decimals, animation: 'none' }
      return costMoneyFigure(row, resolved, h, resolved.active === true)
    }

    /** The four token-bucket money parts, each an animatable node. */
    function costBucketValue(value, setting, decimals) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return costMoneyValue(null, setting, decimals)
      return costMoneyValue({ cny: value, usd: null }, setting, decimals)
    }

    /** Per-turn cost composition: the four token buckets and peak/off-peak. */
    function costCompositionRows(t, summary, setting, includePeriod = true, decimals = 4) {
      const rows = []
      const currency = setting?.currency ?? 'CNY'
      const parts = costPartsFor(summary, currency)
      if (parts !== null && parts !== undefined) {
        rows.push([t('cost.inputMiss'), costBucketValue(parts.miss, setting, decimals)])
        rows.push([t('cost.inputHit'), costBucketValue(parts.hit, setting, decimals)])
        rows.push([t('cost.cacheWrite'), costBucketValue(parts.write, setting, decimals)])
        rows.push([t('cost.output'), costBucketValue(parts.out, setting, decimals)])
      }
      // A credit lane has no peak/off-peak table (`quoteCredits` reports
      // `period: 'flat'`), so both buckets stay at 0 requests. Printing
      // `¥0.0000 / 0` twice is noise on every credit turn; only show a period
      // row when something was actually billed in it.
      if (includePeriod && (summary?.peak?.requests ?? 0) > 0) {
        rows.push([t('cost.peak'), h('span', null, costMoneyValue(summary.peak, setting, decimals), ` / ${summary.peak.requests}`)])
      }
      if (includePeriod && (summary?.offpeak?.requests ?? 0) > 0) {
        rows.push([t('cost.offpeak'), h('span', null, costMoneyValue(summary.offpeak, setting, decimals), ` / ${summary.offpeak.requests}`)])
      }
      return rows
    }

    /** Hover-card rows for one turn. Every figure is an animatable node. */
    function turnCostRows(t, summary, setting) {
      const decimals = setting?.decimals ?? 4
      const currency = setting?.currency ?? 'CNY'
      const converted = summary?.converted?.[currency.toLowerCase()] === true
      const total = h('span', null,
        converted ? '\u2248' : null,
        costMoneyValue(summary?.cost ?? summary, setting, decimals))
      const rows = [[t('cost.turnTotal'), costAllZeroPrice(summary) ? h('span', null, t('cost.free')) : total]]
      // A credit-billed turn reports its credits on their own row (§3.7.4):
      // credits were really spent, money is whether any was paid — two facts,
      // two rows, never merged.
      if (costHasPoints(summary)) {
        rows.push([t('cost.points'), h('span', null, ...costPointsValue(summary, setting, t))])
        if (summary?.gift === true) rows.push([t('cost.planFreeNote'), t('cost.giftCostHint')])
      }
      rows.push(...costCompositionRows(t, summary, setting, true, decimals))
      rows.push([t('cost.self'), costMoneyValue(summary?.selfCost, setting, decimals)])
      if (summary?.subCost !== undefined) rows.push([t('cost.sub'), costMoneyValue(summary.subCost, setting, decimals)])
      if (summary?.unpriced > 0) rows.push([t('cost.unpriced'), String(summary.unpriced)])
      return rows
    }

    function turnSummaryFor(view, turn) {
      if (view === null || view === undefined) return null
      const full = Array.isArray(view.turns) ? view.turns.find((entry) => entry.turn === turn) : null
      if (full !== undefined && full !== null) return full
      const compact = view.costByTurn?.[turn]
      if (compact === undefined || compact === null) return null
      return {
        ...compact,
        selfCost: compact.self ?? compact.selfCost ?? { cny: 0, usd: 0 },
        subCost: compact.sub ?? compact.subCost ?? { cny: 0, usd: 0 },
      }
    }

    /**
     * Whether the host reported any billable usage for a turn or session.
     *
     * A manually stopped turn ends with `turn/end reason.kind = 'aborted'`
     * after an `assistant/attempt` whose stream is empty, so no token counts
     * ever reach the projection and the host shows no usage of its own. The
     * amount would then be a confident `¥0.0000` about a request that never
     * billed, so no cost surface renders without usage. `requests` counts every
     * recorded attempt and `incomplete` the ones without tokens: a difference
     * proves at least one request reported usage. Older hosts and compact
     * `costByTurn` entries may omit the counters; an unknown count must never
     * hide a real amount, so it counts as usage.
     */
    function costHasUsage(summary) {
      if (summary === null || summary === undefined) return false
      const requests = summary.requests
      if (typeof requests !== 'number' || !Number.isFinite(requests)) return true
      const incomplete = typeof summary.incomplete === 'number' && Number.isFinite(summary.incomplete)
        ? summary.incomplete
        : 0
      return requests > incomplete
    }


    function costSetting(store) {
      const status = store.get().status
      const cost = status !== null && typeof status === 'object' ? status.cost : null
      const prefEnabled = cost === null ? true : cost.enabled !== false
      // The stay-awake master switch hides every feature UI, cost statistics
      // included; the cost preference itself is kept so turning the master back
      // on restores the previous choice.
      const masterEnabled = status === null || typeof status !== 'object' ? true : status.enabled !== false
      const currency = COST_CURRENCY_CODES.includes(cost?.currency) ? cost.currency : 'CNY'
      const animation = COST_ANIMATIONS.includes(cost?.animation) ? cost.animation : COST_ANIMATION_DEFAULT
      // Credit display mode (§3.9): both / money / points. The host normalizes
      // the value, so an unknown one here means an older host: default to both.
      const display = cost?.xdpool?.display === 'money' || cost?.xdpool?.display === 'points'
        ? cost.xdpool.display
        : 'both'
      const info = cost !== null && cost.status !== null && typeof cost.status === 'object' ? cost.status : null
      const fx = info !== null && info.fx !== null && typeof info.fx === 'object' ? info.fx : null
      activeDisplayFx = {
        currency,
        usdPerCny: Number.isFinite(fx?.usdPerCny) ? fx.usdPerCny : null,
        rates: fx?.rates !== null && typeof fx?.rates === 'object' ? fx.rates : null,
      }
      return {
        status,
        enabled: prefEnabled,
        active: masterEnabled && prefEnabled,
        currency,
        currencyExplicit: cost?.currencyExplicit === true,
        fx,
        decimals: cost !== null && Number.isFinite(cost.decimals) ? cost.decimals : 4,
        animation,
        display,
        subagents: cost !== null && cost.subagents === 'self-only' ? 'self-only' : 'aggregate',
        noticeShown: cost !== null && cost.noticeShown === true,
        info,
      }
    }

    const COST_ANCHOR = '--dsh-dsc-anchor'
    // The CSS-anchor path is kept for a later, visually verified rollout. In the
    // current Electron runtime the panel rendered at its static position (i.e. it
    // never appeared), so the shipped behaviour is the JS fallback, calibrated to
    // the same host geometry (12px margin, 4px gap on both sides).
    const COST_ANCHOR_ENABLED = false
    function costAnchorSupported() {
      if (!COST_ANCHOR_ENABLED) return false
      try {
        return typeof globalThis.CSS?.supports === 'function'
          && globalThis.CSS.supports('position-anchor', COST_ANCHOR)
          && globalThis.CSS.supports('anchor-name', COST_ANCHOR)
          && globalThis.document?.documentElement?.dir !== 'rtl'
      } catch {
        return false
      }
    }
    /** The open trigger becomes the anchor; only one cost card is open at a time. */
    function markCostAnchor(element) {
      if (!costAnchorSupported() || element === null || element === undefined) return
      try {
        element.style?.setProperty('anchor-name', COST_ANCHOR)
      } catch {
        // styling is cosmetic
      }
    }

    /** Raw trigger rect for dialogs: top/bottom describe the trigger, not the tooltip. */
    function costTriggerRect(event) {
      const rect = event.currentTarget.getBoundingClientRect()
      return { left: rect.left, top: rect.top, bottom: rect.bottom }
    }

    /** Vertical anchor shared with the host usage control, when it is visible. */
    function costDockRect(base) {
      try {
        const host = globalThis.document?.querySelector?.('[data-composer-stat="usage"]')
        if (host === null || host === undefined || typeof host.getBoundingClientRect !== 'function') return base
        const rect = host.getBoundingClientRect()
        if (!(rect.width > 0 || rect.height > 0)) return base
        return { left: base.left, top: rect.top, bottom: rect.bottom }
      } catch {
        return base
      }
    }

    function costTipRect(event) {
      const rect = event.currentTarget.getBoundingClientRect()
      const viewportWidth = globalThis.innerWidth ?? 1024
      const viewportHeight = globalThis.innerHeight ?? 800
      const width = Math.min(240, Math.max(120, viewportWidth - 24))
      const left = Math.min(Math.max(12, rect.left), Math.max(12, viewportWidth - width - 12))
      // Same distance convention as the click card: 4px below, 8px above.
      const above = viewportHeight - rect.bottom < 230
      return { left, top: above ? rect.top - 4 : rect.bottom + 4, above, width }
    }

    /**
     * Fallback geometry when CSS anchor positioning is unavailable (or in RTL).
     * Numbers mirror the host statistics dialogs: 12px viewport margin, 4px gap
     * below, 8px gap when flipped above, left edge aligned to the trigger.
     */
    function costPanelStyle(rect) {
      const viewportWidth = globalThis.innerWidth ?? 1024
      const viewportHeight = globalThis.innerHeight ?? 800
      const margin = 12
      const width = Math.min(360, Math.max(180, viewportWidth - margin * 2))
      const left = Math.min(Math.max(margin, rect.left), Math.max(margin, viewportWidth - width - margin))
      const spaceBelow = viewportHeight - rect.bottom - 4 - margin
      const spaceAbove = rect.top - 4 - margin
      if (spaceBelow >= 260 || spaceBelow >= spaceAbove) {
        return {
          left,
          top: Math.max(margin, Math.min(rect.bottom + 4, viewportHeight - 120)),
          width,
          maxHeight: Math.max(120, Math.min(560, spaceBelow)),
        }
      }
      return {
        left,
        bottom: Math.max(margin, viewportHeight - (rect.top - 4)),
        width,
        maxHeight: Math.max(120, Math.min(560, spaceAbove)),
      }
    }

    const COST_TIP_CLOSE_DELAY = 160
    /**
     * Hover cards are interactive: the pointer may move from the amount into
     * the card (and back) without the card disappearing. The short grace
     * period covers the 4px visual gap; the card's ::before hit area bridges
     * that gap while the pointer travels.
     */
    function useCostTipHover() {
      const [tip, setTip] = React.useState(null)
      const closeTimer = React.useRef(null)
      const cancel = React.useCallback(() => {
        if (closeTimer.current !== null) {
          globalThis.clearTimeout(closeTimer.current)
          closeTimer.current = null
        }
      }, [])
      const show = React.useCallback((event) => {
        cancel()
        setTip(costTipRect(event))
      }, [cancel])
      const scheduleClose = React.useCallback(() => {
        cancel()
        closeTimer.current = globalThis.setTimeout(() => {
          closeTimer.current = null
          setTip(null)
        }, COST_TIP_CLOSE_DELAY)
      }, [cancel])
      React.useEffect(() => cancel, [cancel])
      return { tip, show, scheduleClose, cancel }
    }

    function CostTip({ rows, rect, t, onMouseEnter, onMouseLeave }) {
      if (rows.length === 0) return null
      const anchored = costAnchorSupported()
      return inPortal(h('div', {
        className: anchored ? 'dsc-tip dsc-anchored' : 'dsc-tip',
        dir: 'auto',
        style: anchored ? undefined : { left: rect.left, top: rect.top, transform: rect.above ? 'translateY(-100%)' : 'none' },
        role: 'tooltip',
        'data-side': rect.above ? 'above' : 'below',
        onMouseEnter,
        onMouseLeave,
      }, rows.map((row, index) => h('div', { key: `${index}`, className: 'dsc-tip-row' },
        h('span', null, row[0]),
        h('strong', null, row[1])))))
    }

    function CostAttempt({ attempt, currency, decimals, t, setting }) {
      // A detail row carries its OWN unit (§3.8.2): an xdpool request shows
      // credits, a money request shows its amount. Rows are never summed into
      // one figure — the group header states each side separately.
      const credit = attempt.unit === 'points'
      const creditLine = typeof attempt.credits === 'number' && Number.isFinite(attempt.credits)
        ? `${costPointsIntegerText(attempt.credits)} ${t('cost.pointsUnit')}${attempt.k !== null && attempt.k !== undefined ? ` \u00b7 k=${attempt.k}` : ''}`
        : t('cost.pointsUnknown')
      const line = credit
        ? creditLine
        : attempt.unit !== null
          ? `${attempt.tokens?.miss ?? 0} \u00d7 ${attempt.unit.inputMiss} / M, ${attempt.tokens?.hit ?? 0} \u00d7 ${attempt.unit.inputHit} / M, ${attempt.tokens?.out ?? 0} \u00d7 ${attempt.unit.output} / M`
          : t('cost.unpricedItem')
      return h('div', { className: 'dsc-attempt' },
        h('div', { className: 'dsc-attempt-main' }, `${attempt.provider ?? '?'}/${attempt.model ?? '?'} \u00b7 ${attempt.period ?? 'flat'}`),
        h('div', null, attempt.free === true ? t('cost.free') : attempt.priced
          ? costMoneyValue(attempt.cost, setting ?? { currency, decimals, animation: 'none' }, decimals)
          : '\u2014'),
        h('div', { className: 'dsc-attempt-sub' }, line))
    }

    function CostDetails({ turn, sessionId, view, t, setting, currency, decimals, onClose, rect, anchorElement }) {
      // The detail dialog animates its figures with the same preference as
      // everywhere else; `currency`/`decimals` stay for the row builders that
      // only need those.
      const animSetting = setting ?? { currency, decimals, animation: 'none' }
      const panelRef = React.useRef(null)
      const [detail, setDetail] = React.useState(null)
      const [error, setError] = React.useState(false)
      React.useEffect(() => {
        let cancelled = false
        const query = new globalThis.URLSearchParams({ view: 'detail', sessionId: String(sessionId), turn: String(turn) })
        globalThis.fetch(`${ROUTE}?${query.toString()}`, { credentials: 'same-origin', headers: { accept: 'application/json' } })
          .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
          .then((value) => { if (!cancelled) setDetail(value) })
          .catch(() => { if (!cancelled) setError(true) })
        return () => { cancelled = true }
      }, [turn, sessionId])
      React.useEffect(() => {
        const onKey = (event) => { if (event.key === 'Escape') onClose() }
        const onPointer = (event) => {
          const target = event.target
          // The trigger toggles the card in its own click handler; closing here
          // first made a second click flash the card closed and open again.
          if (target !== null && typeof target.closest === 'function' && target.closest('[data-dsc-trigger]') === anchorElement) return
          if (panelRef.current !== null && !panelRef.current.contains(target)) onClose()
        }
        globalThis.document?.addEventListener('keydown', onKey)
        globalThis.document?.addEventListener('pointerdown', onPointer, true)
        return () => {
          globalThis.document?.removeEventListener('keydown', onKey)
          globalThis.document?.removeEventListener('pointerdown', onPointer, true)
        }
      }, [onClose, anchorElement])
      const summary = turnSummaryFor(view, turn)
      const groups = Array.isArray(detail?.groups) ? detail.groups : []
      const rules = detail?.rules ?? null
      const anchored = costAnchorSupported()
      const style = anchored ? undefined : costPanelStyle(rect)
      const tokenRows = summary?.tokens === undefined
        ? null
        : h('div', { className: 'dsc-section' },
          h('div', { className: 'dsc-section-title' }, t('cost.tokens')),
          h('div', { className: 'dsc-tip-row' }, h('span', null, t('cost.inputMiss')), h('span', null, `${summary.tokens.miss}`)),
          h('div', { className: 'dsc-tip-row' }, h('span', null, t('cost.inputHit')), h('span', null, `${summary.tokens.hit}`)),
          h('div', { className: 'dsc-tip-row' }, h('span', null, t('cost.cacheWrite')), h('span', null, `${summary.tokens.write}`)),
          h('div', { className: 'dsc-tip-row' }, h('span', null, t('cost.output')), h('span', null, `${summary.tokens.out}`)))
      const groupNodes = groups.length === 0
        ? [h('div', { key: 'loading', className: 'dsc-muted' }, error ? t('cost.detailFailed') : t('cost.detailLoading'))]
        : groups.map((group, groupIndex) => h('div', { key: `g${groupIndex}`, className: 'dsc-section' },
          h('div', { className: 'dsc-section-title' }, group.role === 'self' ? t('cost.self') : (group.sessionName ?? group.sessionId)),
          (group.attempts ?? []).map((attempt, index) => h(CostAttempt, { key: `a${index}`, attempt, currency, decimals, t, setting: animSetting }))))
      // The per-turn detail panel states both units side by side when the turn
      // billed in credits (§3.8.2 / A21): credits and money are different
      // quantities and must never be collapsed into one number.
      const pointsRows = costHasPoints(summary)
        ? [
          h('div', { key: 'p-total', className: 'dsc-row dsc-tip-row' },
            h('span', null, t('cost.points')),
            h('strong', null, h('span', null, ...costPointsValue(summary, animSetting, t)))),
          ...(summary?.points?.unpriced > 0
            ? [h('div', { key: 'p-unpriced', className: 'dsc-tip-row' },
              h('span', null, t('cost.unpriced')), h('span', null, String(summary.points.unpriced)))]
            : []),
          ...(summary?.gift === true
            ? [h('div', { key: 'p-gift', className: 'dsc-muted' }, t('cost.giftCostHint'))]
            : []),
        ]
        : []
      const mixedNote = summary?.display === 'mixed' || (costHasPoints(summary) && summary?.money?.requests > 0)
        ? h('div', { key: 'mixed', className: 'dsc-muted' }, t('cost.unitMixedNote'))
        : null
      return inPortal(h('div', { ref: panelRef, className: anchored ? 'dsc-panel dsc-anchored' : 'dsc-panel', style, role: 'dialog', 'aria-label': t('cost.turnDetail') },
        h('div', { className: 'dsc-title' },
          h('span', null, `${t('cost.turn')} ${turn}`),
          h('button', { type: 'button', className: 'dsc-close', onClick: onClose, 'aria-label': t('cost.close') }, '\u00d7')),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.total')), h('strong', null, costMoneyValue(summary?.cost ?? summary, animSetting, decimals))),
        ...pointsRows,
        mixedNote,
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.self')), h('strong', null, costMoneyValue(summary?.selfCost, animSetting, decimals))),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.sub')), h('strong', null, costMoneyValue(summary?.subCost, animSetting, decimals))),
        (() => {
          const composition = costCompositionRows(t, summary, animSetting, true, decimals)
          return composition.length === 0 ? null : h('div', { className: 'dsc-section' },
            h('div', { className: 'dsc-section-title' }, t('cost.breakdown')),
            composition.map((row, index) => h('div', { key: `c${index}`, className: 'dsc-tip-row' },
              h('span', null, row[0]), h('span', null, row[1]))))
        })(),
        tokenRows,
        h('hr', { className: 'dsc-rule' }),
        groupNodes,
        rules !== null
          ? h('div', { className: 'dsc-section' },
            h('div', { className: 'dsc-section-title' }, t('cost.rules')),
            h('div', { className: 'dsc-muted' }, `${t('cost.workday')}: ${rules.workdayRule} \u00b7 ${rules.timezone}`),
            h('div', { className: 'dsc-muted' }, `${t('cost.fxPolicy')}: ${rules.fxPolicy}`),
            h('div', { className: 'dsc-muted' }, t('cost.formula')))
          : null))
    }
