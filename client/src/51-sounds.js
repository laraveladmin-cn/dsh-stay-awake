// Sound settings view extracted from Panel.
    // IANA zones are only listed when the engine can enumerate them; the panel
    // still works with the host-follow option alone (config can override).
    let SOUND_ZONES = null
    function soundZones() {
      if (SOUND_ZONES !== null) return SOUND_ZONES
      try {
        const zones = globalThis.Intl.supportedValuesOf('timeZone')
        // `supportedValuesOf` omits UTC on current engines even though Intl
        // accepts it; servers and remote setups often want exactly UTC.
        SOUND_ZONES = Array.isArray(zones) ? (zones.includes('UTC') ? zones : ['UTC', ...zones]) : ['UTC']
      } catch {
        SOUND_ZONES = ['UTC']
      }
      return SOUND_ZONES
    }

    const SOUND_CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/u
    function isSoundClock(value) {
      return typeof value === 'string' && SOUND_CLOCK.test(value)
    }

    // Weekday chips use the interface language rather than seven new i18n
    // keys; the fallback covers engines without Intl weekday data.
    const SOUND_WEEKDAY_FALLBACK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    const SOUND_WEEKDAY_CACHE = new Map()
    function soundWeekdayLabels(localeTag) {
      const tag = typeof localeTag === 'string' && localeTag !== '' ? localeTag : 'en'
      const cached = SOUND_WEEKDAY_CACHE.get(tag)
      if (cached !== undefined) return cached
      const labels = []
      for (let day = 0; day < 7; day += 1) {
        try {
          labels.push(new globalThis.Intl.DateTimeFormat(tag, { weekday: 'short' })
            .format(new Date(Date.UTC(2026, 0, 4 + day))))
        } catch {
          labels.push(SOUND_WEEKDAY_FALLBACK[day])
        }
      }
      SOUND_WEEKDAY_CACHE.set(tag, labels)
      return labels
    }

    // Country labels follow the language picker: the native name always shows
    // and the current interface language's name is appended when it differs.
    // Intl.DisplayNames supplies the translated name; the native name comes from
    // the country's likely language via Intl.Locale. Both are cached because the
    // select rebuilds its 200+ options on every render.
    const SOUND_COUNTRY_CACHE = new Map()
    function soundCountryLocale(tag) {
      const value = typeof tag === 'string' && tag !== '' ? tag : 'en'
      return value === 'zh-Hant' ? 'zh-TW' : value === 'zh' ? 'zh-CN' : value
    }
    function soundCountryDisplayName(tag, code) {
      try {
        const name = new globalThis.Intl.DisplayNames([tag], { type: 'region' }).of(code)
        return typeof name === 'string' && name.trim() !== '' ? name : code
      } catch {
        return code
      }
    }
    function soundCountryNativeName(code) {
      try {
        const language = new globalThis.Intl.Locale(`und-${code}`).maximize().language
        const name = new globalThis.Intl.DisplayNames([language], { type: 'region' }).of(code)
        if (typeof name === 'string' && name.trim() !== '') return name
      } catch {
        // Older runtimes: fall back to the translated name.
      }
      return null
    }
    function soundCountryLabel(code, localeTag) {
      const tag = soundCountryLocale(localeTag)
      const key = `${tag}|${code}`
      const cached = SOUND_COUNTRY_CACHE.get(key)
      if (cached !== undefined) return cached
      const translated = soundCountryDisplayName(tag, code)
      const native = soundCountryNativeName(code) ?? translated
      // Same convention as the language picker: the native name always shows,
      // and the interface language's name is added only when it differs. 日本
      // reads 日本 in Chinese too, so it stays a single name.
      const label = native !== translated ? `${native}（${translated}）` : native
      SOUND_COUNTRY_CACHE.set(key, label)
      return label
    }
    /** Localized alphabetical order, falling back to the host's code order. */
    function soundCountryOrder(codes, localeTag) {
      const list = Array.isArray(codes) ? [...codes] : []
      const tag = soundCountryLocale(localeTag)
      try {
        return list.sort((left, right) => soundCountryLabel(left, localeTag).localeCompare(soundCountryLabel(right, localeTag), tag))
      } catch {
        return list
      }
    }

    // A native select with hundreds of options is unusable in a 380px panel.
    // The pickers filter by a search box, cap the rendered rows and pin the
    // current choice; offsets are computed lazily and cached.
    const SOUND_ZONE_RESULTS = 40
    const SOUND_ZONE_OFFSETS = new Map()

    function soundZoneOffset(zone) {
      if (typeof zone !== 'string' || zone === '') return ''
      const cached = SOUND_ZONE_OFFSETS.get(zone)
      if (cached !== undefined) return cached
      let label = ''
      try {
        const parts = new globalThis.Intl.DateTimeFormat('en-GB', {
          timeZone: zone,
          timeZoneName: 'longOffset',
        }).formatToParts(new Date())
        const name = parts.find((part) => part.type === 'timeZoneName')?.value ?? ''
        label = name === 'GMT' ? 'UTC' : name.replace('GMT', 'UTC')
      } catch {
        label = ''
      }
      SOUND_ZONE_OFFSETS.set(zone, label)
      return label
    }

    /**
     * Parse an offset query such as `+3`, `-05:30`, `UTC+03:00`, `GMT-4` or
     * `0330` into minutes east of UTC, or null when the query is not an offset.
     */
    function parseOffsetQuery(query) {
      let text = String(query ?? '').trim().toLowerCase().replace(/\s+/g, '')
      if (text.startsWith('utc')) text = text.slice(3)
      else if (text.startsWith('gmt')) text = text.slice(3)
      if (text === '') return null
      const match = /^([+-])?(\d{1,2})(?::?(\d{2}))?$/u.exec(text)
      if (match === null) return null
      const hours = Number(match[2])
      const minutes = match[3] === undefined ? 0 : Number(match[3])
      if (!Number.isFinite(hours) || !Number.isFinite(minutes) || minutes > 59) return null
      return (match[1] === '-' ? -1 : 1) * (hours * 60 + minutes)
    }

    /** Minutes east of UTC for a zone's current offset label, or null. */
    function soundZoneOffsetMinutes(zone) {
      const label = soundZoneOffset(zone)
      if (label === '') return null
      if (label === 'UTC') return 0
      const match = /^UTC([+-])(\d{1,2})(?::(\d{2}))?$/u.exec(label)
      if (match === null) return null
      const hours = Number(match[2])
      const minutes = match[3] === undefined ? 0 : Number(match[3])
      return (match[1] === '-' ? -1 : 1) * (hours * 60 + minutes)
    }

    function filterSoundZones(zones, query) {
      const raw = String(query ?? '').trim()
      const needle = raw.toLowerCase().replaceAll('_', ' ')
      if (needle === '') return zones.slice(0, SOUND_ZONE_RESULTS)
      const offset = parseOffsetQuery(raw)
      const found = []
      for (const zone of zones) {
        const byName = zone.toLowerCase().replaceAll('_', ' ').includes(needle)
        const byOffset = offset !== null && soundZoneOffsetMinutes(zone) === offset
        if (byName || byOffset) found.push(zone)
        if (found.length >= SOUND_ZONE_RESULTS) break
      }
      return found
    }

    /** Search text for a country: both labels, the English name and the code. */
    const SOUND_COUNTRY_QUERY_CACHE = new Map()
    function soundCountrySearchText(code, localeTag) {
      const tag = soundCountryLocale(localeTag)
      const key = `${tag}|${code}`
      const cached = SOUND_COUNTRY_QUERY_CACHE.get(key)
      if (cached !== undefined) return cached
      const text = [
        soundCountryLabel(code, localeTag),
        code,
        soundCountryDisplayName(tag, code),
        soundCountryNativeName(code) ?? '',
        soundCountryDisplayName('en', code),
      ].join(' ').toLowerCase()
      SOUND_COUNTRY_QUERY_CACHE.set(key, text)
      return text
    }

    function filterSoundCountries(codes, query, localeTag) {
      const list = Array.isArray(codes) ? codes : []
      const needle = String(query ?? '').trim().toLowerCase()
      // The country list is ~200 entries: unlike the ~400 time zones it fits in
      // the popover without a row cap, so the opened list shows every country.
      if (needle === '') return list
      return list.filter((code) => soundCountrySearchText(code, localeTag).includes(needle))
    }

    function soundZonePopStyle(rect) {
      const viewportWidth = Number(globalThis.innerWidth) > 0 ? globalThis.innerWidth : 1024
      const viewportHeight = Number(globalThis.innerHeight) > 0 ? globalThis.innerHeight : 768
      const margin = 12
      const gap = 4
      const width = Math.max(180, Math.min(340, viewportWidth - margin * 2))
      const left = Math.max(margin, Math.min(rect.left, viewportWidth - width - margin))
      const spaceBelow = viewportHeight - rect.bottom - gap - margin
      const spaceAbove = rect.top - gap - margin
      // Fixed height once opened: filtering only swaps list rows, so the search
      // box and the surrounding form never move while typing.
      const desiredHeight = 320
      const below = spaceBelow >= desiredHeight || spaceBelow >= spaceAbove
      const height = Math.max(160, Math.min(desiredHeight, below ? spaceBelow : spaceAbove))
      return below
        ? { position: 'fixed', left, top: rect.bottom + gap, width, height }
        : { position: 'fixed', left, bottom: viewportHeight - rect.top + gap, width, height }
    }

    function soundEventInside(node, target) {
      return node !== null && node !== undefined && typeof node.contains === 'function' && node.contains(target)
    }

    /**
     * Shared searchable popover for the timezone and country pickers: filters
     * by a search box, caps the rendered rows and pins the current choice.
     * `filter(query)` returns the matching `{ key, value, name, meta }`
     * options; `pinned` options always render first.
     */
    function SoundSearchPicker({
      t, rtl, label, title, value, triggerName, triggerMeta = '', pinned = [], filter,
      onSelect, disabled = false, searchPlaceholder, searchHint = '', emptyText, prepare,
    }) {
      const [open, setOpen] = React.useState(false)
      const [query, setQuery] = React.useState('')
      const [active, setActive] = React.useState(0)
      const [anchor, setAnchor] = React.useState(null)
      const triggerRef = React.useRef(null)
      const popRef = React.useRef(null)
      const inputRef = React.useRef(null)
      const listRef = React.useRef(null)

      React.useEffect(() => {
        if (disabled === true) setOpen(false)
      }, [disabled])
      React.useEffect(() => {
        if (!open || typeof prepare !== 'function') return undefined
        // Warm the offset labels after the popover paints, so filtering stays fast.
        const timer = globalThis.setTimeout(() => prepare(), 0)
        return () => globalThis.clearTimeout(timer)
      }, [open])
      React.useEffect(() => { if (!open) return undefined; try { inputRef.current?.focus?.() } catch { /* ignore */ }; return undefined }, [open])
      React.useEffect(() => {
        if (!open) return undefined
        const close = () => setOpen(false)
        const onScroll = (event) => {
          // The result list itself scrolls; that must not close the popover.
          if (soundEventInside(popRef.current, event.target)) return
          close()
        }
        const onPointer = (event) => {
          if (soundEventInside(popRef.current, event.target) || soundEventInside(triggerRef.current, event.target)) return
          close()
        }
        const onKey = (event) => { if (event.key === 'Escape') close() }
        globalThis.document?.addEventListener('pointerdown', onPointer, true)
        globalThis.document?.addEventListener('keydown', onKey)
        globalThis.window?.addEventListener('resize', close)
        globalThis.window?.addEventListener('scroll', onScroll, true)
        return () => {
          globalThis.document?.removeEventListener('pointerdown', onPointer, true)
          globalThis.document?.removeEventListener('keydown', onKey)
          globalThis.window?.removeEventListener('resize', close)
          globalThis.window?.removeEventListener('scroll', onScroll, true)
        }
      }, [open])

      const openList = (event) => {
        if (disabled === true) return
        if (open) {
          setOpen(false)
          return
        }
        const bounds = event.currentTarget.getBoundingClientRect()
        setAnchor({ left: bounds.left, top: bounds.top, bottom: bounds.bottom })
        setQuery('')
        setActive(0)
        setOpen(true)
      }
      const choose = (next) => {
        setOpen(false)
        setQuery('')
        setActive(0)
        onSelect(next)
      }

      const matches = open ? filter(query) : []
      const options = []
      const seen = new Set()
      const add = (option) => {
        if (option === null || option === undefined || seen.has(option.key)) return
        seen.add(option.key)
        options.push(option)
      }
      if (open) {
        for (const option of pinned) add(option)
        for (const option of matches) add(option)
      }
      const current = Math.max(0, Math.min(active, options.length - 1))
      const popStyle = open ? soundZonePopStyle(anchor ?? { left: 24, top: 24, bottom: 48 }) : null
      const optionNodes = options.map((option, index) => h('button', {
        key: option.key,
        type: 'button',
        role: 'option',
        'aria-selected': option.value === value,
        className: index === current ? 'dsa-zone-option is-active' : 'dsa-zone-option',
        onClick: () => choose(option.value),
        onMouseEnter: () => setActive(index),
      },
      h('span', { className: 'dsa-zone-name' }, option.name),
      option.meta === '' || option.meta === undefined ? null : h('span', { className: 'dsa-zone-offset' }, option.meta)))
      const onSearchKey = (event) => {
        if (event.key === 'ArrowDown') {
          event.preventDefault()
          setActive((index) => Math.min(options.length - 1, index + 1))
        } else if (event.key === 'ArrowUp') {
          event.preventDefault()
          setActive((index) => Math.max(0, index - 1))
        } else if (event.key === 'Enter') {
          event.preventDefault()
          const option = options[current]
          if (option !== undefined) choose(option.value)
        } else if (event.key === 'Escape') {
          event.preventDefault()
          setOpen(false)
        }
      }

      // Typing narrows the list (restart at the top); keep the active row visible.
      React.useEffect(() => {
        if (!open || listRef.current === null) return undefined
        listRef.current.scrollTop = 0
        return undefined
      }, [query, open])
      React.useEffect(() => {
        if (!open || listRef.current === null) return undefined
        const option = listRef.current.children?.[current]
        if (option !== undefined && typeof option.scrollIntoView === 'function') {
          try { option.scrollIntoView({ block: 'nearest' }) } catch { /* ignore */ }
        }
        return undefined
      }, [current, open])

      return h('div', { className: 'dsa-zone' },
        h('div', { className: 'dsa-field' },
          h('span', { className: 'dsa-field-label' }, label),
          h('button', {
            type: 'button',
            ref: triggerRef,
            className: 'dsa-select dsa-zone-trigger',
            disabled: disabled === true,
            'aria-haspopup': 'listbox',
            'aria-expanded': open,
            title: `${triggerName}${triggerMeta === '' ? '' : ` (${triggerMeta})`}`,
            onClick: openList,
          },
          h('span', { className: 'dsa-zone-current' }, triggerName),
          triggerMeta === '' ? null : h('span', { className: 'dsa-zone-offset' }, triggerMeta),
          h('span', { className: 'dsa-zone-caret', 'aria-hidden': true }, open ? '\u25b4' : '\u25be'))),
        open
          ? inPortal(h('div', {
            ref: popRef,
            className: 'dsa-zone-pop',
            style: popStyle,
            dir: rtl ? 'rtl' : 'ltr',
            role: 'dialog',
            'aria-label': title,
          },
          h('input', {
            ref: inputRef,
            type: 'search',
            className: 'dsa-zone-search',
            value: query,
            placeholder: searchPlaceholder,
            'aria-label': searchPlaceholder,
            onChange: (event) => { setQuery(event.target.value); setActive(0) },
            onKeyDown: onSearchKey,
          }),
          searchHint === '' ? null : h('div', { className: 'dsa-zone-hint' }, searchHint),
          h('div', { ref: listRef, className: 'dsa-zone-list', role: 'listbox', 'aria-label': title },
            optionNodes,
            matches.length === 0 && query !== ''
              ? h('div', { key: 'empty', className: 'dsa-zone-empty' }, emptyText)
              : null)))
          : null)
    }

    function SoundZonePicker({ t, rtl, value, hostTimezone, zones, onSelect, disabled = false }) {
      const chosen = typeof value === 'string' && value !== '' ? value : null
      const host = typeof hostTimezone === 'string' ? hostTimezone : ''
      const zoneOption = (zone) => ({ key: zone, value: zone, name: zone, meta: soundZoneOffset(zone) })
      const pinned = [{ key: 'auto', value: null, name: `${t('sounds.zoneAuto')} \u00b7 ${host}`, meta: soundZoneOffset(host) }]
      if (chosen !== null) pinned.push(zoneOption(chosen))
      return h(SoundSearchPicker, {
        t,
        rtl,
        label: t('sounds.zone'),
        title: t('sounds.zone'),
        value: chosen,
        triggerName: chosen ?? `${t('sounds.zoneAuto')} \u00b7 ${host}`,
        triggerMeta: soundZoneOffset(chosen ?? host),
        pinned,
        filter: (query) => filterSoundZones(zones, query).map(zoneOption),
        onSelect,
        disabled,
        searchPlaceholder: t('sounds.zoneSearch'),
        searchHint: t('sounds.zoneSearchHint'),
        emptyText: t('sounds.noZone'),
        prepare: () => { for (const zone of zones) soundZoneOffset(zone) },
      })
    }

    function SoundCountryPicker({ t, rtl, value, codes, localeTag, onSelect, disabled = false }) {
      const current = typeof value === 'string' && value !== '' ? value : 'CN'
      const countryOption = (code) => ({ key: code, value: code, name: soundCountryLabel(code, localeTag), meta: code })
      return h(SoundSearchPicker, {
        t,
        rtl,
        label: t('sounds.country'),
        title: t('sounds.country'),
        value: current,
        triggerName: soundCountryLabel(current, localeTag),
        triggerMeta: '',
        pinned: [countryOption(current)],
        filter: (query) => filterSoundCountries(codes, query, localeTag).map(countryOption),
        onSelect,
        disabled,
        searchPlaceholder: t('sounds.countrySearch'),
        searchHint: '',
        emptyText: t('sounds.noCountry'),
      })
    }

    function SoundsView(props) {
      const {
        t, rtl, viewDir, setViewDir, panelRef, store, status, stylesheet, fileInputs, preview,
        audition, resetCue, restoreCue, uploadCue, stopCue, switchOf, saveSchedule,
        setSoundPerSession, previewPeriod, setPreviewPeriod, localeTag,
      } = props
      const [scheduleError, setScheduleError] = React.useState('')
      const admin = status !== null && typeof status === 'object' && status.sounds !== null && typeof status.sounds === 'object'
        ? status.sounds
        : null
      const playing = admin !== null ? (admin.playing ?? null) : null
      const sources = admin !== null && admin.sources !== null && typeof admin.sources === 'object' ? admin.sources : {}
      const schedule = admin !== null && admin.schedule !== null && typeof admin.schedule === 'object' ? admin.schedule : null
      const perSession = status !== null && typeof status === 'object' && status.soundPerSession === true
      const rows = [['success', t('panel.testSuccess')], ['error', t('panel.testError')], ['question', t('panel.testQuestion')]]
      // `localeTag` is the panel's effective-locale getter, not a string.
      const locale = typeof localeTag === 'function' ? localeTag() : localeTag
      const weekdayLabels = soundWeekdayLabels(locale)
      const zones = soundZones()
      const countryCodes = soundCountryOrder(admin !== null && Array.isArray(admin.countries) ? admin.countries : ['CN'], locale)
      const country = schedule !== null && typeof schedule.country === 'string' ? schedule.country : 'CN'

      /**
       * Persist one schedule edit. Only the preference fields travel back; the
       * host computes `phase`/`effectiveTimezone` from its own clock. An invalid
       * range is kept local so the panel shows the reason instead of saving.
       */
      const commitSchedule = (patch) => {
        if (schedule === null) return
        const next = { ...schedule, ...patch }
        if (!isSoundClock(next.start) || !isSoundClock(next.end)) return
        if (next.start === next.end) {
          setScheduleError(t('sounds.invalidSchedule'))
          return
        }
        if (next.rule === 'custom' && (!Array.isArray(next.days) || next.days.length === 0)) {
          setScheduleError(t('sounds.invalidSchedule'))
          return
        }
        setScheduleError('')
        saveSchedule({
          enabled: next.enabled === true,
          start: next.start,
          end: next.end,
          rule: next.rule,
          country: next.country ?? 'CN',
          days: Array.isArray(next.days) ? next.days : [],
          timezone: next.timezone ?? null,
        }).catch(() => setScheduleError(t('panel.saveFailed')))
      }

      const toggleDay = (day) => {
        if (schedule === null) return
        const current = Array.isArray(schedule.days) ? schedule.days : []
        const next = current.includes(day) ? current.filter((value) => value !== day) : [...current, day].sort((a, b) => a - b)
        if (next.length === 0) {
          setScheduleError(t('sounds.invalidSchedule'))
          return
        }
        commitSchedule({ days: next })
      }
      const togglePerSession = () => { if (typeof setSoundPerSession === 'function') setSoundPerSession(!perSession).catch(() => setScheduleError(t('panel.saveFailed'))) }
      const perSessionSection = admin === null ? null : h('div', { className: 'dsa-schedule dsa-per-session', key: 'per-session' },
        h('div', { className: 'dsa-schedule-head' },
          h('span', { className: 'dsa-grow' }, t('sounds.perSession')),
          switchOf(perSession, togglePerSession, t('sounds.perSession'))),
        h('div', { className: 'dsa-sub' }, t('sounds.perSessionHint')))

      const scheduleSection = schedule === null
        ? (admin === null ? null : h('div', { className: 'dsa-note', key: 'schedule-stale' }, t('panel.staleHost')))
        : h(
            'div',
            { className: 'dsa-schedule', key: 'schedule' },
            h(
              'div',
              { className: 'dsa-schedule-head' },
              h('span', { className: 'dsa-grow' }, t('sounds.workHours')),
              switchOf(schedule.enabled === true, () => commitSchedule({ enabled: schedule.enabled !== true }), t('sounds.workHours')),
            ),
            h(
              'fieldset',
              {
                className: 'dsa-schedule-form',
                disabled: schedule.enabled !== true,
                'aria-label': t('sounds.workHours'),
              },
              h('div', { className: 'dsa-sub' }, t('sounds.workHoursHint')),
                  h(
                    'div',
                    { className: 'dsa-field' },
                    h('span', { className: 'dsa-field-label' }, t('sounds.workRange')),
                    h(
                      'span',
                      { className: 'dsa-field-value' },
                      h('input', {
                        type: 'time',
                        className: 'dsa-time',
                        dir: 'ltr',
                        step: 60,
                        value: schedule.start,
                        'aria-label': `${t('sounds.workRange')} ${schedule.start}`,
                        onChange: (event) => {
                          if (isSoundClock(event.target.value)) commitSchedule({ start: event.target.value })
                        },
                      }),
                      h('span', { className: 'dsa-time-sep' }, '\u2013'),
                      h('input', {
                        type: 'time',
                        className: 'dsa-time',
                        dir: 'ltr',
                        step: 60,
                        value: schedule.end,
                        'aria-label': `${t('sounds.workRange')} ${schedule.end}`,
                        onChange: (event) => {
                          if (isSoundClock(event.target.value)) commitSchedule({ end: event.target.value })
                        },
                      }),
                    ),
                  ),
                  // The weekday chips are the only secondary options: they
                  // collapse/expand with a height transition instead of
                  // reserving a permanent blank row.
                  h(
                    'div',
                    { className: 'dsa-field-group' },
                    h(
                      'div',
                      { className: 'dsa-field' },
                      h('span', { className: 'dsa-field-label' }, t('sounds.workday')),
                      h('select', {
                        className: 'dsa-select',
                        value: schedule.rule,
                        'aria-label': t('sounds.workday'),
                        onChange: (event) => commitSchedule({ rule: event.target.value }),
                      },
                      [['legal', 'sounds.workdayLegal'], ['weekdays', 'sounds.workdayWeekdays'], ['custom', 'sounds.workdayCustom'], ['everyday', 'sounds.workdayEveryday']]
                        .map(([value, key]) => h('option', { key: value, value }, t(key)))),
                    ),
                    h(SoundCountryPicker, {
                      key: 'country',
                      t,
                      rtl,
                      value: country,
                      codes: countryCodes,
                      localeTag: locale,
                      disabled: schedule.enabled !== true || schedule.rule !== 'legal',
                      onSelect: (code) => commitSchedule({ country: code }),
                    }),
                    h('div', {
                      className: schedule.rule === 'custom' ? 'dsa-days-collapse is-open' : 'dsa-days-collapse',
                      inert: schedule.rule === 'custom' ? undefined : '',
                      'aria-hidden': schedule.rule === 'custom' ? undefined : 'true',
                    },
                    h('div', {
                      className: 'dsa-days',
                      role: schedule.rule === 'custom' ? 'group' : undefined,
                      'aria-label': schedule.rule === 'custom' ? t('sounds.workdayCustom') : undefined,
                    },
                    weekdayLabels.map((label, day) => h('button', {
                      key: String(day),
                      type: 'button',
                      className: 'dsa-day',
                      'aria-pressed': Array.isArray(schedule.days) && schedule.days.includes(day),
                      onClick: () => toggleDay(day),
                    }, label)))),
                  ),
                  h(SoundZonePicker, {
                    key: 'zone',
                    t,
                    rtl,
                    value: schedule.timezone,
                    hostTimezone: schedule.hostTimezone,
                    zones,
                    disabled: schedule.enabled !== true,
                    onSelect: (zone) => commitSchedule({ timezone: zone }),
                  }),
                  h(
                    'div',
                    { className: 'dsa-field' },
                    h('span', { className: 'dsa-field-label' }, t('sounds.preview')),
                    h('span', { className: 'dsa-choices', role: 'group', 'aria-label': t('sounds.preview') },
                      [['auto', 'sounds.now'], ['work', 'sounds.previewWork'], ['other', 'sounds.previewOther']]
                        .map(([value, key]) => h('button', {
                          key: value,
                          type: 'button',
                          className: 'dsa-choice',
                          'aria-pressed': previewPeriod === value,
                          onClick: () => setPreviewPeriod(value),
                        }, t(key)))),
                  ),
                  h('div', { className: 'dsa-sub' },
                    schedule.enabled === true
                      ? `${t('sounds.now')}: ${t(schedule.phase === 'work' ? 'sounds.previewWork' : 'sounds.previewOther')}`
                      : '\u00a0',
                    isSoundClock(schedule.start) && isSoundClock(schedule.end) && schedule.start > schedule.end
                      ? ` \u00b7 ${t('sounds.nightShift')}`
                      : null,
                    schedule.rule === 'legal' && schedule.holidayKnown === false
                      ? ` \u00b7 ${t('sounds.holidayFallback')}`
                      : null),
                  // A stable placeholder keeps the form one line taller even
                  // when there is no error, so toggling never changes height.
                  h('div', { className: 'dsa-sub dsa-error' }, scheduleError === '' ? '\u00a0' : scheduleError),
              ),
          )

      return h(
        'div',
        {
          className: `dsa-panel dsa-view ${viewDir} dsa-sounds-view`,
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
          : h(
              React.Fragment,
              { key: 'content' },
              rows.map(([kind, label]) => {
                const source = sources[kind] ?? { custom: false, name: '', builtin: '', effective: 'builtin' }
                const previewing = preview !== null && preview.kind === kind
                const hostPlaying = !previewing && playing !== null && playing.kind === kind
                const isActive = previewing || hostPlaying
                const isPaused = previewing ? preview.paused : (hostPlaying && playing.paused === true)
                const isPlaying = isActive && !isPaused
                const testLabel = isActive
                  ? (isPaused ? t('sounds.play') : t('sounds.pause'))
                  : t('panel.testSound')
                // With the schedule on, both period names are shown: hiding the
                // non-current one made the panel look like the custom file would
                // play at work too.
                const sourceText = source.custom ? source.name : `${t('sounds.builtin')} \u00b7 ${source.name}`
                const dualText = schedule !== null && schedule.enabled === true
                  ? `${t('sounds.previewWork')} \u00b7 ${t('sounds.builtin')} \u00b7 ${source.builtin} / ${t('sounds.previewOther')} \u00b7 ${source.custom ? source.name : t('sounds.builtin')}`
                  : sourceText
                return h(
                  'div',
                  { className: 'dsa-sound-row', key: kind },
                  h(
                    'div',
                    { className: 'dsa-sound-info' },
                    h('span', { className: 'dsa-sound-label' }, label),
                    h('span', { className: 'dsa-sound-name', title: dualText },
                      dualText,
                      isActive
                        ? h('span', { className: 'dsa-playing' }, ` \u00b7 ${t(isPaused ? 'sounds.paused' : 'sounds.playing')}`)
                        : null),
                  ),
                  h(
                    'div',
                    { className: 'dsa-sound-actions' },
                    h('button', {
                      type: 'button',
                      className: 'dsa-tab',
                      title: `${t('sounds.choose')} \u2014 ${label}`,
                      onClick: () => fileInputs.current?.[kind]?.click?.(),
                    }, t('sounds.choose')),
                    h('button', {
                      type: 'button',
                      className: 'dsa-tab',
                      title: `${testLabel} \u2014 ${label}`,
                      onClick: () => audition(kind, source.name),
                    }, testLabel),
                    source.custom
                      ? h('button', {
                          type: 'button',
                          className: 'dsa-tab',
                          title: `${t('sounds.reset')} \u2014 ${label}`,
                          onClick: () => resetCue(kind),
                        }, t('sounds.reset'))
                      : source.previous
                        ? h('button', {
                            type: 'button',
                            className: 'dsa-tab',
                            title: source.previous,
                            'data-tip': `${t('sounds.restorePrevious')} \u2014 ${source.previous}`,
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
              perSessionSection,
              scheduleSection,
              h(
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
