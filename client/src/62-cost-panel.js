// Cost panel and composer-dock pill.
    function CostPanel({ view, setting, store, t, rect, onClose, anchorElement }) {
      const panelRef = React.useRef(null)
      const [notice, setNotice] = React.useState('')
      React.useEffect(() => {
        const onKey = (event) => { if (event.key === 'Escape') onClose() }
        const onPointer = (event) => {
          const target = event.target
          // Same toggle contract as the per-turn detail: the trigger owns the
          // open/close transition, outside clicks close the card.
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
      // Read-only statistics: every preference (toggle / currency / subagent
      // split) lives in the stay-awake settings panel. The only action here is
      // refreshing the public price/fx/calendar data.
      const refresh = async () => {
        try {
          const response = await globalThis.fetch(ROUTE, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ action: 'refresh-pricing' }),
          })
          const value = await response.json().catch(() => null)
          if (!response.ok || value === null) throw new Error('failed')
          store.set({ status: value })
          setNotice(t('cost.saved'))
          globalThis.setTimeout(() => setNotice(''), 1800)
        } catch {
          setNotice(t('cost.actionFailed'))
        }
      }
      // The credit display mode is owned by the stay-awake settings panel (it
      // is a preference, and this card is a read-only statistics view); only
      // the price refresh action lives here.
      const totals = view?.totals ?? null
      const info = setting.info
      const currency = setting.currency
      const decimals = setting.decimals
      const tokens = totals?.tokens ?? null
      const byModel = totals?.byModel !== null && typeof totals?.byModel === 'object' ? totals.byModel : {}
      const models = Object.entries(byModel)
        .map(([name, entry]) => ({ name, entry, value: costValue(entry.cost, currency) ?? 0 }))
        .sort((left, right) => right.value - left.value)
      const anchored = costAnchorSupported()
      const style = anchored ? undefined : costPanelStyle(rect)
      const mix = view?.unitMix ?? null
      const meter = view?.meta?.xdpool ?? null
      const hasCredits = costHasPoints(mix)
      return inPortal(h('div', { ref: panelRef, className: anchored ? 'dsc-panel dsc-anchored' : 'dsc-panel', style, role: 'dialog', 'aria-label': t('cost.panelTitle') },
        h('div', { className: 'dsc-title' },
          h('span', null, t('cost.panelTitle')),
          h('button', { type: 'button', className: 'dsc-close', onClick: onClose, 'aria-label': t('cost.close') }, '\u00d7')),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.total')), h('strong', null, costMoneyValue(totals?.cost, setting, decimals))),
        // Credits get their own section, never merged into the money rows
        // above: the credits were really spent, the money is a conversion
        // (§3.7.4). The gift badge sits on the MONEY reading only.
        hasCredits
          ? h('div', { className: 'dsc-section' },
            h('div', { className: 'dsc-section-title' }, t('cost.points')),
            h('div', { className: 'dsc-row dsc-tip-row' },
              h('span', null, t('cost.sessionTotal')),
              h('strong', null, ...costPointsValue(mix, setting, t))),
            mix?.points?.unpriced > 0
              ? h('div', { className: 'dsc-tip-row' }, h('span', null, t('cost.unpriced')), h('span', null, String(mix.points.unpriced)))
              : null,
            h('div', { className: 'dsc-tip-row' },
              h('span', null, t('cost.planLabel')),
              h('span', null, meter === null ? '\u2014' : `${meter.planLabel} \u00b7 100 ${t('cost.pointsUnit')} = ${formatCost((meter.cnyPerCredit ?? 0) * 100, 'CNY', 2)}`)),
            meter !== null
              ? h('div', { className: 'dsc-tip-row' },
                h('span', null, t('cost.pointsSource')),
                h('span', null, meter.calibrated > 0
                  ? `k=${Object.values(meter.calibration).map((value) => Number(value).toFixed(3)).join(', ')} \u00b7 ${meter.calibrationDay ?? '\u2014'}`
                  : 'k=1.000'))
              : null,
            // An uncalibrated pool is a DIFFERENT state from "calibrated on
            // <day>": saying the day while k is 1.0 reads as "calibration ran
            // and produced nothing". Say what actually happened instead.
            meter !== null && meter.calibrated === 0
              ? h('div', { className: 'dsc-muted' }, t('cost.pointsUncalibrated'))
              : null,
            // Some pool models have no published coefficient — upstream marks
            // them unpriced too. Name the models so a missing figure reads as a
            // known upstream gap, not as this plugin failing to price them.
            mix?.points?.unpriced > 0
              ? h('div', { className: 'dsc-muted' }, t('cost.pointsUnpricedNote'))
              : null,
            // A8: the gateway's own charge for the calibrated day, beside the
            // session estimate. They are NOT expected to be equal — the
            // authoritative figure covers every session, device and subagent.
            meter !== null && meter.authorities?.day !== null
              ? h('div', { className: 'dsc-tip-row' },
                h('span', null, t('cost.pointsReconcile')),
                h('span', null, `${meter.authorities.day} \u00b7 ${costPointsIntegerText(meter.authorities.total)} ${t('cost.pointsUnit')} (${t('cost.pointsMixedDevice')})`))
              : null,
            // The ONLY level at which gift and paid credits are separable: the
            // gateway reports spend per ACCOUNT, and each account's packages say
            // whether its credits were grants. A session's events carry no
            // account, so this cannot be pushed down to a turn.
            meter !== null && (meter.authorities?.byClass?.gift ?? 0) > 0
              ? h('div', { className: 'dsc-tip-row' },
                h('span', null, t('cost.giftAccountCredits')),
                h('span', null, `${costGiftBadge({ gift: true, points: mix?.points }, t, h, { moneyRequests: 0 }) === null ? '' : `${t('cost.gift')} `}${costPointsIntegerText(meter.authorities.byClass.gift)} ${t('cost.pointsUnit')}`))
              : null,
            meter !== null && (meter.authorities?.byClass?.paid ?? 0) > 0
              ? h('div', { className: 'dsc-tip-row' },
                h('span', null, t('cost.paidAccountCredits')),
                h('span', null, `${costPointsIntegerText(meter.authorities.byClass.paid)} ${t('cost.pointsUnit')}`))
              : null,
            // A17: the two cost readings a gift turn needs — what a credit
            // would have cost (reset) versus what it actually cost (marginal).
            mix?.gift === true
              ? h('div', { className: 'dsc-row dsc-tip-row' },
                h('span', null, t('cost.marginalCost')),
                h('span', null, formatCost(0, 'CNY', 2)))
              : null,
            mix?.gift === true && typeof mix?.points?.cny === 'number'
              ? h('div', { className: 'dsc-row dsc-tip-row' },
                h('span', null, t('cost.resetCost')),
                // Supply BOTH legs: with only `cny`, a USD display asks for
                // `row.usd` and renders an em dash instead of the figure.
                h('span', null, costMoneyValue(resetCostRow(mix.points.cny, info), setting, decimals)))
              : null,
            // 免 lives here even in `points` mode, where no inline amount exists
            // to carry it (§3.7.3 rule 3): the marginal cost is the fact the
            // user must not lose by choosing credits-only.
            mix?.gift === true
              ? h('div', { className: 'dsc-muted' }, `${t('cost.planFreeNote')} \u00b7 ${t('cost.giftHint')}`)
              : null,
            h('div', { className: 'dsc-muted' }, t('cost.pointsPrecision')))
          : null,
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.self')), h('span', null, costMoneyValue(totals?.selfCost, setting, decimals))),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.sub')), h('span', null, costMoneyValue(totals?.subCost, setting, decimals))),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.maintenance')), h('span', null, costMoneyValue(totals?.maintenance, setting, decimals))),
        tokens !== null
          ? h('div', { className: 'dsc-section' },
            h('div', { className: 'dsc-section-title' }, t('cost.tokens')),
            h('div', { className: 'dsc-tip-row' }, h('span', null, t('cost.inputMiss')), h('span', null, `${tokens.miss ?? 0}`)),
            h('div', { className: 'dsc-tip-row' }, h('span', null, t('cost.inputHit')), h('span', null, `${tokens.hit ?? 0}`)),
            h('div', { className: 'dsc-tip-row' }, h('span', null, t('cost.cacheWrite')), h('span', null, `${tokens.write ?? 0}`)),
            h('div', { className: 'dsc-tip-row' }, h('span', null, t('cost.output')), h('span', null, `${tokens.out ?? 0}`)),
            typeof totals?.cacheHitRate === 'number'
              ? h('div', { className: 'dsc-tip-row' }, h('span', null, t('cost.cacheHit')), h('span', null, `${(totals.cacheHitRate * 100).toFixed(1)}%`))
              : null)
          : null,
        (() => {
          const composition = costCompositionRows(t, totals, setting, false)
          return composition.length === 0 ? null : h('div', { className: 'dsc-section' },
            h('div', { className: 'dsc-section-title' }, t('cost.breakdown')),
            composition.map((row, index) => h('div', { key: `b${index}`, className: 'dsc-tip-row' },
              h('span', null, row[0]), h('span', null, row[1]))))
        })(),
        h('hr', { className: 'dsc-rule' }),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.turnsRequests')), h('span', null, `${totals?.turns ?? 0} / ${totals?.requests ?? 0}`)),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.peak')), h('span', null, costMoneyValue(totals?.peak, setting, decimals), ` / ${totals?.peak?.requests ?? 0}`)),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.offpeak')), h('span', null, costMoneyValue(totals?.offpeak, setting, decimals), ` / ${totals?.offpeak?.requests ?? 0}`)),
        totals?.unpriced?.requests > 0
          ? h('div', { className: 'dsc-section' },
            h('div', { className: 'dsc-tip-row' }, h('span', null, t('cost.unpriced')), h('span', null, `${totals.unpriced.requests}`)),
            (Array.isArray(totals.unpriced.models) && totals.unpriced.models.length > 0)
              ? h('div', { className: 'dsc-muted' }, totals.unpriced.models.join(', '))
              : null)
          : null,
        totals?.free > 0
          ? h('div', { className: 'dsc-tip-row' }, h('span', null, t('cost.free')), h('span', null, `${totals.free}`))
          : null,
        models.length > 0
          ? h('div', { className: 'dsc-section' },
            h('div', { className: 'dsc-section-title' }, t('cost.byModel')),
            models.map(({ name, entry }) => h('div', { key: name, className: 'dsc-tip-row', title: `${t('cost.requests')}: ${entry.requests ?? 0}` },
              h('span', { className: 'dsc-model' }, name),
              // Each row carries its own unit (§4.4): a credit lane shows
              // credits, a money lane its amount. Never one summed number.
              h('span', null, entry.unit === 'points' && entry.points !== undefined
                ? h('span', null, ...costPointsValue({ points: entry.points }, setting, t))
                : (entry.free ?? 0) > 0 && (entry.cost?.cny ?? 0) === 0
                  ? t('cost.free')
                  : costMoneyValue(entry.cost, setting, decimals)))))
          : null,
        (Array.isArray(totals?.subagents?.children) && totals.subagents.children.length > 0)
          ? h('div', { className: 'dsc-section' },
            h('div', { className: 'dsc-section-title' }, t('cost.subagentList')),
            totals.subagents.children.map((child) => h('div', { key: child.sessionId, className: 'dsc-tip-row' },
              h('span', { className: 'dsc-model' }, `${child.name}${child.status === 'running' ? ` · ${t('cost.subagentRunning')}` : ''}`),
              h('span', null, costMoneyValue(child.cost, setting, decimals)))))
          : null,
        (view?.meta?.subagentCoverage === 'partial')
          ? h('div', { className: 'dsc-muted' }, t('cost.coveragePartial'))
          : null,
        info !== null
          ? h('div', { className: 'dsc-section' },
            h('div', { className: 'dsc-section-title' }, t('cost.sources')),
            h('div', { className: 'dsc-muted' }, `${t('cost.prices')}: ${(info.priceVersions ?? []).join(', ') || '\u2014'}`),
            h('div', { className: 'dsc-muted' }, `${t('cost.fx')}: ${info.fx?.date ?? '\u2014'} (${info.fx?.usdPerCny ?? '\u2014'})`),
            h('div', { className: 'dsc-muted' }, `${t('cost.calendar')}: ${(info.calendar?.years ?? []).join(', ') || '\u2014'}`),
            info.stale === true ? h('div', { className: 'dsc-muted' }, t('cost.stale')) : null)
          : null,
        // Credits are an estimate; saying so here keeps the figure honest.
        view?.unitMix?.display === 'points' || view?.unitMix?.display === 'mixed'
          ? h('div', { className: 'dsc-muted' }, t('cost.pointsPrecision'))
          : null,
        h('div', { className: 'dsc-setting' },
          h('button', { type: 'button', className: 'dsc-link', onClick: refresh }, t('cost.refresh')),
          h('span', { className: 'dsc-muted' }, notice)),
        approximateCurrency(setting.currency)
          ? h('div', { className: 'dsc-muted' }, t('cost.fxApprox'))
          : null,
        h('div', { className: 'dsc-muted' }, t('cost.footnote'))))
    }

    /**
     * A `{ cny, usd }` row for a CNY figure.
     *
     * `costAmountText` reads `row.usd` directly when the display currency is USD,
     * so a row carrying only `cny` renders an em dash. Other currencies convert
     * from `cny` anyway.
     */
    function resetCostRow(cny, info) {
      const usdPerCny = info !== null && Number.isFinite(info?.fx?.usdPerCny) ? info.fx.usdPerCny : null
      return { cny, usd: usdPerCny === null ? null : cny * usdPerCny }
    }

    function CostDock({ sessionId, useProjection, store, t, localeTag }) {
      const snapshot = useStore(store)
      const setting = costSetting(store)
      const view = useProjection(COST_KEY)
      const tipHover = useCostTipHover()
      const [open, setOpen] = React.useState(null)
      const [notice, setNotice] = React.useState(false)
      const triggerRef = React.useRef(null)
      React.useEffect(() => {
        if (setting.active && snapshot.status !== null && setting.noticeShown === false) setNotice(true)
      }, [setting.enabled, setting.noticeShown, snapshot.status])
      // No explicit currency (state or cordis.patch.yml) yet → follow the
      // active interface language's country default and persist it. The effect
      // keeps following language switches until the user picks a currency.
      const autoCurrencyBlocked = React.useRef(false)
      React.useEffect(() => {
        const status = snapshot.status
        const cost = status !== null && typeof status === 'object' ? status.cost : null
        if (cost === null || typeof cost !== 'object') return
        if (autoCurrencyBlocked.current) return
        if (cost.currencyExplicit === true || cost.currencyConfigured === true) return
        const mapped = typeof localeTag === 'function' ? COST_LANGUAGE_CURRENCY[localeTag()] : undefined
        if (typeof mapped !== 'string' || mapped === cost.currency) return
        globalThis.fetch(ROUTE, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ action: 'set-currency', currency: mapped }),
        }).then((response) => (response.ok ? response.json() : null)).then((value) => {
          if (value !== null) store.set({ status: value })
        }).catch(() => {
          // Older hosts reject unknown currencies; stop retrying every poll.
          autoCurrencyBlocked.current = true
        })
      }, [snapshot.status, localeTag, store])
      const dismissNotice = () => {
        setNotice(false)
        globalThis.fetch(ROUTE, {
          method: 'POST', credentials: 'same-origin',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ action: 'cost-notice-shown' }),
        }).then((response) => (response.ok ? response.json() : null)).then((value) => { if (value !== null) store.set({ status: value }) }).catch(() => {})
      }
      if (!setting.active) return null
      const currency = setting.currency
      const totals = view?.totals ?? null
      // Nothing billed yet → no amount. This covers a fresh session and a turn
      // the host stopped before any usage arrived (the host shows no usage line
      // there either). The stay-awake pill remains the way into the settings,
      // so hiding the amount never locks the preference away.
      if (!costHasUsage(totals)) return null
      const amountText = costAmountText(totals?.cost, currency, setting.decimals)
      const working = snapshot.status !== null && typeof snapshot.status === 'object' && snapshot.status.holding === true
      // `busy` is the precise turn state. Stay-awake keeps `holding` true for
      // its release delay (30s by default), which used to keep the smooth
      // chase moving long after the reply and its turn amount were visible.
      let animating = working
      if (view !== null && typeof view === 'object') {
        if (typeof view.busy === 'boolean') animating = view.busy
        else if (view.running !== undefined) animating = view.running !== null
      }
      // The hover card is the third place a session total is shown (after the
      // pill and the panel). It listed money only, so a credit session's hover
      // silently omitted the credits. Each unit gets its own row — still no
      // summing across them (§3.8.4).
      const hoverCredits = costHasPoints(view?.unitMix)
        ? [[t('cost.points'), h('span', null, ...costPointsValue(view.unitMix, setting, t))]]
        : []
      const rows = [
        [t('cost.sessionTotal'), amountText],
        ...hoverCredits,
        ...costCompositionRows(t, totals, setting, true),
        [t('cost.self'), costMoneyValue(totals?.selfCost, setting, setting.decimals)],
        [t('cost.sub'), costMoneyValue(totals?.subCost, setting, setting.decimals)],
        [t('cost.turnsRequests'), `${totals?.turns ?? 0} / ${totals?.requests ?? 0}`],
      ]
      // The session summary the unit renderer understands: `unitMix` holds the
      // credit half, `totals` the money half. They stay separate (§3.8.4).
      const sessionSummary = {
        ...(view?.unitMix ?? {}),
        points: view?.unitMix?.points ?? null,
        // Keep the WHOLE money row: it now carries the direct spend (`cny`/`usd`)
        // as well as the request count. Rebuilding it as `{ requests }` dropped
        // the amount, so the split fell back to the credit equivalent and the
        // dock wrongly labelled real spend as 免.
        money: view?.unitMix?.money ?? { requests: 0 },
        display: view?.unitMix?.display ?? 'money',
        gift: view?.unitMix?.gift === true,
        cost: totals?.cost ?? null,
      }
      // One renderer for both units. `costAmountNodes` already picks the
      // animated figure per unit, so the pill no longer needs its own
      // money-only animation branch — and credits animate exactly like money
      // (`animating` drives both: it means "more usage is still arriving").
      const amountNodes = costAmountNodes(sessionSummary, setting, t, h, totals?.cost, animating)
      if (amountNodes.length === 0) amountNodes.push(h('span', { className: 'dsc-amount' }, amountText))
      return h(React.Fragment, null,
        notice ? inPortal(h('div', { className: 'dsc-first-notice', role: 'status', dir: 'auto' },
          h('span', null, t('cost.firstNotice')),
          h('button', { type: 'button', onClick: dismissNotice }, t('cost.gotIt')))) : null,
        h('span', { className: 'dsc-root dsc-pill', dir: 'auto' },
          h('button', {
            type: 'button',
            ref: triggerRef,
            className: 'dsc-trigger',
            'aria-haspopup': 'dialog',
            'aria-expanded': open !== null,
            title: t('cost.openPanel'),
            'data-dsc-trigger': 'true',
            onMouseEnter: (event) => { markCostAnchor(event.currentTarget); tipHover.show(event) },
            onMouseLeave: tipHover.scheduleClose,
            onClick: (event) => {
              markCostAnchor(event.currentTarget)
              triggerRef.current = event.currentTarget
              const rect = costDockRect(costTriggerRect(event))
              setOpen((current) => (current === null ? rect : null))
            },
          }, ...amountNodes)),
        tipHover.tip !== null && open === null ? h(CostTip, { rows, rect: tipHover.tip, t, onMouseEnter: tipHover.cancel, onMouseLeave: tipHover.scheduleClose }) : null,
        open !== null ? h(CostPanel, { view, setting, store, t, rect: open, anchorElement: triggerRef.current, onClose: () => setOpen(null) }) : null)
    }
