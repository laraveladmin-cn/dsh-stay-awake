// Stay-awake settings, support and sound entry view.
    function Panel({ store, t, act, rtlOf, followOption, languageLabel, currencyLabel, localeTag }) {
      const snapshot = useStore(store)
      const rtl = rtlOf()
      const open = snapshot.open === true
      const panelRef = React.useRef(null)
      // Support view: which donation channel tab is selected and which QR images
      // failed to load. Both live for the panel's lifetime, not the status poll.
      const [channelIndex, setChannelIndex] = React.useState(0)
      const [qrAttempt, setQrAttempt] = React.useState({})
      // Enlarged QR preview lives inside the app; nothing navigates to a browser
      // unless the user explicitly opens the original.
      const [zoom, setZoom] = React.useState(false)
      // Which way the last view swap went, so enter slides from the inline end
      // and back slides from the inline start.
      const [viewDir, setViewDir] = React.useState('forward')
      // Custom cue management: one hidden file input per kind, plus direct
      // status updates so a selection/stop is visible without waiting a poll.
      const fileInputs = React.useRef({})
      // The test button previews through an <audio> element so pause/resume is
      // real browser playback; OS-level SIGSTOP made afplay stutter.
      const previewRef = React.useRef(new Map())
      const [preview, setPreview] = React.useState(null) // { kind, paused }
      // Which cue the panel's test buttons audition: 'auto' follows the host's
      // current work-hours phase, the other values force one period.
      const [previewPeriod, setPreviewPeriod] = React.useState('auto')
      React.useEffect(() => () => {
        for (const audio of previewRef.current.values()) {
          try { audio.pause() } catch { /* ignore */ }
        }
        previewRef.current.clear()
      }, [])
      React.useEffect(() => {
        // Cached <audio> elements are keyed by cue source; switching the
        // preview period must drop them or the old source would keep playing.
        for (const audio of previewRef.current.values()) {
          try { audio.pause() } catch { /* ignore */ }
        }
        previewRef.current.clear()
        setPreview(null)
      }, [previewPeriod])
      const applyStatus = (value) => {
        if (value !== null && typeof value === 'object') store.set({ status: value, failures: 0 })
      }
      // Status poll may be up to 3 s away; after a cue starts/stops the popover
      // needs the fresh "playing" snapshot immediately.
      const refreshNow = () => {
        globalThis.fetch(ROUTE, { credentials: 'same-origin', headers: { accept: 'application/json' } })
          .then((response) => (response.ok ? response.json() : null))
          .then((value) => { if (value !== null) applyStatus(value) })
          .catch(() => {})
      }
      const refreshSoon = () => {
        globalThis.setTimeout(refreshNow, 250)
        globalThis.setTimeout(refreshNow, 900)
        globalThis.setTimeout(refreshNow, 1800)
      }
      const audition = (kind, name = '') => {
        // The period selector only exists while the schedule is on; after it is
        // switched off the test button must follow the host's auto choice again
        // instead of remembering a stale 'work' selection.
        const scheduleOn = snapshot.status !== null && typeof snapshot.status === 'object'
          && snapshot.status.sounds !== null && typeof snapshot.status.sounds === 'object'
          && snapshot.status.sounds.schedule !== null && typeof snapshot.status.sounds.schedule === 'object'
          && snapshot.status.sounds.schedule.enabled === true
        const source = !scheduleOn
          ? null
          : previewPeriod === 'work' ? 'builtin' : previewPeriod === 'other' ? 'custom' : null
        const cacheKey = `${kind}:${source ?? 'auto'}`
        const hostFallback = () => {
          const body = { action: 'test-sound', kind }
          if (source !== null) body.source = source
          act(body).then(refreshSoon)
        }
        try {
          let audio = previewRef.current.get(cacheKey)
          if (audio === undefined) {
            const query = `view=cue&kind=${encodeURIComponent(kind)}&v=${encodeURIComponent(name)}${source === null ? '' : `&source=${source}`}`
            audio = new globalThis.Audio(`${ROUTE}?${query}`)
            audio.preload = 'auto'
            audio.addEventListener('ended', () => setPreview((current) => (current?.kind === kind ? null : current)))
            audio.addEventListener('pause', () => setPreview((current) => (current?.kind === kind ? { kind, paused: true } : current)))
            audio.addEventListener('play', () => setPreview({ kind, paused: false }))
            audio.addEventListener('error', () => {
              previewRef.current.delete(cacheKey)
              setPreview((current) => (current?.kind === kind ? null : current))
              hostFallback()
            })
            previewRef.current.set(cacheKey, audio)
          }
          if (preview !== null && preview.kind !== kind) {
            const other = previewRef.current.get(preview.kind)
            try { other?.pause?.() } catch { /* ignore */ }
          }
          if (audio.paused) {
            if (audio.ended === true) audio.currentTime = 0
            const started = audio.play()
            if (started !== undefined && typeof started.catch === 'function') {
              started.catch(() => { previewRef.current.delete(cacheKey); hostFallback() })
            }
            setPreview({ kind, paused: false })
          } else {
            audio.pause()
            setPreview({ kind, paused: true })
          }
        } catch {
          hostFallback()
        }
      }
      const notifyLocal = (key) => {
        store.set({ notice: key })
        globalThis.setTimeout(() => {
          if (store.get().notice === key) store.set({ notice: null })
        }, 2500)
      }
      const postSound = async (body) => {
        const response = await globalThis.fetch(ROUTE, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify(body),
        })
        const value = await response.json().catch(() => null)
        if (!response.ok || value === null) throw new Error('failed')
        applyStatus(value)
        refreshSoon()
        return value
      }
      const uploadCue = (kind, file) => {
        if (file.size > 5 * 1024 * 1024) return notifyLocal('soundTooLarge')
        const ext = (file.name.match(/\.[a-z0-9]+$/i)?.[0] ?? '').toLowerCase()
        if (!['.wav', '.mp3', '.m4a', '.ogg', '.aiff', '.aif', '.flac'].includes(ext)) return notifyLocal('soundBadFormat')
        const reader = new globalThis.FileReader()
        reader.onload = () => {
          const data = String(reader.result ?? '').split(',')[1] ?? ''
          postSound({ action: 'upload-sound', kind, name: file.name, data })
            .then(() => notifyLocal('soundSaved'))
            .catch(() => notifyLocal('soundUploadFailed'))
        }
        reader.onerror = () => notifyLocal('soundUploadFailed')
        reader.readAsDataURL(file)
      }
      const resetCue = (kind) => {
        postSound({ action: 'reset-sound', kind }).then(() => notifyLocal('soundSaved')).catch(() => notifyLocal('soundUploadFailed'))
      }
      const restoreCue = (kind) => {
        postSound({ action: 'restore-sound', kind }).then(() => notifyLocal('soundSaved')).catch(() => notifyLocal('soundUploadFailed'))
      }
      const stopCue = () => {
        postSound({ action: 'stop-sound' }).then(() => notifyLocal('soundStopped')).catch(() => notifyLocal('soundUploadFailed'))
      }
      // SoundsView validates the range before calling; the host validates again.
      const saveSchedule = (schedule) => postSound({ action: 'set-sound-schedule', ...schedule })
      const setSoundPerSession = (enabled) => postSound({ action: 'set-sound-per-session', enabled })

      // Reposition on open, on viewport changes, on composer scroll and when
      // the panel's own size changes (status rows, locale switch, notice).
      useLayoutEffect(() => {
        if (!open) return undefined
        const panel = panelRef.current
        if (panel === null) return undefined
        let frame = 0
        const schedule = () => {
          if (frame !== 0) return
          if (typeof globalThis.requestAnimationFrame === 'function') {
            frame = globalThis.requestAnimationFrame(() => {
              frame = 0
              placePanel(panel)
            })
          } else {
            placePanel(panel)
          }
        }
        placePanel(panel)
        // ResizeObserver already runs after layout and before paint. Reposition
        // synchronously here; deferring to the next animation frame paints one
        // frame at the old position first, which reads as the panel jumping.
        const observer = typeof globalThis.ResizeObserver === 'function'
          ? new globalThis.ResizeObserver(() => placePanel(panel))
          : null
        observer?.observe(panel)
        globalThis.window?.addEventListener('resize', schedule)
        globalThis.window?.addEventListener('scroll', schedule, true)
        return () => {
          observer?.disconnect()
          globalThis.window?.removeEventListener('resize', schedule)
          globalThis.window?.removeEventListener('scroll', schedule, true)
          if (frame !== 0 && typeof globalThis.cancelAnimationFrame === 'function') globalThis.cancelAnimationFrame(frame)
        }
      }, [open, snapshot.support, snapshot.sounds])
      const status = snapshot.status
      const now = useTick(open, status?.since, status?.manualUntil)
      const failures = snapshot.failures
      const view = classify(status, failures)
      const unreachable = status === null || failures >= UNKNOWN_AFTER_FAILURES
      const enabled = status === null ? true : status.enabled !== false
      const allowDisplaySleep = (status === null ? 'system' : status.scope) === 'system'
      const soundOn = status === null ? true : status.sound !== false
      const autoResumeOn = status === null ? true : status.autoResume !== false
      const languageOverride = status !== null && typeof status.language === 'string' && LANGUAGE_IDS.includes(status.language)
        ? status.language
        : null
      const resume = status !== null && status.resume !== null && typeof status.resume === 'object' ? status.resume : null
      const staleHost = status !== null && status.protocol !== PROTOCOL
      const counts = status && status.counts ? status.counts : { agents: 0, maintenance: 0, jobs: 0 }
      const holdForever = status !== null && status !== undefined && status.manualForever === true
      const holdLeft = !holdForever && status && typeof status.manualUntil === 'number' && status.manualUntil > now
        ? status.manualUntil - now
        : null
      const holdActive = holdForever || holdLeft !== null

      React.useEffect(() => {
        if (!open) return undefined
        // Portaled plugin layers (the timezone picker) live outside .dsa-panel;
        // they are still part of this popover and must not close it.
        const inPluginLayer = (target) => target !== null && typeof target.closest === 'function'
          && (target.closest('.dsa-panel') || target.closest('.dsa-root') || target.closest('.dsa-zoom') || target.closest('.dsa-zone-pop'))
        // The picker owns Escape while its portaled layer is open, even if the
        // focus has moved to the page body.
        const zonePopoverOpen = () => typeof document !== 'undefined' && document.querySelector('.dsa-zone-pop') !== null
        const onKey = (event) => {
          if (event.key !== 'Escape') return
          if (zonePopoverOpen()) return
          // Escape closes the enlarged preview first, the panel second.
          if (zoom) setZoom(false)
          else store.close()
        }
        const onPointerDown = (event) => {
          if (inPluginLayer(event.target)) return
          store.close()
        }
        globalThis.document?.addEventListener('keydown', onKey)
        globalThis.document?.addEventListener('mousedown', onPointerDown, true)
        return () => {
          globalThis.document?.removeEventListener('keydown', onKey)
          globalThis.document?.removeEventListener('mousedown', onPointerDown, true)
        }
      }, [open, store, zoom])

      if (!open) return null

      const resumeHint = resume === null
        ? t('panel.autoResumeHint')
        : resume.state === 'waiting'
          ? t('panel.resumeWaiting')
          : resume.state === 'retrying'
            ? t('panel.resumeRetrying')
            : resume.state === 'failed'
              ? t('panel.resumeFailed')
              : t('panel.autoResumeHint')

      const backend = backendInfo(t, status)
      const rows = [
        [t('detail.sources'), `${t('sources.agents')} ${counts.agents ?? 0} · ${t('sources.maintenance')} ${counts.maintenance ?? 0} · ${t('sources.jobs')} ${counts.jobs ?? 0}`],
        [t('detail.scope'), allowDisplaySleep ? t('scope.system') : t('scope.display')],
        [t('detail.backend'), backend.text, backend.raw],
        // Keep the duration and hold rows mounted with a placeholder when idle:
        // adding/removing them on hold/cancel changes the panel height (the
        // previous layout jump), even though neither is a new setting.
        [
          t('detail.since'),
          status && typeof status.since === 'number' && status.since > 0
            ? formatDuration(now - status.since)
            : t('unit.none'),
        ],
        [
          t('panel.hold'),
          holdForever
            ? t('panel.holdForever')
            : holdLeft !== null ? `${t('panel.holdLeft')} ${formatCountdown(holdLeft)}` : t('unit.none'),
        ],
      ]
      const reason = status !== null && !unreachable ? errorInfo(t, status) : null
      if (reason !== null) rows.push([t('detail.error'), reason.text, reason.raw])

      const notice = noticeStatus(t, snapshot)
      // Cost preferences live in the main status payload, so they can be edited
      // here as well as in the cost panel: closing the cost pill must never
      // leave the feature without a way back on.
      const costView = costSetting(store)

      const switchOf = (checked, onClick, label, extraDisabled = false) => h('button', {
        type: 'button',
        className: 'dsa-switch',
        role: 'switch',
        'aria-checked': checked,
        'aria-label': label,
        title: label,
        disabled: unreachable || extraDisabled,
        onClick,
      })

      if (snapshot.sounds === true) {
        return h(SoundsView, {
          t, rtl, viewDir, setViewDir, panelRef, store, status, stylesheet, fileInputs, preview,
          audition, resetCue, restoreCue, uploadCue, stopCue,
          switchOf, saveSchedule, setSoundPerSession, previewPeriod, setPreviewPeriod, localeTag,
        })
      }

      const supportMode = snapshot.support === true
      const channels = Array.isArray(status?.support)
        ? status.support.filter((channel) => channel !== null && typeof channel === 'object'
          && typeof channel.id === 'string' && typeof channel.image === 'string')
        : []
      const channelLabel = (channel) => {
        const key = `support.channel.${channel.id}`
        const translated = t(key)
        return translated !== key ? translated : (typeof channel.label === 'string' && channel.label !== '' ? channel.label : channel.id)
      }

      if (supportMode) {
        const index = Math.min(channelIndex, Math.max(0, channels.length - 1))
        const current = channels[index] ?? null
        // Each channel may list mirrors after its primary image (the primary is
        // the maintainer's own host; mirrors cover a slow or blocked network).
        // A failed load advances to the next URL instead of giving up.
        const sourcesOf = (channel) => [channel.image]
          .concat(Array.isArray(channel.fallbackImages) ? channel.fallbackImages : [])
          .filter((url) => typeof url === 'string' && url.trim() !== '')
        const sources = current === null ? [] : sourcesOf(current)
        const attempt = current === null ? 0 : (qrAttempt[current.id] ?? 0)
        const exhausted = current !== null && attempt >= sources.length
        const source = sources[Math.min(attempt, Math.max(0, sources.length - 1))]
        const panel = h(
          'div',
          {
            className: `dsa-panel dsa-view dsa-view-${viewDir}`,
            key: 'support-view',
            role: 'dialog',
            'aria-label': t('support.title'),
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
                  setZoom(false)
                  store.set({ support: false })
                },
              }, h(BackIcon, { rtl })),
              h(HeartIcon),
              t('support.title'),
            ),
          ),
          h('div', { className: 'dsa-rule', key: 'rule' }),
          h('p', { className: 'dsa-support-hint', key: 'hint' }, t('support.hint')),
          channels.length > 1
            ? h(
                'div',
                { className: 'dsa-tabs', key: 'tabs', role: 'tablist' },
                channels.map((channel, i) => h('button', {
                  key: channel.id,
                  type: 'button',
                  role: 'tab',
                  className: 'dsa-tab',
                  'aria-selected': i === index,
                  onClick: () => {
                    setChannelIndex(i)
                    setQrAttempt((previous) => ({ ...previous, [channel.id]: 0 }))
                  },
                }, channelLabel(channel))),
              )
            : null,
          current === null
            ? h('a', {
                key: 'empty',
                className: 'dsa-support-fallback',
                href: REPO_URL,
                target: '_blank',
                rel: 'noreferrer noopener',
              }, t('support.imageFailed'))
            : exhausted
              ? h('a', {
                  key: `fallback:${current.id}`,
                  className: 'dsa-support-fallback',
                  href: current.url ?? current.image,
                  target: '_blank',
                  rel: 'noreferrer noopener',
                }, t('support.imageFailed'))
              : h('button', {
                  key: `qr:${current.id}:${attempt}`,
                  type: 'button',
                  className: 'dsa-qr-wrap',
                  title: t('support.enlarge'),
                  'aria-label': `${channelLabel(current)} — ${t('support.enlarge')}`,
                  onClick: () => setZoom(true),
                }, h('span', { className: 'dsa-qr-box' }, h('img', {
                  className: 'dsa-qr dsa-qr-swap',
                  src: source,
                  alt: channelLabel(current),
                  loading: 'lazy',
                  decoding: 'async',
                  referrerPolicy: 'no-referrer',
                  onError: () => setQrAttempt((previous) => ({ ...previous, [current.id]: (previous[current.id] ?? 0) + 1 })),
                }))),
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
        const layer = zoom && current !== null
          ? h(
              'div',
              {
                className: 'dsa-zoom',
                role: 'dialog',
                'aria-modal': 'true',
                'aria-label': `${channelLabel(current)} — ${t('support.enlarge')}`,
                onClick: () => setZoom(false),
              },
              h('img', {
                className: 'dsa-zoom-img',
                src: source,
                alt: channelLabel(current),
                referrerPolicy: 'no-referrer',
                onClick: (event) => event.stopPropagation(),
              }),
              h(
                'div',
                { className: 'dsa-zoom-bar', onClick: (event) => event.stopPropagation() },
                h('button', {
                  type: 'button',
                  className: 'dsa-zoom-btn',
                  onClick: () => setZoom(false),
                }, t('support.close')),
                h('a', {
                  className: 'dsa-zoom-btn',
                  href: current.url ?? current.image,
                  target: '_blank',
                  rel: 'noreferrer noopener',
                }, t('support.openOriginal')),
              ),
            )
          : null
        return h(React.Fragment, null, panel, layer)
      }

      return h(
        'div',
        {
          className: `dsa-panel dsa-view dsa-view-${viewDir}`,
          key: 'settings-view',
          role: 'dialog',
          'aria-label': t('brand'),
          ref: panelRef,
          dir: rtl ? 'rtl' : 'ltr',
        },
        stylesheet === null ? h('style', { key: 'css' }, CSS) : null,
        h(
          'div',
          { className: 'dsa-head', key: 'head' },
          h(
            'span',
            { className: 'dsa-head-label' },
            h(Moon, { key: 'icon', color: toneColor(view.tone) }),
            t('brand'),
          ),
          h('span', { className: 'dsa-head-value' }, h('span', { className: 'dsa-state', dir: 'auto' }, t(`state.${view.key}`))),
        ),
        h('div', { className: 'dsa-rule', key: 'rule' }),
        staleHost || snapshot.notice === 'stale'
          ? h('div', { className: 'dsa-note dsa-error', key: 'stale' }, t('panel.staleHost'))
          : null,
        unreachable
          ? h('div', { className: 'dsa-note dsa-error', key: 'unreachable' }, t('hint.unreachable'))
          : h(
              'dl',
              { className: 'dsa-grid', key: 'grid' },
              rows.flatMap(([key, value, tip], index) => [
                h('dt', { key: `k${index}`, className: 'dsa-key' }, key),
                h('dd', { key: `v${index}`, className: 'dsa-val', title: tip ?? value, dir: 'auto' }, value),
              ]),
            ),
        h(
          'div',
          { className: 'dsa-section', key: 'switches' },
          h(
            'div',
            { className: 'dsa-row' },
            h('span', { className: 'dsa-grow' }, t('panel.enabled')),
            switchOf(enabled, () => act({ action: 'set-enabled', enabled: !enabled }), t('panel.enabled')),
          ),
          h(
            'div',
            { className: 'dsa-row' },
            h('span', { className: 'dsa-grow' },
              h('div', null, t('panel.allowDisplaySleep')),
              h('div', { className: 'dsa-sub' }, t('panel.allowDisplaySleepHint')),
            ),
            switchOf(allowDisplaySleep, () => act({ action: 'set-scope', scope: allowDisplaySleep ? 'display' : 'system' }), t('panel.allowDisplaySleep')),
          ),
          h(
            'div',
            { className: 'dsa-row' },
            h('span', { className: 'dsa-grow' }, t('panel.sound')),
            h(
              'span',
              {
                className: 'dsa-choices',
                role: 'group',
                'aria-label': t('panel.testSound'),
                title: t('panel.testSound'),
              },
              [['success', 'panel.testSuccess'], ['error', 'panel.testError'], ['question', 'panel.testQuestion']]
                .map(([kind, key]) => h('button', {
                  key: kind,
                  type: 'button',
                  className: 'dsa-choice',
                  disabled: unreachable || staleHost,
                  title: `${t('panel.testSound')} · ${t(key)}`,
                  onClick: () => audition(kind),
                }, t(key))),
            ),
            switchOf(soundOn, () => act({ action: 'set-sound', enabled: !soundOn }), t('panel.sound')),
          ),
          h(
            'div',
            { className: 'dsa-row' },
            h('span', { className: 'dsa-grow' }, t('sounds.title')),
            h('button', {
              type: 'button',
              className: 'dsa-tab',
              title: t('sounds.title'),
              disabled: unreachable || staleHost || status?.sounds?.customAllowed !== true,
              onClick: () => {
                setViewDir('forward')
                store.set({ support: false, sounds: true })
              },
            }, t('sounds.manage')),
          ),
          h(
            'div',
            { className: 'dsa-row' },
            h('span', { className: 'dsa-grow' },
              h('div', null, t('panel.autoResume')),
              h('div', { className: 'dsa-sub' }, resumeHint),
            ),
            switchOf(autoResumeOn, () => act({ action: 'set-auto-resume', enabled: !autoResumeOn }), t('panel.autoResume'), staleHost),
          ),
          h(
            'div',
            { className: 'dsa-row' },
            h('span', { className: 'dsa-grow' },
              h('div', null, t('cost.enabled')),
              h('div', { className: 'dsa-sub' }, enabled ? t('cost.panelHint') : t('cost.masterHint')),
            ),
            switchOf(costView.enabled, () => act({ action: 'set-cost-enabled', enabled: !costView.enabled }), t('cost.enabled'), !enabled),
          ),
          // All preference rows stay mounted while "Cost statistics" is off:
          // unmounting them changed the fit-content panel height on every
          // toggle, which made the card visibly jump. They are merely disabled.
          h(React.Fragment, { key: 'cost-preferences' },
            h(
              'div',
              { className: 'dsa-row' },
              h('span', { className: 'dsa-grow' }, t('cost.animation')),
              h(
                'select',
                {
                  className: 'dsa-select',
                  value: costView.animation,
                  disabled: unreachable || staleHost || !costView.enabled,
                  'aria-label': t('cost.animation'),
                  title: t('cost.animation'),
                  onChange: (event) => act({ action: 'set-cost-animation', animation: event.target.value }),
                },
                [
                  ['smooth', t('cost.animationSmooth')],
                  ['roll', t('cost.animationRoll')],
                  ['none', t('cost.animationNone')],
                ].map(([mode, label]) => h('option', { key: mode, value: mode }, label)),
              ),
            ),
            h(
              'div',
              { className: 'dsa-row' },
              h('span', { className: 'dsa-grow' }, t('cost.displayMode')),
              h(
                'select',
                {
                  className: 'dsa-select',
                  value: costView.display,
                  disabled: unreachable || staleHost || !costView.enabled,
                  'aria-label': t('cost.displayMode'),
                  title: t('cost.displayMode'),
                  onChange: (event) => act({ action: 'set-display', display: event.target.value }),
                },
                [
                  ['both', t('cost.displayBoth')],
                  ['money', t('cost.displayMoney')],
                  ['points', t('cost.displayPoints')],
                ].map(([mode, label]) => h('option', { key: mode, value: mode }, label)),
              ),
            ),
            h(
              'div',
              { className: 'dsa-row' },
              h('span', { className: 'dsa-grow' }, t('cost.currency')),
              h(
                'select',
                {
                  className: 'dsa-select',
                  value: costView.currency,
                  disabled: unreachable || staleHost || !costView.enabled,
                  'aria-label': t('cost.currency'),
                  title: t('cost.currency'),
                  onChange: (event) => act({ action: 'set-currency', currency: event.target.value }),
                },
                COST_CURRENCY_CODES.map((code) => h('option', { key: code, value: code }, currencyLabel(code))),
              ),
            ),
            h(
              'div',
              { className: 'dsa-row' },
              h('span', { className: 'dsa-grow' }, t('cost.subagents')),
              h(
                'select',
                {
                  className: 'dsa-select',
                  value: costView.subagents,
                  disabled: unreachable || staleHost || !costView.enabled,
                  'aria-label': t('cost.subagents'),
                  title: t('cost.subagents'),
                  onChange: (event) => act({ action: 'set-cost-subagents', mode: event.target.value }),
                },
                [['aggregate', t('cost.aggregate')], ['self-only', t('cost.selfOnly')]]
                  .map(([mode, label]) => h('option', { key: mode, value: mode }, label)),
              ),
            )),
          h(
            'div',
            { className: 'dsa-row' },
            h('span', { className: 'dsa-grow dsa-row-label' }, h(LanguageIcon), t('panel.language')),
            h(
              'select',
              {
                className: 'dsa-select',
                value: languageOverride ?? '',
                disabled: unreachable || staleHost,
                'aria-label': t('panel.language'),
                title: t('panel.language'),
                onChange: (event) => {
                  const next = event.target.value
                  act({ action: 'set-language', language: next === '' ? null : next })
                },
              },
              h('option', { value: '' }, followOption()),
              LANGUAGE_IDS.map((id) => h('option', { key: id, value: id }, languageLabel(id))),
            ),
          ),
        ),
        h(
          'div',
          { className: 'dsa-section', key: 'hold' },
          h('div', { className: 'dsa-sub' }, t('panel.hold')),
          h(
            'div',
            { className: 'dsa-actions' },
            ...[
              [30, 'panel.hold30'],
              [120, 'panel.hold120'],
              [240, 'panel.hold240'],
              [480, 'panel.hold480'],
            ].map(([minutes, label]) => h('button', {
              key: label,
              type: 'button', className: 'dsa-button',
              disabled: unreachable || staleHost || !enabled,
              title: enabled ? undefined : t('panel.holdDisabled'),
              onClick: () => act({ action: 'hold', minutes }),
            }, t(label))),
            h('button', {
              key: 'hold-forever',
              type: 'button', className: 'dsa-button',
              disabled: unreachable || staleHost || !enabled,
              title: enabled ? undefined : t('panel.holdDisabled'),
              onClick: () => act({ action: 'hold-forever' }),
            }, t('panel.holdForever')),
            // Always mounted (disabled when no hold is active) so showing or
            // hiding Cancel never changes the button row's width or wraps it.
            h('button', {
              key: 'hold-cancel',
              type: 'button', className: 'dsa-button',
              disabled: !holdActive || unreachable || staleHost,
              onClick: () => act({ action: 'cancel-hold' }),
            }, t('panel.holdCancel')),
          ),
        ),
        h(
          'div',
          { className: 'dsa-foot', key: 'foot' },
          h('span', {
            className: 'dsa-grow dsa-status',
            title: notice === null ? t('panel.advanced') : notice.text,
          },
          h('span', {
            // Always in flow: it is the widest row in most panels, so keeping
            // it mounted is what keeps the fit-content width steady.
            className: 'dsa-status-hint',
            dir: 'auto',
            'data-hidden': notice === null ? undefined : 'true',
          }, t('panel.advanced')),
          h('span', {
            className: `dsa-status-note${notice === null ? '' : notice.tone === 'error' ? ' dsa-error' : ' dsa-ok'}`,
            dir: 'auto',
            'data-visible': notice === null ? 'false' : 'true',
            role: 'status',
            'aria-live': 'polite',
          }, notice === null ? '' : notice.text)),
          staleHost
            ? null
            : h('button', {
                type: 'button',
                className: 'dsa-icon-link dsa-tip',
                'data-tip': t('support.open'),
                title: t('support.open'),
                'aria-label': t('support.open'),
                onClick: (event) => {
                  event.stopPropagation()
                  setViewDir('forward')
                  setChannelIndex(0)
                  store.set({ support: true, sounds: false })
                },
              }, h(HeartIcon)),
          h('a', {
            className: 'dsa-icon-link dsa-tip',
            href: REPO_URL,
            target: '_blank',
            rel: 'noreferrer noopener',
            title: t('panel.repo'),
            'aria-label': t('panel.repo'),
            'data-tip': t('panel.repo'),
            onClick: (event) => event.stopPropagation(),
          }, h(RepoIcon, null)),
          status && typeof status.version === 'string'
            ? h('a', {
                className: 'dsa-version dsa-tip',
                dir: 'ltr',
                'data-tip': t('panel.npm'),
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
