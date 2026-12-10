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
      return inPortal(h('div', { ref: panelRef, className: anchored ? 'dsc-panel dsc-anchored' : 'dsc-panel', style, role: 'dialog', 'aria-label': t('cost.panelTitle') },
        h('div', { className: 'dsc-title' },
          h('span', null, t('cost.panelTitle')),
          h('button', { type: 'button', className: 'dsc-close', onClick: onClose, 'aria-label': t('cost.close') }, '\u00d7')),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.total')), h('strong', null, costAmountText(totals?.cost, currency, decimals))),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.self')), h('span', null, costAmountText(totals?.selfCost, currency, decimals))),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.sub')), h('span', null, costAmountText(totals?.subCost, currency, decimals))),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.maintenance')), h('span', null, costAmountText(totals?.maintenance, currency, decimals))),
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
          const composition = costCompositionRows(t, totals, currency, decimals, false)
          return composition.length === 0 ? null : h('div', { className: 'dsc-section' },
            h('div', { className: 'dsc-section-title' }, t('cost.breakdown')),
            composition.map((row, index) => h('div', { key: `b${index}`, className: 'dsc-tip-row' },
              h('span', null, row[0]), h('span', null, row[1]))))
        })(),
        h('hr', { className: 'dsc-rule' }),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.turnsRequests')), h('span', null, `${totals?.turns ?? 0} / ${totals?.requests ?? 0}`)),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.peak')), h('span', null, `${costAmountText(totals?.peak, currency, decimals)} / ${totals?.peak?.requests ?? 0}`)),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.offpeak')), h('span', null, `${costAmountText(totals?.offpeak, currency, decimals)} / ${totals?.offpeak?.requests ?? 0}`)),
        totals?.unpriced?.requests > 0
          ? h('div', { className: 'dsc-section' },
            h('div', { className: 'dsc-tip-row' }, h('span', null, t('cost.unpriced')), h('span', null, `${totals.unpriced.requests}`)),
            (Array.isArray(totals.unpriced.models) && totals.unpriced.models.length > 0)
              ? h('div', { className: 'dsc-muted' }, totals.unpriced.models.join(', '))
              : null)
          : null,
        models.length > 0
          ? h('div', { className: 'dsc-section' },
            h('div', { className: 'dsc-section-title' }, t('cost.byModel')),
            models.map(({ name, entry }) => h('div', { key: name, className: 'dsc-tip-row', title: `${t('cost.requests')}: ${entry.requests ?? 0}` },
              h('span', { className: 'dsc-model' }, name),
              h('span', null, costAmountText(entry.cost, currency, decimals)))))
          : null,
        (Array.isArray(totals?.subagents?.children) && totals.subagents.children.length > 0)
          ? h('div', { className: 'dsc-section' },
            h('div', { className: 'dsc-section-title' }, t('cost.subagentList')),
            totals.subagents.children.map((child) => h('div', { key: child.sessionId, className: 'dsc-tip-row' },
              h('span', { className: 'dsc-model' }, `${child.name}${child.status === 'running' ? ` · ${t('cost.subagentRunning')}` : ''}`),
              h('span', null, costAmountText(child.cost, currency, decimals)))))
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
        h('div', { className: 'dsc-setting' },
          h('button', { type: 'button', className: 'dsc-link', onClick: refresh }, t('cost.refresh')),
          h('span', { className: 'dsc-muted' }, notice)),
        approximateCurrency(setting.currency)
          ? h('div', { className: 'dsc-muted' }, t('cost.fxApprox'))
          : null,
        h('div', { className: 'dsc-muted' }, t('cost.footnote'))))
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
      const amountValue = costValue(totals?.cost, currency)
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
      const rows = [
        [t('cost.sessionTotal'), amountText],
        ...costCompositionRows(t, totals, currency, setting.decimals),
        [t('cost.self'), costAmountText(totals?.selfCost, currency, setting.decimals)],
        [t('cost.sub'), costAmountText(totals?.subCost, currency, setting.decimals)],
        [t('cost.turnsRequests'), `${totals?.turns ?? 0} / ${totals?.requests ?? 0}`],
      ]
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
          }, setting.animation === 'none'
            ? h('span', { className: 'dsc-amount' }, amountText)
            : setting.animation === 'smooth'
              ? h(CostSmoothAmount, {
                value: amountValue,
                currency,
                decimals: setting.decimals,
                active: animating,
              })
              : h(CostRollAmount, {
                value: amountValue,
                currency,
                decimals: setting.decimals,
                active: animating,
              }))),
        tipHover.tip !== null && open === null ? h(CostTip, { rows, rect: tipHover.tip, t, onMouseEnter: tipHover.cancel, onMouseLeave: tipHover.scheduleClose }) : null,
        open !== null ? h(CostPanel, { view, setting, store, t, rect: open, anchorElement: triggerRef.current, onClose: () => setOpen(null) }) : null)
    }
