// Plugin apply(): locale selection, polling and slot registration.
    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const store = createStore()

        const dshLocale = () => {
          try {
            return ctx.locale.getLocale().active
          } catch {
            return null
          }
        }
        /** Collapse any spelling of a language onto the one dictionary we ship. */
        const normalizeLocale = (raw) => {
          if (typeof raw !== 'string') return null
          const tag = raw.trim().toLowerCase().replaceAll('_', '-')
          if (tag === '') return null
          if (LOCALE_ALIASES[tag] !== undefined) return LOCALE_ALIASES[tag]
          const base = tag.split('-')[0]
          return LOCALE_ALIASES[base] ?? null
        }
        /** Follow DSH unless the popover stores an override; unknown → English. */
        const effectiveLocale = () => {
          const override = store.get().status?.language
          return normalizeLocale(override) ?? normalizeLocale(dshLocale()) ?? 'en'
        }
        const t = (key) => {
          const dict = DICTS[effectiveLocale()] ?? DICTS.en
          return dict[key] ?? DICTS.en[key] ?? key
        }
        const rtlOf = () => RTL_LOCALES.includes(effectiveLocale())
        /**
         * `native（translated）`, the convention the reference admin UI uses:
         * the native name always shows, and the current interface language's
         * name is added when it differs (English（英语）).
         */
        const languageOptionLabel = (id) => {
          const native = LANGUAGE_LABELS[id] ?? id
          const table = LANGUAGE_NAMES[effectiveLocale()] ?? LANGUAGE_NAMES.en ?? {}
          const translated = table[id]
          return typeof translated === 'string' && translated.trim() !== '' && translated !== native
            ? `${native}（${translated}）`
            : native
        }
        const followOption = () => {
          const native = normalizeLocale(dshLocale())
          return native === null
            ? t('panel.languageFollow')
            : `${t('panel.languageFollow')} · ${languageOptionLabel(native)}`
        }
        /** Localized currency name via Intl, with the code as a stable suffix. */
        const currencyLabel = (code) => {
          try {
            const locale = effectiveLocale()
            const tag = locale === 'zh-Hant' ? 'zh-TW' : locale === 'zh' ? 'zh-CN' : locale
            const name = new globalThis.Intl.DisplayNames([tag], { type: 'currency' }).of(code)
            if (typeof name === 'string' && name.trim() !== '' && name !== code) return `${name}（${code}）`
          } catch {
            // Older runtimes without Intl.DisplayNames fall back to the code.
          }
          return code
        }

        if (stylesheet !== null) {
          ctx.effect(() => stylesheet.insert(CSS), 'stay-awake: styles')
        }

        // The DSH locale is one input to `effectiveLocale()`; this subscription
        // bumps `localeRevision` so a DSH language switch re-renders the pill and
        // the panel even when the popover stores an override.
        ctx.effect(() => {
          try {
            return ctx.locale.subscribe(() => store.set({ localeRevision: store.get().localeRevision + 1 }))
          } catch {
            return undefined
          }
        }, 'stay-awake: locale')

        // One poller for the whole page: several sessions share one state.
        ctx.effect(() => {
          let cancelled = false
          let timer = null
          let delay = POLL_MIN_MS

          async function poll() {
            if (cancelled) return
            if (globalThis.document?.visibilityState === 'hidden') {
              timer = globalThis.setTimeout(poll, POLL_MAX_MS)
              return
            }
            try {
              const response = await globalThis.fetch(ROUTE, {
                credentials: 'same-origin',
                headers: { accept: 'application/json' },
              })
              if (!response.ok) throw new Error(`HTTP ${response.status}`)
              const value = await response.json()
              if (cancelled) return
              delay = value?.sounds?.playing ? 400 : POLL_MIN_MS
              const before = store.get().status
              const clearStale = store.get().notice === 'stale' && value.protocol === PROTOCOL
              store.set({ status: value, failures: 0, ...(clearStale ? { notice: null, noticeStatus: null } : {}) })
              // The host performs the retry on its own clock, so the only way
              // to report it is a transition between two polls.
              const was = before && before.resume ? before.resume : null
              const now = value && value.resume ? value.resume : null
              if (was !== null && now !== null && was.state !== now.state) {
                if (was.state !== 'retrying' && now.state === 'idle' && now.retries > was.retries) flashNotice('resumeRetried', null)
                else if (was.state !== 'failed' && now.state === 'failed') flashNotice('resumeFailed', null)
              }
            } catch {
              if (cancelled) return
              delay = Math.min(Math.max(delay * 2, POLL_MIN_MS), POLL_MAX_MS)
              store.set({ failures: store.get().failures + 1 })
            }
            if (cancelled) return
            timer = globalThis.setTimeout(poll, delay)
          }

          poll()

          const onVisibility = () => {
            if (globalThis.document?.visibilityState !== 'visible') return
            if (timer !== null) globalThis.clearTimeout(timer)
            delay = POLL_MIN_MS
            poll()
          }
          globalThis.document?.addEventListener('visibilitychange', onVisibility)

          return () => {
            cancelled = true
            if (timer !== null) globalThis.clearTimeout(timer)
            globalThis.document?.removeEventListener('visibilitychange', onVisibility)
          }
        }, 'stay-awake: status polling')

        let noticeTimer = null
        function flashNotice(notice, noticeStatus) {
          if (noticeTimer !== null) globalThis.clearTimeout(noticeTimer)
          noticeTimer = null
          store.set({ notice, noticeStatus })
          // `stale` and `failed` stay until the next action; everything else is
          // an acknowledgement of a click and clears itself.
          if (notice !== 'stale' && notice !== 'failed') {
            noticeTimer = globalThis.setTimeout(() => {
              noticeTimer = null
              store.set({ notice: null, noticeStatus: null })
            }, 2500)
          }
        }

        /**
         * `test-sound` answers with whether a player was spawned, so the note
         * says what happened instead of claiming a preference was saved.
         */
        function noticeFor(body, value) {
          if (body?.action !== 'test-sound') return 'saved'
          if (value?.testSound === 'unavailable') return 'testUnavailable'
          // Pause/resume is visible in the button itself; do not flash a toast.
          if (value?.testSound === 'paused' || value?.testSound === 'resumed') return null
          return 'testPlayed'
        }

        async function act(body) {
          let statusCode = 'network'
          try {
            const response = await globalThis.fetch(ROUTE, {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'content-type': 'application/json', accept: 'application/json' },
              body: JSON.stringify(body),
            })
            statusCode = String(response.status)
            if (!response.ok) {
              let reason = null
              try {
                reason = (await response.json())?.error ?? null
              } catch {
                reason = null
              }
              throw new Error(reason === 'invalid-action' ? 'stale-host' : `HTTP ${response.status}`)
            }
            const value = await response.json()
            store.set({ status: value, failures: 0 })
            const notice = noticeFor(body, value)
            if (notice !== null) flashNotice(notice, null)
          } catch (error) {
            const stale = error instanceof Error && error.message === 'stale-host'
            flashNotice(stale ? 'stale' : 'failed', statusCode)
          }
        }

        ctx.slots.inject('conversation.chat.assistant-actions', () =>
          ctx.slots.register(
            { name: 'conversation.chat.assistant-actions', id: 'stay-awake-cost', order: 50 },
            function MessageCostAction(props) {
              return h(CostMessageAction, { ...props, store, t })
            },
          ),
        )

        ctx.slots.inject('conversation.chat.turnTail', () =>
          ctx.slots.register(
            { name: 'conversation.chat.turnTail', id: 'stay-awake-cost', order: 50 },
            function TurnCost(props) {
              return h(CostTurnTail, { ...props, store, t })
            },
          ),
        )

        ctx.slots.inject('conversation.composer.dock', () =>
          ctx.slots.register(
            { name: 'conversation.composer.dock', id: 'cost', order: 2 },
            function DockCost(props) {
              return h(CostDock, { ...props, store, t, localeTag: effectiveLocale })
            },
          ),
        )

        ctx.slots.inject('conversation.composer.dock', () =>
          ctx.slots.register(
            { name: 'conversation.composer.dock', id: 'stay-awake', order: 20 },
            function DockIndicator() {
              return h(Indicator, { store, t, rtlOf, act })
            },
          ),
        )

        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register(
            { name: 'shell.overlay', id: 'stay-awake-panel', order: 40 },
            function StayAwakePanel() {
              return h(Panel, { store, t, act, rtlOf, followOption, languageLabel: languageOptionLabel, currencyLabel, localeTag: effectiveLocale })
            },
          ),
        )
      },
    }
  },
})
