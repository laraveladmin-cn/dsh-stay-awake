// Sound settings view extracted from Panel.
    function SoundsView(props) {
      const {
        t, rtl, viewDir, setViewDir, panelRef, store, status, stylesheet, fileInputs, preview,
        audition, resetCue, restoreCue, uploadCue, stopCue,
      } = props
        const admin = status !== null && typeof status === 'object' && status.sounds !== null && typeof status.sounds === 'object'
          ? status.sounds
          : null
        const playing = admin !== null ? (admin.playing ?? null) : null
        const sources = admin !== null && admin.sources !== null && typeof admin.sources === 'object' ? admin.sources : {}
        const rows = [['success', t('panel.testSuccess')], ['error', t('panel.testError')], ['question', t('panel.testQuestion')]]
        return h(
          'div',
          {
            className: `dsa-panel dsa-view dsa-view-${viewDir} dsa-sounds-view`,
            key: 'sounds-view',
            role: 'dialog',
            'aria-label': t('sounds.title'),
            ref: panelRef,
            dir: rtl ? 'rtl' : 'ltr',
          },
          stylesheet === null ? h('style', { key: 'css' }, CSS) : null,
          h(
            'div',
            { className: 'dsa-head', key: 'head' },
            h(
              'span',
              { className: 'dsa-head-label', style: { gap: '6px' } },
              h('button', {
                type: 'button',
                className: 'dsa-icon-link dsa-tip',
                'data-tip': t('support.back'),
                title: t('support.back'),
                'aria-label': t('support.back'),
                onClick: () => {
                  setViewDir('back')
                  store.set({ sounds: false })
                },
              }, h(BackIcon, { rtl })),
              h(SpeakerIcon),
              t('sounds.title'),
            ),
          ),
          h('div', { className: 'dsa-rule', key: 'rule' }),
          admin === null
            ? h('div', { className: 'dsa-note dsa-error', key: 'unsupported' }, t('panel.staleHost'))
            : rows.map(([kind, label]) => {
              const source = sources[kind] ?? { custom: false, name: '' }
              const previewing = preview !== null && preview.kind === kind
              const hostPlaying = !previewing && playing !== null && playing.kind === kind
              const isActive = previewing || hostPlaying
              const isPaused = previewing ? preview.paused : (hostPlaying && playing.paused === true)
              const isPlaying = isActive && !isPaused
              const testLabel = isActive
                ? (isPaused ? t('sounds.play') : t('sounds.pause'))
                : t('panel.testSound')
              return h(
                'div',
                { className: 'dsa-sound-row', key: kind },
                h(
                  'div',
                  { className: 'dsa-sound-info' },
                  h('span', { className: 'dsa-sound-label' }, label),
                  h('span', { className: 'dsa-sound-name', title: source.name },
                    source.custom ? source.name : `${t('sounds.builtin')} · ${source.name}`,
                    isActive
                      ? h('span', { className: 'dsa-playing' }, ` · ${t(isPaused ? 'sounds.paused' : 'sounds.playing')}`)
                      : null),
                ),
                h(
                  'div',
                  { className: 'dsa-sound-actions' },
                  h('button', {
                    type: 'button',
                    className: 'dsa-tab',
                    title: `${t('sounds.choose')} — ${label}`,
                    onClick: () => fileInputs.current?.[kind]?.click?.(),
                  }, t('sounds.choose')),
                  h('button', {
                    type: 'button',
                    className: 'dsa-tab',
                    title: `${testLabel} — ${label}`,
                    onClick: () => audition(kind, source.name),
                  }, testLabel),
                  source.custom
                    ? h('button', {
                        type: 'button',
                        className: 'dsa-tab',
                        title: `${t('sounds.reset')} — ${label}`,
                        onClick: () => resetCue(kind),
                      }, t('sounds.reset'))
                    : source.previous
                      ? h('button', {
                          type: 'button',
                          className: 'dsa-tab',
                          title: source.previous,
                          'data-tip': `${t('sounds.restorePrevious')} — ${source.previous}`,
                          onClick: () => restoreCue(kind),
                        }, t('sounds.restorePrevious'))
                      : null,
                ),
                h('input', {
                  key: `file:${kind}`,
                  type: 'file',
                  accept: 'audio/*,.wav,.mp3,.m4a,.ogg,.aiff,.aif,.flac',
                  style: { display: 'none' },
                  ref: (element) => { fileInputs.current[kind] = element },
                  onChange: (event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (file) uploadCue(kind, file)
                  },
                }),
              )
            }),
          admin === null
            ? null
            : h(
                'div',
                { className: 'dsa-sound-stop-row', key: 'stop' },
                playing !== null
                  ? h('button', {
                      type: 'button',
                      className: 'dsa-sound-stop-btn',
                      title: t('sounds.stop'),
                      onClick: stopCue,
                    }, h(StopIcon), t('sounds.stop'))
                  : null,
              ),
          h(
            'div',
            { className: 'dsa-foot', key: 'foot' },
            h('span', { className: 'dsa-grow' }),
            h('a', {
              className: 'dsa-icon-link dsa-tip',
              href: REPO_URL,
              target: '_blank',
              rel: 'noreferrer noopener',
              title: t('panel.repo'),
              'aria-label': t('panel.repo'),
              'data-tip': t('panel.repo'),
              onClick: (event) => event.stopPropagation(),
            }, h(RepoIcon)),
            status && typeof status.version === 'string'
              ? h('a', {
                  className: 'dsa-version',
                  dir: 'ltr',
                  href: `${NPM_URL}${status.version}`,
                  target: '_blank',
                  rel: 'noreferrer noopener',
                  title: t('panel.npm'),
                  'aria-label': t('panel.npm'),
                  onClick: (event) => event.stopPropagation(),
                }, `v${status.version}`)
              : null,
          ),
        )
    }
