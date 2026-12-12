// Composer-dock stay-awake indicator.
    function Indicator({ store, t, rtlOf, act }) {
      const snapshot = useStore(store)
      const rtl = rtlOf()
      const view = classify(snapshot.status, snapshot.failures)
      const stateText = `${t('brand')} · ${t(`state.${view.key}`)}`
      const playingAt = snapshot.status?.sounds?.playing?.startedAt ?? null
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
