// Composer-dock stay-awake indicator.
    // The host dock is a centred no-wrap flex row. Viewport media queries cannot
    // tell how much room the dock itself has (sidebars and split panes shrink it
    // while the window stays wide), so the plugin measures the dock's parent
    // content width and publishes a fit state on that dock. The stylesheet then
    // tightens padding, gap and optional content before the cost amount can be
    // squeezed. Measurement failure simply leaves the viewport fallbacks in
    // place; the cost pill is non-shrinking in every state.
    const DOCK_FIT_ICON = 420
    const DOCK_FIT_TIGHT = 560
    const DOCK_FIT_COMPACT = 720
    function dockFitFor(width) {
      if (!(width > 0)) return null
      if (width < DOCK_FIT_ICON) return 'icon'
      if (width < DOCK_FIT_TIGHT) return 'tight'
      if (width < DOCK_FIT_COMPACT) return 'compact'
      return 'wide'
    }
    function useDockFit(pillRef) {
      React.useLayoutEffect(() => {
        const pill = pillRef.current
        if (pill === null || pill === undefined || typeof pill.closest !== 'function') return undefined
        const dock = pill.closest('[data-composer-dock]')
        const parent = dock !== null && dock !== undefined ? dock.parentElement : null
        if (dock === null || dock === undefined || parent === null || parent === undefined) return undefined
        let frame = 0
        let last
        const apply = (width) => {
          const fit = dockFitFor(width)
          if (fit === last) return
          last = fit
          try {
            if (fit === null) dock.removeAttribute('data-dsa-fit')
            else dock.setAttribute('data-dsa-fit', fit)
          } catch {
            // The viewport fallbacks remain when the attribute cannot be set.
          }
        }
        const measure = () => {
          frame = 0
          try {
            const rect = parent.getBoundingClientRect()
            const style = typeof globalThis.getComputedStyle === 'function' ? globalThis.getComputedStyle(parent) : null
            const padding = (Number.parseFloat(style?.paddingLeft) || 0) + (Number.parseFloat(style?.paddingRight) || 0)
            const width = rect.width - padding
            if (width > 0) apply(width)
            else apply(dock.getBoundingClientRect().width)
          } catch {
            // Leave the last good fit (or the viewport fallback) untouched.
          }
        }
        const schedule = () => {
          if (frame !== 0) return
          if (typeof globalThis.requestAnimationFrame === 'function') frame = globalThis.requestAnimationFrame(measure)
          else measure()
        }
        measure()
        let observer = null
        if (typeof globalThis.ResizeObserver === 'function') {
          try {
            observer = new globalThis.ResizeObserver((entries) => {
              const entry = entries !== undefined && entries !== null ? entries[entries.length - 1] : null
              const width = entry?.contentRect?.width
              if (typeof width === 'number' && width > 0) apply(width)
              else schedule()
            })
            observer.observe(parent)
          } catch {
            observer = null
          }
        }
        globalThis.addEventListener?.('resize', schedule)
        return () => {
          if (observer !== null) observer.disconnect()
          globalThis.removeEventListener?.('resize', schedule)
          if (frame !== 0 && typeof globalThis.cancelAnimationFrame === 'function') globalThis.cancelAnimationFrame(frame)
          if (last !== undefined && last !== null) {
            try {
              if (dock.getAttribute('data-dsa-fit') === last) dock.removeAttribute('data-dsa-fit')
            } catch {
              // Styling is cosmetic.
            }
          }
        }
      }, [])
    }
    function Indicator({ store, t, rtlOf, act }) {
      const snapshot = useStore(store)
      const rtl = rtlOf()
      const view = classify(snapshot.status, snapshot.failures)
      const stateText = `${t('brand')} · ${t(`state.${view.key}`)}`
      const playingAt = snapshot.status?.sounds?.playing?.startedAt ?? null
      const rootRef = React.useRef(null)
      useDockFit(rootRef)
      // The stop glyph sits outside the pill's flow, so showing/hiding it never
      // reflows the dock. It stays a moment after the cue ends so a short chime
      // does not make it flash.
      const [showStop, setShowStop] = React.useState(false)
      // Pressing stop hides the control at once; otherwise it lingers 1.5 s so a
      // short chime does not make it flash.
      const [stoppedByUser, setStoppedByUser] = React.useState(false)
      React.useEffect(() => {
        if (playingAt !== null) {
          setStoppedByUser(false)
          setShowStop(true)
          return undefined
        }
        if (stoppedByUser) {
          setShowStop(false)
          return undefined
        }
        const timer = globalThis.setTimeout(() => setShowStop(false), 1_500)
        return () => globalThis.clearTimeout(timer)
      }, [playingAt, stoppedByUser])
      return h(
        React.Fragment,
        null,
        stylesheet === null ? h('style', { key: 'css' }, CSS) : null,
        h(
          'span',
          {
            ref: rootRef,
            className: 'dsa-pill dsa-root',
            'data-dsa-anchor': 'stay-awake',
            'data-dsa-build': CLIENT_BUILD,
            'data-expanded': snapshot.open === true ? 'true' : 'false',
            dir: rtl ? 'rtl' : 'ltr',
            title: `${stateText} · build ${CLIENT_BUILD}`,
            'aria-label': stateText,
            onClick: () => store.toggle(),
          },
          h(
            'button',
            {
              type: 'button',
              className: 'dsa-pill-main',
              title: stateText,
              'aria-label': stateText,
              'aria-expanded': snapshot.open === true,
              'aria-haspopup': 'dialog',
              onClick: (event) => {
                event.stopPropagation()
                store.toggle()
              },
            },
            h(Moon, { key: 'icon', color: toneColor(view.tone) }),
            h('span', { key: 'label', className: 'dsa-label' }, stateText),
          ),
          view.tone === 'idle'
            ? null
            : h('span', {
                key: 'dot',
                className: 'dsa-dot',
                'aria-hidden': true,
                style: { background: toneColor(view.tone) },
              }),
          // The slot is always rendered, so showing/hiding the stop control
          // never changes the pill width (it used to reflow the dock row).
          h(
            'span',
            { className: 'dsa-pill-slot', 'aria-hidden': showStop ? undefined : 'true' },
            showStop
              ? h('button', {
                  type: 'button',
                  className: 'dsa-pill-stop dsa-tip',
                  'data-tip': t('sounds.stop'),
                  title: t('sounds.stop'),
                  'aria-label': t('sounds.stop'),
                  onClick: (event) => {
                    event.stopPropagation()
                    setStoppedByUser(true)
                    setShowStop(false)
                    act({ action: 'stop-sound' })
                  },
                }, h(StopIcon))
              : null,
          ),
        ),
      )
    }
