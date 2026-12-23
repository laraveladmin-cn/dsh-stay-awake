import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

import { COUNTRY_CODES } from '../lib/countries.js'

const panel = readFileSync(new URL('../client/src/50-panel.js', import.meta.url), 'utf8')
const sounds = readFileSync(new URL('../client/src/51-sounds.js', import.meta.url), 'utf8')

test('the sound-management back button can return to the main panel', () => {
  // Regression: SoundsView was extracted from Panel but the view-state setter
  // was not passed along, so clicking the back icon threw a ReferenceError and
  // the secondary view stayed on screen.
  assert.ok(sounds.includes('t, rtl, viewDir, setViewDir, panelRef, store'), 'SoundsView must destructure setViewDir')
  assert.ok(sounds.includes("setViewDir('back')"), 'the back icon must change the slide direction')
  assert.ok(sounds.includes('store.set({ sounds: false })'), 'the back icon must leave the sounds view')
  assert.match(panel, /h\(SoundsView, \{\s*t, rtl, viewDir, setViewDir, panelRef/u, 'Panel must pass setViewDir into SoundsView')
})

const apply = readFileSync(new URL('../client/src/90-apply.js', import.meta.url), 'utf8')
const entry = readFileSync(new URL('../client/src/00-entry.js', import.meta.url), 'utf8')
const styles = readFileSync(new URL('../client/src/10-styles.js', import.meta.url), 'utf8')

/** Extract one top-level function body from the client sources. */
function extractFunction(name) {
  const start = sounds.indexOf(`function ${name}(`)
  assert.ok(start >= 0, `client sources are missing ${name}()`)
  let depth = 0
  let index = sounds.indexOf('{', start)
  const open = index
  for (; index < sounds.length; index += 1) {
    if (sounds[index] === '{') depth += 1
    else if (sounds[index] === '}') {
      depth -= 1
      if (depth === 0) break
    }
  }
  assert.ok(index > open, `could not find the end of ${name}()`)
  return sounds.slice(start, index + 1)
}

/** Slice one top-level component out of its module. */
function segment(text, startMarker, endMarker) {
  const start = text.indexOf(startMarker)
  const end = endMarker === undefined ? text.length : text.indexOf(endMarker, start)
  assert.ok(start >= 0, `missing ${startMarker}`)
  assert.ok(end === undefined || end > start, `missing ${endMarker}`)
  return text.slice(start, end)
}

test('the secondary view offers a work-hours cue schedule', () => {
  // The schedule section is host-driven: the panel only renders the preference
  // fields and the host's phase, never its own clock or workday calendar.
  for (const marker of [
    "t('sounds.workHours')",
    "t('sounds.workRange')",
    "t('sounds.workday')",
    "'sounds.workdayLegal'",
    "'sounds.country'",
    "'sounds.holidayFallback'",
    "'sounds.workdayWeekdays'",
    "'sounds.workdayCustom'",
    "'sounds.workdayEveryday'",
    "t('sounds.zone')",
    "t('sounds.zoneAuto')",
    "t('sounds.zoneSearch')",
    "t('sounds.zoneSearchHint')",
    "t('sounds.noZone')",
    "t('sounds.preview')",
    "'sounds.now'",
    "'sounds.previewWork'",
    "'sounds.previewOther'",
    "t('sounds.invalidSchedule')",
    "t('sounds.nightShift')",
  ]) assert.ok(sounds.includes(marker), `SoundsView must render ${marker}`)
  assert.ok(sounds.includes("type: 'time'"), 'the range uses native time inputs')
  assert.ok(sounds.includes('step: 60'), 'the range is minute-granular')
  assert.ok(sounds.includes("Intl.supportedValuesOf('timeZone')"), 'the zone picker lists IANA zones')
  assert.ok(sounds.includes("Intl.DateTimeFormat(tag, { weekday: 'short' })"), 'weekday chips follow the interface language')
  assert.ok(sounds.includes("'aria-pressed'"), 'custom weekdays are toggle chips')
  assert.ok(sounds.includes('schedule.phase === \'work\''), 'the current phase comes from the host')
  assert.ok(sounds.includes('switchOf(schedule.enabled === true'), 'the schedule has its own switch')
  assert.ok(sounds.includes('function SoundZonePicker'), 'the zone field is a searchable picker')
  assert.ok(sounds.includes("type: 'search'"), 'the picker filters through a search input')
  assert.ok(sounds.includes('function filterSoundZones'), 'the picker filters the zone list')
  assert.ok(sounds.includes("'aria-haspopup': 'listbox'"), 'the zone trigger announces the listbox')
  assert.equal(sounds.includes("action: 'set-sound-schedule'"), false, 'the view must not build actions itself')
})

test('the schedule sits below the cue rows, above the stop row', () => {
  assert.match(styles, /\.dsa-field\{[^}]*justify-content:space-between/u, 'labels sit on the left and controls on the right')
  assert.match(styles, /\.dsa-field-label\{[^}]*text-align:start/u, 'field names stay left-aligned')
  assert.match(styles, /\.dsa-field-value\{[^}]*justify-content:flex-end/u, 'field controls stay right-aligned')
  assert.match(styles, /\.dsa-days\{[^}]*justify-content:flex-end/u, 'weekday chips align right as well')
  const rows = sounds.indexOf('rows.map(([kind, label]) =>')
  const scheduleUse = sounds.indexOf('scheduleSection,', rows)
  const stop = sounds.indexOf("className: 'dsa-sound-stop-row'", rows)
  assert.ok(rows >= 0 && stop > rows, 'the cue rows precede the stop row')
  assert.ok(scheduleUse > rows && scheduleUse < stop, 'the schedule sits after the cue rows and above the stop row')
})

test('toggling the work-hours switch never changes the card height', () => {
  // The form is always mounted; the switch only disables/enables it. No
  // expand/collapse wrapper, no height animation, no inert teardown.
  assert.ok(!sounds.includes('dsa-schedule-body'), 'there is no expanding body')
  assert.ok(!sounds.includes('dsa-schedule-inner'), 'there is no collapse wrapper')
  assert.ok(sounds.includes("className: 'dsa-schedule-form'"), 'the form is always mounted')
  assert.ok(sounds.includes('disabled: schedule.enabled !== true'), 'the form is disabled instead of removed')
  assert.match(styles, /\.dsa-schedule-form\[disabled\]\{[^}]*opacity/u, 'the disabled form is dimmed')
  assert.match(styles, /\.dsa-schedule-head\{[^}]*min-height:22px/u, 'the switch row keeps a constant height')
})

test('the custom weekday row collapses with a height transition', () => {
  // No permanent blank row: the chips live in a 0fr grid row that expands only
  // for the custom rule, with a height/opacity/margin transition.
  assert.match(styles, /\.dsa-days-collapse\{[^}]*grid-template-rows:0fr[^}]*transition:grid-template-rows/u, 'the collapsed row animates its height')
  assert.match(styles, /\.dsa-days-collapse\.is-open\{[^}]*grid-template-rows:1fr/u, 'the open row expands to the chip height')
  assert.ok(sounds.includes("'dsa-days-collapse is-open'"), 'the row opens only for the custom rule')
  assert.ok(sounds.includes("inert: schedule.rule === 'custom' ? undefined : ''"), 'the collapsed chips cannot be focused')
  assert.ok(!/\.dsa-days\{[^}]*min-height:22px/u.test(styles), 'no permanent blank row is reserved')
  assert.match(styles, /@media \(prefers-reduced-motion:reduce\)\{[^}]*dsa-days-collapse/u, 'the transition respects reduced motion')
})

test('the timezone picker is a viewport popover, not an inline block', () => {
  assert.ok(sounds.includes('function soundZonePopStyle'), 'placement is a pure helper')
  assert.ok(sounds.includes('inPortal('), 'the picker renders through the body portal')
  assert.ok(sounds.includes("className: 'dsa-zone-pop'"), 'the popover has its own fixed layer class')
  assert.ok(sounds.includes("'aria-haspopup': 'listbox'"), 'the trigger announces the listbox')
  assert.ok(sounds.includes("globalThis.window?.addEventListener('scroll', onScroll, true)"), 'outside scrolling closes the anchored popover')
})

test('the zone search matches cities and caps the rendered rows', () => {
  const max = /const SOUND_ZONE_RESULTS = \d+/u.exec(sounds)[0]
  const offsets = {
    'Asia/Shanghai': 'UTC+8:00',
    'Asia/Tokyo': 'UTC+9:00',
    'America/New_York': 'UTC-5:00',
    'Europe/London': 'UTC',
    'Asia/Kathmandu': 'UTC+5:45',
    UTC: 'UTC',
  }
  const context = vm.createContext({})
  vm.runInContext(`${max}\nconst soundZoneOffset = (zone) => (${JSON.stringify(offsets)})[zone] ?? ''\n${extractFunction('parseOffsetQuery')}\n${extractFunction('soundZoneOffsetMinutes')}\n${extractFunction('filterSoundZones')}\nthis.__filter = filterSoundZones\nthis.__parse = parseOffsetQuery`, context)
  const zones = ['Asia/Shanghai', 'Asia/Tokyo', 'America/New_York', 'Europe/London', 'Asia/Kathmandu', 'UTC']
  // The vm returns cross-realm arrays; spread them before strict comparison.
  assert.deepEqual([...context.__filter(zones, 'shang')], ['Asia/Shanghai'])
  assert.deepEqual([...context.__filter(zones, 'AMERICA')], ['America/New_York'])
  assert.deepEqual([...context.__filter(zones, 'london')], ['Europe/London'])
  assert.deepEqual([...context.__filter(zones, 'zzz')], [])
  assert.deepEqual([...context.__filter(zones, '')], zones)
  // Offset queries match the zone's current label, with or without UTC/GMT.
  assert.deepEqual([...context.__filter(zones, '+8')], ['Asia/Shanghai'])
  assert.deepEqual([...context.__filter(zones, 'UTC+08:00')], ['Asia/Shanghai'])
  assert.deepEqual([...context.__filter(zones, 'utc+9')], ['Asia/Tokyo'])
  assert.deepEqual([...context.__filter(zones, '-5')], ['America/New_York'])
  assert.deepEqual([...context.__filter(zones, '5:45')], ['Asia/Kathmandu'])
  assert.deepEqual([...context.__filter(zones, 'utc')], ['UTC'])
  assert.equal(context.__parse('+3'), 180)
  assert.equal(context.__parse('UTC+03:00'), 180)
  assert.equal(context.__parse('-5'), -300)
  assert.equal(context.__parse('5:45'), 345)
  assert.equal(context.__parse('0330'), 210)
  assert.equal(context.__parse('utc'), null)
  assert.equal(context.__parse('asia'), null)
  assert.equal(context.__parse('03:60'), null)
})

test('zone offsets are computed for the trigger and the results', () => {
  const context = vm.createContext({})
  vm.runInContext(`const SOUND_ZONE_OFFSETS = new Map()\n${extractFunction('soundZoneOffset')}\nthis.__offset = soundZoneOffset`, context)
  assert.match(context.__offset('UTC'), /^UTC(?:\+00:00)?$/u)
  assert.equal(context.__offset('Asia/Shanghai'), 'UTC+08:00')
  assert.equal(context.__offset(''), '')
  assert.equal(context.__offset('Mars/Base'), '')
})

test('the zone popover flips above near the viewport bottom and clamps horizontally', () => {
  const context = vm.createContext({ innerWidth: 1200, innerHeight: 800 })
  vm.runInContext(`${extractFunction('soundZonePopStyle')}\nthis.__style = soundZonePopStyle`, context)
  const below = context.__style({ left: 200, top: 100, bottom: 120 })
  assert.equal(below.top, 124)
  assert.equal(below.width, 340)
  assert.equal(below.height, 320)
  assert.equal(below.left, 200)
  const above = context.__style({ left: 1100, top: 760, bottom: 780 })
  assert.ok(above.bottom > 0, 'near the bottom the popover flips above the trigger')
  assert.equal(above.left, 848) // 1200 - 340 - 12
  assert.equal(above.height, 320)
})

test('the timezone popover keeps a fixed height while filtering', () => {
  const context = vm.createContext({ innerWidth: 1200, innerHeight: 800 })
  vm.runInContext(`${extractFunction('soundZonePopStyle')}\nthis.__style = soundZonePopStyle`, context)
  const style = context.__style({ left: 200, top: 100, bottom: 120 })
  assert.equal(style.height, 320, 'the open popover keeps one height')
  assert.equal('maxHeight' in style, false, 'content never decides the open height')
  assert.match(styles, /\.dsa-zone-pop\{[^}]*overflow:hidden/u, 'the popover clips; the list scrolls inside')
  assert.match(styles, /\.dsa-zone-list\{[^}]*flex:1 1 auto[^}]*min-height:0[^}]*overflow:auto/u, 'the list fills the fixed popover')
  assert.ok(sounds.includes("className: 'dsa-zone-empty'"), 'the empty state lives inside the fixed list')
})

test('scrolling the zone result list does not close the popover', () => {
  const context = vm.createContext({})
  vm.runInContext(`${extractFunction('soundEventInside')}\nthis.__inside = soundEventInside`, context)
  const list = { contains: (target) => target === 'Asia/Tokyo' }
  assert.equal(context.__inside(list, 'Asia/Tokyo'), true)
  assert.equal(context.__inside(list, 'outside'), false)
  assert.equal(context.__inside(null, 'outside'), false)
  assert.ok(sounds.includes('soundEventInside(popRef.current, event.target)'), 'the scroll handler ignores scrolls inside the popover')
  assert.ok(!sounds.includes("window?.addEventListener('scroll', close, true)"), 'the raw scroll-close bug must not return')
  // The panel's document mousedown used to treat the portaled popover as an
  // outside click, closing the whole settings panel when an option was picked.
  assert.ok(panel.includes('inPluginLayer'), 'the panel outside-click ignores portaled plugin layers')
  assert.ok(panel.includes("target.closest('.dsa-zone-pop')"), 'the zone popover is part of the panel layer')
  assert.ok(panel.includes('zonePopoverOpen'), 'Escape stays local while the zone popover is open')
  assert.ok(panel.includes("querySelector('.dsa-zone-pop')"), 'the open zone layer is detected even after focus leaves it')
  assert.match(styles, /\.dsa-zone-list\{[^}]*overscroll-behavior:contain/u, 'the list stops scroll chaining at its edge')
})

test('the zone picker renders the filtered list with offsets', () => {
  const renderPicker = (query) => {
    let call = 0
    const React = {
      createElement(type, props, ...children) {
        const input = { ...(props ?? {}), children }
        return typeof type === 'function' ? type(input) : { type, props: input }
      },
      Fragment: 'fragment',
      useState: (value) => {
        call += 1
        if (call === 1) return [true, () => {}] // open
        if (call === 2) return [query, () => {}] // search query
        if (call === 3) return [0, () => {}] // active option
        return [typeof value === 'function' ? value() : value, () => {}]
      },
      useEffect: () => {},
      useRef: () => ({ current: null }),
    }
    const context = vm.createContext({ React, h: React.createElement, inPortal: (node) => node })
    const max = /const SOUND_ZONE_RESULTS = \d+/u.exec(sounds)[0]
    vm.runInContext(`${max}\nconst SOUND_ZONE_OFFSETS = new Map()\n${extractFunction('soundZoneOffset')}\n${extractFunction('parseOffsetQuery')}\n${extractFunction('soundZoneOffsetMinutes')}\n${extractFunction('filterSoundZones')}\n${extractFunction('soundZonePopStyle')}\n${extractFunction('soundEventInside')}\n${segment(sounds, 'function SoundSearchPicker(', 'function SoundsView(')}\nthis.__picker = SoundZonePicker`, context)
    const dict = {
      'sounds.zone': 'Time zone',
      'sounds.zoneAuto': 'Follow host',
      'sounds.zoneSearch': 'Search time zones',
      'sounds.zoneSearchHint': 'Type a city',
      'sounds.noZone': 'No matching time zone',
    }
    return JSON.stringify(context.__picker({
      t: (key) => dict[key] ?? key,
      value: null,
      hostTimezone: 'Asia/Shanghai',
      zones: ['Asia/Shanghai', 'Asia/Tokyo', 'UTC'],
      onSelect: () => {},
    }))
  }
  const filtered = renderPicker('shang')
  assert.ok(filtered.includes('dsa-zone-pop'))
  assert.ok(filtered.includes('Search time zones'))
  assert.ok(filtered.includes('Asia/Shanghai'))
  assert.equal(filtered.includes('Asia/Tokyo'), false)
  assert.ok(filtered.includes('UTC+08:00'))
  const byOffset = renderPicker('+8')
  assert.ok(byOffset.includes('Asia/Shanghai'))
  assert.equal(byOffset.includes('Asia/Tokyo'), false)
  const empty = renderPicker('zzz')
  assert.ok(empty.includes('No matching time zone'))
})

test('the panel persists the schedule and auditions both periods', () => {
  assert.ok(panel.includes("action: 'set-sound-schedule'"))
  assert.match(panel, /switchOf, saveSchedule, (?:setSoundPerSession, )?previewPeriod, setPreviewPeriod, localeTag/u,
    'Panel must pass the schedule wiring into SoundsView')
  assert.ok(panel.includes("previewPeriod === 'work' ? 'builtin'"), 'work preview forces the built-in cue')
  assert.ok(panel.includes("previewPeriod === 'other' ? 'custom'"), 'other preview forces the custom cue')
  assert.ok(panel.includes('&source='), 'the browser preview selects the cue source')
  assert.ok(panel.includes('body.source = source'), 'the host fallback selects the cue source')
  assert.ok(panel.includes('}, [previewPeriod])'), 'switching the preview period drops cached players')
  assert.ok(apply.includes('localeTag: effectiveLocale'), 'the panel needs the locale for weekday labels')
  assert.ok(entry.includes('const PROTOCOL = 14'), 'the host protocol gained the per-session completion cue')
})

test('the sound settings expose the per-session completion switch', () => {
  assert.ok(sounds.includes("t('sounds.perSession')"), 'label key')
  assert.ok(sounds.includes("t('sounds.perSessionHint')"), 'hint key')
  assert.ok(sounds.includes('switchOf(perSession, togglePerSession'), 'the switch follows status.soundPerSession')
  assert.ok(sounds.includes("status.soundPerSession === true"), 'defaults off when the host omits the field')
  assert.ok(panel.includes("action: 'set-sound-per-session'"), 'the panel persists through the host action')
  assert.ok(panel.includes('setSoundPerSession, previewPeriod'), 'the handler reaches the sounds view')
  assert.ok(sounds.indexOf('perSessionSection,') < sounds.indexOf('scheduleSection,'), 'the per-session switch sits above the work-hours schedule')
})

/**
 * Render the real sounds view out of the shipped bundle with a fake React.
 * The panel's store is not injectable, so the first `useState` call returns a
 * prepared snapshot — that is exactly `useStore`'s initial state — and the
 * overlay slot then takes the `sounds` branch. This catches integration errors
 * (missing props, undefined schedule fields) that source assertions cannot.
 */
function renderSounds(status) {
  let first = true
  const React = {
    createElement(type, props, ...children) {
      const input = { ...(props ?? {}), children }
      return typeof type === 'function' ? type(input) : { type, props: input }
    },
    Fragment: 'fragment',
    useState: (value) => {
      if (first) {
        first = false
        return [{ open: true, support: false, sounds: true, status, failures: 0, notice: null, localeRevision: 0 }, () => {}]
      }
      return [typeof value === 'function' ? value() : value, () => {}]
    },
    useEffect: () => {},
    useLayoutEffect: () => {},
    useRef: () => ({ current: null }),
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
    useSyncExternalStore: (_store, get) => get(),
  }
  const requireModule = (name) => (name === 'react' ? React : undefined)
  let plugin = null
  const context = {
    window: { __ModuleLoader__: { load: (meta) => { plugin = meta.factory(requireModule) } } },
    require: requireModule,
    console,
  }
  context.globalThis = context
  vm.runInNewContext(readFileSync(new URL('../client.js', import.meta.url), 'utf8'), context)
  let overlay = null
  plugin.apply({
    effect: () => () => {},
    locale: { getLocale: () => ({ active: 'en' }), subscribe: () => () => {} },
    slots: {
      inject: (_name, register) => register(),
      register: (config, Component) => {
        if (config.name === 'shell.overlay') overlay = Component
        return () => {}
      },
    },
  })
  assert.ok(overlay !== null, 'the panel slot must be registered')
  return overlay({})
}

test('the shipped sounds view renders the schedule section end to end', () => {
  const status = {
    protocol: 14,
    version: '0.15.0',
    enabled: true,
    scope: 'system',
    sound: true,
    autoResume: true,
    language: 'en',
    sounds: {
      playing: null,
      maxPlayMs: 0,
      customAllowed: true,
      countries: ['CN', 'US', 'DE'],
      sources: {
        success: { custom: true, name: 'rain', builtin: 'Glass', effective: 'builtin', previous: null },
        error: { custom: false, name: 'Basso', builtin: 'Basso', effective: 'builtin', previous: null },
        question: { custom: false, name: 'Ping', builtin: 'Ping', effective: 'builtin', previous: null },
      },
      schedule: {
        enabled: true,
        start: '09:00',
        end: '18:00',
        rule: 'legal',
        country: 'US',
        holidayKnown: true,
        days: [1, 2, 3, 4, 5],
        timezone: null,
        effectiveTimezone: 'Asia/Shanghai',
        hostTimezone: 'Asia/Shanghai',
        phase: 'work',
      },
    },
    soundPerSession: true,
  }
  const text = JSON.stringify(renderSounds(status))
  for (const marker of [
    'Per-session completion cues',
    'without waiting for other sessions',
    'When off, one cue plays only after all work ends',
    'Work-hours cues',
    'Work hours',
    'Workdays',
    'Statutory holidays',
    'Country/region',
    'Custom days',
    'Time zone',
    'Follow host',
    'Preview',
    'Now',
    'Built-in',
    'rain',
    'Mon',
  ]) assert.ok(text.includes(marker), `the rendered view must contain ${marker}`)
  assert.ok(text.includes('Now: Work hours'), 'the current phase line is built from the host phase')
  assert.ok(text.includes('UTC+08:00'), 'the zone trigger shows the current offset')
  assert.ok(text.indexOf('Done') < text.indexOf('Work-hours cues'), 'the schedule sits below the cue rows')
  assert.ok(text.indexOf('Per-session completion cues') < text.indexOf('Work-hours cues'), 'the per-session switch sits above the schedule')
})

test('country labels use the language-picker native（translated）convention', () => {
  const context = vm.createContext({ Intl })
  vm.runInContext(`const SOUND_COUNTRY_CACHE = new Map()
${extractFunction('soundCountryLocale')}
${extractFunction('soundCountryDisplayName')}
${extractFunction('soundCountryNativeName')}
${extractFunction('soundCountryLabel')}
${extractFunction('soundCountryOrder')}
this.__label = soundCountryLabel
this.__order = soundCountryOrder`, context)
  assert.equal(context.__label('CN', 'zh'), '中国')
  assert.equal(context.__label('CN', 'en'), '中国（China）')
  assert.equal(context.__label('US', 'zh'), 'United States（美国）')
  assert.equal(context.__label('US', 'en'), 'United States')
  assert.equal(context.__label('DE', 'de'), 'Deutschland')
  assert.equal(context.__label('DE', 'en'), 'Deutschland（Germany）')
  assert.equal(context.__label('JP', 'ja'), '日本')
  assert.equal(context.__label('JP', 'zh'), '日本', 'the same name in both languages stays a single label')
  const ordered = [...context.__order(['US', 'CN', 'DE'], 'en')]
  assert.deepEqual([...ordered].sort(), ['CN', 'DE', 'US'])
  for (let index = 1; index < ordered.length; index += 1) {
    const before = context.__label(ordered[index - 1], 'en')
    const after = context.__label(ordered[index], 'en')
    assert.ok(before.localeCompare(after, 'en') <= 0, 'the option order follows the localized names')
  }
})

test('the shipped sounds view renders the holiday country selector', () => {
  assert.ok(sounds.includes('function SoundSearchPicker'), 'the zone picker shell is shared with the country picker')
  assert.ok(sounds.includes('function SoundCountryPicker'), 'the country selector reuses the searchable picker')
  assert.ok(sounds.includes("h(SoundSearchPicker, {"), 'the country picker is built on the shared shell')
  assert.ok(sounds.includes('function filterSoundCountries'), 'countries filter by a search query')
  assert.ok(sounds.includes('soundCountryOrder('), 'the country list is localized and ordered')
  assert.ok(sounds.includes('disabled: schedule.enabled !== true || schedule.rule !== \'legal\''), 'the country selector only applies to the enabled holiday rule')
  assert.ok(sounds.includes('commitSchedule({ country: code })'), 'changing the country saves the schedule')
  assert.ok(sounds.includes("t('sounds.countrySearch')"), 'the country picker has its own search placeholder')
  assert.ok(sounds.includes("t('sounds.noCountry')"), 'the country picker has an empty state')
  assert.ok(sounds.includes('country: next.country ?? \'CN\''), 'the schedule payload carries the country')
  assert.ok(sounds.includes('schedule.holidayKnown === false'), 'a missing holiday calendar is surfaced in the phase line')
})

test('the country picker filters by label, English name and code', () => {
  const context = vm.createContext({ Intl })
  vm.runInContext(`const SOUND_ZONE_RESULTS = 40
const SOUND_COUNTRY_CACHE = new Map()
const SOUND_COUNTRY_QUERY_CACHE = new Map()
${extractFunction('soundCountryLocale')}
${extractFunction('soundCountryDisplayName')}
${extractFunction('soundCountryNativeName')}
${extractFunction('soundCountryLabel')}
${extractFunction('soundCountrySearchText')}
${extractFunction('filterSoundCountries')}
this.__filter = filterSoundCountries`, context)
  const codes = ['CN', 'US', 'DE', 'JP', 'SA', 'IN']
  assert.deepEqual([...context.__filter(codes, '', 'zh')], codes, 'an empty query keeps the whole list')
  const many = [...COUNTRY_CODES]
  assert.equal(context.__filter(many, '', 'zh').length, many.length, 'the opened country list is not capped like the time zone list')
  assert.deepEqual([...context.__filter(codes, '日本', 'zh')], ['JP'])
  assert.deepEqual([...context.__filter(codes, 'japan', 'zh')], ['JP'], 'the English name matches in any UI language')
  assert.deepEqual([...context.__filter(codes, '日本', 'en')], ['JP'])
  assert.deepEqual([...context.__filter(codes, '美国', 'zh')], ['US'])
  assert.deepEqual([...context.__filter(codes, 'deutschland', 'en')], ['DE'])
  assert.deepEqual([...context.__filter(codes, 'sa', 'en')], ['SA'], 'the country code matches too')
  assert.deepEqual([...context.__filter(codes, 'zzzz', 'zh')], [])
})
