/**
 * Config normalization for the Stay Awake plugin.
 *
 * This plugin deliberately declares no `Config` schema: it must keep working
 * with no third-party runtime dependency, and the Loader still passes the row's
 * `config` object through unchanged. Every value is therefore validated here
 * and an invalid value falls back to its default with a warning instead of
 * refusing to load.
 */
import { CURRENCY_CODES } from './cost/currencies.js'
import { DEFAULT_SOUND_SCHEDULE, normalizeSoundSchedule } from './sound-schedule.js'

/** Cost-amount animation modes shared by the host status and the client. */
export const COST_ANIMATIONS = new Set(['smooth', 'roll', 'none'])
export const DEFAULT_COST_ANIMATION = 'smooth'

export const DEFAULTS = Object.freeze({
  enabled: true,
  scope: 'system',
  releaseDelayMs: 30_000,
  maxHoldHours: 8,
  includeBackgroundJobs: true,
  includeMaintenance: true,
  reconcileSeconds: 60,
  maxMaintenanceMinutes: 120,
  caffeinatePath: '/usr/bin/caffeinate',
  sound: true,
  soundOnError: true,
  // Any completed user turn rings by default, even a one-word greeting;
  // set a positive value to deliberately stay silent for shorter work.
  soundMinSeconds: 0,
  soundOnlyUserTasks: true,
  // Off keeps the original whole-work-segment cue. On gives every concurrent
  // session its own cue once that session's task has really finished.
  soundPerSession: false,
  successSound: '',
  errorSound: '',
  questionSound: '',
  // Work-hours cue switching: built-in system cue inside the window, the
  // uploaded custom cue outside it. Off by default so existing users keep the
  // single cue they chose; the window defaults to 09:00-18:00 on China's legal
  // workdays, the audience this plugin ships for.
  soundSchedule: DEFAULT_SOUND_SCHEDULE,
  soundOnQuestion: true,
  // "Your turn" is easy to miss with a single short cue, so the alert repeats
  // while the question or approval is still waiting for the human.
  questionRepeatSeconds: 20,
  questionRepeatMaxMinutes: 10,
  // How often the host asks its own session state whether a human answer is
  // pending. Cheap, local, and it sees approvals the waterfall bridge answers.
  questionPollMs: 1500,
  // Interface language of the popover: null = follow the DSH locale, any
  // supported tag = a plugin-only override (state.json wins over this default).
  language: null,
  // Donation channels rendered by the panel's support view. Image URLs are
  // hot-linked (no bytes in the package); the panel only loads one when the
  // user opens that view, and a broken image falls back to the link.
  supportChannels: Object.freeze([
    Object.freeze({"id": "alipay", "image": "https://www.laraveladmin.cn/dist/img/alipay.jpg", "fallbackImages": ["https://gitee.com/laravel-admin/dsh-stay-awake/raw/main/assets/donate/alipay.jpg", "https://cdn.jsdelivr.net/gh/laraveladmin-cn/dsh-stay-awake@main/assets/donate/alipay.jpg", "https://raw.githubusercontent.com/laraveladmin-cn/dsh-stay-awake/main/assets/donate/alipay.jpg"]}),
    Object.freeze({"id": "wechat", "image": "https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg", "fallbackImages": ["https://gitee.com/laravel-admin/dsh-stay-awake/raw/main/assets/donate/wechat.jpg", "https://cdn.jsdelivr.net/gh/laraveladmin-cn/dsh-stay-awake@main/assets/donate/wechat.jpg", "https://raw.githubusercontent.com/laraveladmin-cn/dsh-stay-awake/main/assets/donate/wechat.jpg"]}),
  ]),
  soundVolume: 1,
  // 0 = let a custom cue play to its natural end; >0 caps it (seconds).
  soundMaxSeconds: 0,
  // "Retry the turn that died with the network": on by default, but it only
  // fires for a lost connection, never for a user abort or an approval wait.
  autoResume: true,
  autoResumeCodes: Object.freeze(['TRANSPORT', 'TIMEOUT']),
  autoResumeProbeHost: 'api.deepseek.com',
  autoResumeProbePort: 443,
  autoResumeProbeIntervalMs: 15_000,
  autoResumeWindowMinutes: 60,
  autoResumeMaxAttempts: 3,
  // ---- cost statistics (see docs/需求/01-费用统计与计费规则.md) ----
  cost: Object.freeze({
    enabled: true,
    currency: 'CNY',
    animation: DEFAULT_COST_ANIMATION,
    decimals: 4,
    timezone: 'Asia/Shanghai',
    workdayRule: 'legal',
    includeMaintenance: true,
    showRunningCost: true,
    maxWireTurns: 200,
    subagents: 'aggregate',
    showSubagentBreakdown: true,
    maxWireChildren: 200,
    subagentLedgerCap: 200,
    fxPolicy: 'explicit-first',
    calendar: Object.freeze({
      bundled: 'CN',
      holidays: Object.freeze([]),
      workdays: Object.freeze([]),
    }),
    pricingUpdate: Object.freeze({
      mode: 'auto',
      sources: Object.freeze({ official: true, community: true, openrouter: false }),
      mirrors: Object.freeze([
        'https://cdn.jsdelivr.net',
        'https://fastly.jsdelivr.net',
        'https://gcore.jsdelivr.net',
      ]),
      holidayNoticeUrls: Object.freeze({}),
      intervalHours: 24,
      allowInsecure: false,
    }),
    pricing: Object.freeze({
      file: '',
      catalog: 'auto',
      unknownModel: 'unpriced',
      fallbackModel: 'deepseek-flash',
      models: Object.freeze([]),
    }),
    // xdpool credit display (see docs/需求/04-xdpool平台计费适配.md).
    xdpool: Object.freeze({
      mode: 'auto',
      plan: 'standard',
      cnyPerPoint: null,
      giftBadge: 'auto',
      display: 'both',
      baseUrl: '',
      pollUsage: 30,
      pollSpend: 300,
      timeoutMs: 1500,
    }),
  }),
})

const SCOPES = new Set(['system', 'display'])
/** BCP 47-style tag the client's dictionary table knows; null means "follow DSH". */
const LOCALE_TAG = /^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/u

/**
 * Overlay persisted UI state on top of the patch-layer config.
 * The patch layer is the *default*; what the popover saved wins.
 * @param {typeof DEFAULTS} config
 * @param {{ enabled?: boolean, scope?: 'system'|'display' }} state
 */
export function applyState(config, state) {
  const next = { ...config }
  if (typeof state?.enabled === 'boolean') next.enabled = state.enabled
  if (SCOPES.has(state?.scope)) next.scope = state.scope
  if (typeof state?.sound === 'boolean') next.sound = state.sound
  if (typeof state?.autoResume === 'boolean') next.autoResume = state.autoResume
  if (typeof state?.soundPerSession === 'boolean') next.soundPerSession = state.soundPerSession
  if (typeof state?.language === 'string' && LOCALE_TAG.test(state.language)) next.language = state.language
  else if (state !== null && typeof state === 'object' && 'language' in state && state.language === null) next.language = null
  for (const key of ['successSound', 'errorSound', 'questionSound']) {
    const value = state?.[key]
    if (typeof value === 'string' && value.startsWith('/')) next[key] = value
  }
  if (state?.soundSchedule !== null && typeof state?.soundSchedule === 'object') {
    next.soundSchedule = normalizeSoundSchedule({ ...next.soundSchedule, ...state.soundSchedule })
  }
  if (state?.costDisplay !== undefined && COST_XDPOOL_DISPLAY.has(state.costDisplay)) {
    next.cost = { ...next.cost, xdpool: { ...next.cost.xdpool, display: state.costDisplay } }
  }
  if (state?.costEnabled !== undefined || state?.costCurrency !== undefined || state?.costSubagents !== undefined || state?.costAnimation !== undefined) {
    next.cost = { ...next.cost }
    if (typeof state?.costEnabled === 'boolean') next.cost.enabled = state.costEnabled
    if (state?.costCurrency !== undefined && COST_CURRENCIES.has(state.costCurrency)) next.cost.currency = state.costCurrency
    if (state?.costSubagents === 'aggregate' || state?.costSubagents === 'self-only') next.cost.subagents = state.costSubagents
    if (COST_ANIMATIONS.has(state?.costAnimation)) next.cost.animation = state.costAnimation
  }
  return next
}

function asBoolean(value, fallback) {
  return typeof value === 'boolean' ? value : fallback
}

function asNumber(value, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  if (value < min) return min
  if (value > max) return max
  return value
}

function asPath(value, fallback) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback
}

function asOptionalPath(value) {
  return typeof value === 'string' ? value.trim() : ''
}

const CHANNEL_ID = /^[a-z0-9-]{1,32}$/u
const HTTPS_URL = /^https:\/\/\S+$/u

/**
 * Sanitize the donation channel list: an entry needs a slug id and an https
 * image; an optional label (for ids the dictionaries do not name) and link.
 * Anything unusable is dropped rather than half-rendered, and an empty result
 * falls back to the built-in channels so the panel never shows nothing.
 */
function asSupportChannels(value, fallback) {
  const source = Array.isArray(value) ? value : null
  const channels = []
  for (const entry of source ?? []) {
    if (entry === null || typeof entry !== 'object') continue
    const id = typeof entry.id === 'string' ? entry.id.trim() : ''
    const image = typeof entry.image === 'string' ? entry.image.trim() : ''
    if (!CHANNEL_ID.test(id) || !HTTPS_URL.test(image)) continue
    const channel = { id, image }
    if (typeof entry.label === 'string' && entry.label.trim() !== '') channel.label = entry.label.trim()
    if (typeof entry.url === 'string' && HTTPS_URL.test(entry.url.trim())) channel.url = entry.url.trim()
    const fallbacks = Array.isArray(entry.fallbackImages)
      ? entry.fallbackImages.filter((url) => typeof url === 'string' && HTTPS_URL.test(url.trim())).map((url) => url.trim())
      : []
    if (fallbacks.length > 0) channel.fallbackImages = fallbacks
    channels.push(channel)
  }
  if (channels.length > 0) return channels
  return (source === null ? fallback : []).map((channel) => ({ ...channel }))
}

function asCodes(value, fallback) {
  if (!Array.isArray(value)) return [...fallback]
  const codes = value
    .filter((entry) => typeof entry === 'string' && entry.trim() !== '')
    .map((entry) => entry.trim().toUpperCase())
  return codes.length > 0 ? codes : [...fallback]
}

const COST_CURRENCIES = new Set(CURRENCY_CODES)
const COST_WORKDAY_RULES = new Set(['legal', 'official'])
const COST_SUBAGENT_MODES = new Set(['aggregate', 'self-only'])
const COST_UNKNOWN_MODELS = new Set(['unpriced', 'fallback'])
/** xdpool credit display modes (§3.9): both / money / points. */
const COST_XDPOOL_DISPLAY = new Set(['both', 'money', 'points'])
/** Whether the gift label may be inferred, forced on, or suppressed. */
const COST_XDPOOL_GIFT_BADGE = new Set(['auto', 'on', 'off'])
/** On/off switch for the whole credit feature. */
const COST_XDPOOL_MODES = new Set(['auto', 'off'])
/** Plan ids accepted by `cost.xdpool.plan`. */
const COST_XDPOOL_PLANS = new Set(['free', 'standard', 'standard-list', 'advanced', 'flagship', 'topup', 'custom'])
const COST_FX_POLICIES = new Set(['explicit-first', 'always'])
const COST_UPDATE_MODES = new Set(['auto', 'off'])
const HTTPS = /^https:\/\/\S+$/u
const YEAR_KEY = /^\d{4}$/u

function asCostString(value, fallback) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback
}

/** `auto` discovers the installed DSH catalog, `off` disables it, any other
 *  string is an explicit archive/directory path. */
function asCatalogSetting(value, fallback) {
  if (value === 'off') return 'off'
  if (value === 'auto' || value === undefined) return fallback
  return asCostString(value, fallback)
}

function asCostNumber(value, fallback, { min, max }) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  if (value < min) return min
  if (value > max) return max
  return value
}

function asCostBoolean(value, fallback) {
  return typeof value === 'boolean' ? value : fallback
}

function asIanaTimezone(value, fallback) {
  if (typeof value !== 'string' || value.trim() === '') return fallback
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value.trim() }).format(0)
    return value.trim()
  } catch {
    return fallback
  }
}

function asDateList(value) {
  if (!Array.isArray(value)) return []
  return value.filter((entry) => typeof entry === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(entry))
}

function asHolidayNoticeUrls(value) {
  const result = {}
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return result
  for (const [year, url] of Object.entries(value)) {
    if (YEAR_KEY.test(year) && typeof url === 'string' && HTTPS.test(url.trim())) result[year] = url.trim()
  }
  return result
}

function asMirrors(value) {
  if (!Array.isArray(value)) return [...DEFAULTS.cost.pricingUpdate.mirrors]
  const result = value.filter((url) => typeof url === 'string' && HTTPS.test(url.trim())).map((url) => url.trim())
  return result.length > 0 ? result : [...DEFAULTS.cost.pricingUpdate.mirrors]
}

function asCostSources(value) {
  const input = value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {}
  return {
    official: asCostBoolean(input.official, DEFAULTS.cost.pricingUpdate.sources.official),
    community: asCostBoolean(input.community, DEFAULTS.cost.pricingUpdate.sources.community),
    openrouter: asCostBoolean(input.openrouter, DEFAULTS.cost.pricingUpdate.sources.openrouter),
  }
}

function asPricingModels(value) {
  if (!Array.isArray(value)) return []
  return value.filter((entry) => entry !== null && typeof entry === 'object' && !Array.isArray(entry)).map((entry) => ({ ...entry }))
}

function asCostConfig(value) {
  const input = value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {}
  const calendar = input.calendar !== null && typeof input.calendar === 'object' && !Array.isArray(input.calendar) ? input.calendar : {}
  const update = input.pricingUpdate !== null && typeof input.pricingUpdate === 'object' && !Array.isArray(input.pricingUpdate) ? input.pricingUpdate : {}
  const pricing = input.pricing !== null && typeof input.pricing === 'object' && !Array.isArray(input.pricing) ? input.pricing : {}
  const base = DEFAULTS.cost
  return {
    enabled: asCostBoolean(input.enabled, base.enabled),
    currency: COST_CURRENCIES.has(input.currency) ? input.currency : base.currency,
    animation: COST_ANIMATIONS.has(input.animation) ? input.animation : base.animation,
    decimals: Math.round(asCostNumber(input.decimals, base.decimals, { min: 2, max: 6 })),
    timezone: asIanaTimezone(input.timezone, base.timezone),
    workdayRule: COST_WORKDAY_RULES.has(input.workdayRule) ? input.workdayRule : base.workdayRule,
    includeMaintenance: asCostBoolean(input.includeMaintenance, base.includeMaintenance),
    showRunningCost: asCostBoolean(input.showRunningCost, base.showRunningCost),
    maxWireTurns: Math.round(asCostNumber(input.maxWireTurns, base.maxWireTurns, { min: 20, max: 2000 })),
    subagents: COST_SUBAGENT_MODES.has(input.subagents) ? input.subagents : base.subagents,
    showSubagentBreakdown: asCostBoolean(input.showSubagentBreakdown, base.showSubagentBreakdown),
    maxWireChildren: Math.round(asCostNumber(input.maxWireChildren, base.maxWireChildren, { min: 0, max: 2000 })),
    subagentLedgerCap: Math.round(asCostNumber(input.subagentLedgerCap, base.subagentLedgerCap, { min: 20, max: 2000 })),
    fxPolicy: COST_FX_POLICIES.has(input.fxPolicy) ? input.fxPolicy : base.fxPolicy,
    calendar: {
      bundled: asCostString(calendar.bundled, base.calendar.bundled),
      holidays: asDateList(calendar.holidays),
      workdays: asDateList(calendar.workdays),
    },
    pricingUpdate: {
      mode: COST_UPDATE_MODES.has(update.mode) ? update.mode : base.pricingUpdate.mode,
      sources: asCostSources(update.sources),
      mirrors: asMirrors(update.mirrors),
      holidayNoticeUrls: asHolidayNoticeUrls(update.holidayNoticeUrls),
      intervalHours: Math.round(asCostNumber(update.intervalHours, base.pricingUpdate.intervalHours, { min: 6, max: 168 })),
      allowInsecure: asCostBoolean(update.allowInsecure, base.pricingUpdate.allowInsecure),
    },
    pricing: {
      file: typeof pricing.file === 'string' ? pricing.file.trim() : base.pricing.file,
      catalog: asCatalogSetting(pricing.catalog, base.pricing.catalog),
      unknownModel: COST_UNKNOWN_MODELS.has(pricing.unknownModel) ? pricing.unknownModel : base.pricing.unknownModel,
      fallbackModel: asCostString(pricing.fallbackModel, base.pricing.fallbackModel),
      models: asPricingModels(pricing.models),
    },
    xdpool: asXdpoolConfig(input.xdpool, base.xdpool),
  }
}

/** Normalize the `cost.xdpool` block; every field falls back to its default. */
function asXdpoolConfig(value, base) {
  const input = value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {}
  return {
    mode: COST_XDPOOL_MODES.has(input.mode) ? input.mode : base.mode,
    plan: COST_XDPOOL_PLANS.has(input.plan) ? input.plan : base.plan,
    // `null` is meaningful: it means "use the plan's built-in rate".
    cnyPerPoint: asPositiveNumber(input.cnyPerPoint),
    giftBadge: COST_XDPOOL_GIFT_BADGE.has(input.giftBadge) ? input.giftBadge : base.giftBadge,
    display: COST_XDPOOL_DISPLAY.has(input.display) ? input.display : base.display,
    baseUrl: typeof input.baseUrl === 'string' ? input.baseUrl.trim() : base.baseUrl,
    pollUsage: Math.round(asCostNumber(input.pollUsage, base.pollUsage, { min: 5, max: 3600 })),
    pollSpend: Math.round(asCostNumber(input.pollSpend, base.pollSpend, { min: 60, max: 3600 })),
    timeoutMs: Math.round(asCostNumber(input.timeoutMs, base.timeoutMs, { min: 200, max: 30000 })),
  }
}

/** A positive finite number, or `null` (absence is meaningful here). */
function asPositiveNumber(value) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : null
}

/**
 * @param {Record<string, unknown> | undefined} raw
 * @returns {{ config: typeof DEFAULTS, warnings: string[] }}
 */
export function normalizeConfig(raw) {
  const input = raw !== null && typeof raw === 'object' ? raw : {}
  const warnings = []

  const config = {
    enabled: asBoolean(input.enabled, DEFAULTS.enabled),
    scope: SCOPES.has(input.scope) ? input.scope : DEFAULTS.scope,
    releaseDelayMs: asNumber(input.releaseDelayMs, DEFAULTS.releaseDelayMs, { min: 0, max: 600_000 }),
    maxHoldHours: asNumber(input.maxHoldHours, DEFAULTS.maxHoldHours, { min: 0, max: 24 * 30 }),
    includeBackgroundJobs: asBoolean(input.includeBackgroundJobs, DEFAULTS.includeBackgroundJobs),
    includeMaintenance: asBoolean(input.includeMaintenance, DEFAULTS.includeMaintenance),
    reconcileSeconds: asNumber(input.reconcileSeconds, DEFAULTS.reconcileSeconds, { min: 0, max: 3_600 }),
    maxMaintenanceMinutes: asNumber(input.maxMaintenanceMinutes, DEFAULTS.maxMaintenanceMinutes, { min: 1, max: 24 * 60 }),
    caffeinatePath: asPath(input.caffeinatePath, DEFAULTS.caffeinatePath),
    sound: asBoolean(input.sound, DEFAULTS.sound),
    soundOnError: asBoolean(input.soundOnError, DEFAULTS.soundOnError),
    soundMinSeconds: asNumber(input.soundMinSeconds, DEFAULTS.soundMinSeconds, { min: 0, max: 3_600 }),
    soundOnlyUserTasks: asBoolean(input.soundOnlyUserTasks, DEFAULTS.soundOnlyUserTasks),
    soundPerSession: asBoolean(input.soundPerSession, DEFAULTS.soundPerSession),
    successSound: asOptionalPath(input.successSound),
    errorSound: asOptionalPath(input.errorSound),
    questionSound: asOptionalPath(input.questionSound),
    soundSchedule: normalizeSoundSchedule(input.soundSchedule),
    soundOnQuestion: asBoolean(input.soundOnQuestion, DEFAULTS.soundOnQuestion),
    questionRepeatSeconds: asNumber(input.questionRepeatSeconds, DEFAULTS.questionRepeatSeconds, { min: 0, max: 60 * 30 }),
    questionRepeatMaxMinutes: asNumber(input.questionRepeatMaxMinutes, DEFAULTS.questionRepeatMaxMinutes, { min: 0, max: 24 * 60 }),
    questionPollMs: asNumber(input.questionPollMs, DEFAULTS.questionPollMs, { min: 200, max: 10_000 }),
    language: typeof input.language === 'string' && LOCALE_TAG.test(input.language) ? input.language : null,
    supportChannels: asSupportChannels(input.supportChannels, DEFAULTS.supportChannels),
    soundVolume: asNumber(input.soundVolume, DEFAULTS.soundVolume, { min: 0, max: 3 }),
    soundMaxSeconds: asNumber(input.soundMaxSeconds, DEFAULTS.soundMaxSeconds, { min: 0, max: 3600 }),
    autoResume: asBoolean(input.autoResume, DEFAULTS.autoResume),
    autoResumeCodes: asCodes(input.autoResumeCodes, DEFAULTS.autoResumeCodes),
    autoResumeProbeHost: asPath(input.autoResumeProbeHost, DEFAULTS.autoResumeProbeHost),
    autoResumeProbePort: asNumber(input.autoResumeProbePort, DEFAULTS.autoResumeProbePort, { min: 1, max: 65_535 }),
    autoResumeProbeIntervalMs: asNumber(input.autoResumeProbeIntervalMs, DEFAULTS.autoResumeProbeIntervalMs, { min: 1_000, max: 300_000 }),
    autoResumeWindowMinutes: asNumber(input.autoResumeWindowMinutes, DEFAULTS.autoResumeWindowMinutes, { min: 1, max: 24 * 60 }),
    autoResumeMaxAttempts: asNumber(input.autoResumeMaxAttempts, DEFAULTS.autoResumeMaxAttempts, { min: 1, max: 10 }),
    cost: asCostConfig(input.cost),
  }

  for (const key of Object.keys(config)) {
    if (input[key] === undefined) continue
    if (key === 'cost') {
      // Nested cost config is normalized by asCostConfig; compare serialized
      // shapes so a valid nested row does not warn just because it is a copy.
      if (JSON.stringify(input[key] ?? null) !== JSON.stringify(config[key])) {
        warnings.push('config: "cost" contains invalid values; invalid fields were replaced')
      }
      continue
    }
    if (key === 'soundSchedule') {
      // Only provided fields can be wrong; an omitted field is filled from the
      // defaults and must not look like a rejected value.
      const raw = input[key]
      if (raw === null || typeof raw !== 'object') {
        if (raw !== undefined) warnings.push('config: "soundSchedule" must be an object; using the defaults')
        continue
      }
      const changed = ['enabled', 'start', 'end', 'rule', 'country', 'days', 'timezone']
        .some((field) => raw[field] !== undefined && JSON.stringify(raw[field]) !== JSON.stringify(config[key][field]))
      if (changed) warnings.push('config: "soundSchedule" contains invalid values; invalid fields were replaced')
      continue
    }
    if (key === 'supportChannels') {
      // Arrays of objects cannot be compared by reference; warn only when the
      // supplied list was actually dropped or rewritten.
      if (JSON.stringify(input[key]) !== JSON.stringify(config[key])) {
        warnings.push(`config: "supportChannels" contains unusable entries; kept ${config[key].length}`)
      }
      continue
    }
    if (Array.isArray(config[key])) {
      if (!Array.isArray(input[key]) || input[key].join('\u0000') !== config[key].join('\u0000')) {
        warnings.push(`config: "${key}" has an invalid value (${JSON.stringify(input[key])}); using ${JSON.stringify(config[key])}`)
      }
      continue
    }
    if (config[key] !== input[key]) {
      warnings.push(`config: "${key}" has an invalid value (${JSON.stringify(input[key])}); using ${JSON.stringify(config[key])}`)
    }
  }

  return { config, warnings }
}
