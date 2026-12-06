/**
 * Config normalization for the Stay Awake plugin.
 *
 * This plugin deliberately declares no `Config` schema: it must keep working
 * with no third-party runtime dependency, and the Loader still passes the row's
 * `config` object through unchanged. Every value is therefore validated here
 * and an invalid value falls back to its default with a warning instead of
 * refusing to load.
 */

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
  soundMinSeconds: 20,
  soundOnlyUserTasks: true,
  successSound: '',
  errorSound: '',
  questionSound: '',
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
  soundVolume: 1,
  // "Retry the turn that died with the network": on by default, but it only
  // fires for a lost connection, never for a user abort or an approval wait.
  autoResume: true,
  autoResumeCodes: Object.freeze(['TRANSPORT', 'TIMEOUT']),
  autoResumeProbeHost: 'api.deepseek.com',
  autoResumeProbePort: 443,
  autoResumeProbeIntervalMs: 15_000,
  autoResumeWindowMinutes: 60,
  autoResumeMaxAttempts: 3,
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
  if (typeof state?.language === 'string' && LOCALE_TAG.test(state.language)) next.language = state.language
  else if (state !== null && typeof state === 'object' && 'language' in state && state.language === null) next.language = null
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

function asCodes(value, fallback) {
  if (!Array.isArray(value)) return [...fallback]
  const codes = value
    .filter((entry) => typeof entry === 'string' && entry.trim() !== '')
    .map((entry) => entry.trim().toUpperCase())
  return codes.length > 0 ? codes : [...fallback]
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
    successSound: asOptionalPath(input.successSound),
    errorSound: asOptionalPath(input.errorSound),
    questionSound: asOptionalPath(input.questionSound),
    soundOnQuestion: asBoolean(input.soundOnQuestion, DEFAULTS.soundOnQuestion),
    questionRepeatSeconds: asNumber(input.questionRepeatSeconds, DEFAULTS.questionRepeatSeconds, { min: 0, max: 60 * 30 }),
    questionRepeatMaxMinutes: asNumber(input.questionRepeatMaxMinutes, DEFAULTS.questionRepeatMaxMinutes, { min: 0, max: 24 * 60 }),
    questionPollMs: asNumber(input.questionPollMs, DEFAULTS.questionPollMs, { min: 200, max: 10_000 }),
    language: typeof input.language === 'string' && LOCALE_TAG.test(input.language) ? input.language : null,
    soundVolume: asNumber(input.soundVolume, DEFAULTS.soundVolume, { min: 0, max: 3 }),
    autoResume: asBoolean(input.autoResume, DEFAULTS.autoResume),
    autoResumeCodes: asCodes(input.autoResumeCodes, DEFAULTS.autoResumeCodes),
    autoResumeProbeHost: asPath(input.autoResumeProbeHost, DEFAULTS.autoResumeProbeHost),
    autoResumeProbePort: asNumber(input.autoResumeProbePort, DEFAULTS.autoResumeProbePort, { min: 1, max: 65_535 }),
    autoResumeProbeIntervalMs: asNumber(input.autoResumeProbeIntervalMs, DEFAULTS.autoResumeProbeIntervalMs, { min: 1_000, max: 300_000 }),
    autoResumeWindowMinutes: asNumber(input.autoResumeWindowMinutes, DEFAULTS.autoResumeWindowMinutes, { min: 1, max: 24 * 60 }),
    autoResumeMaxAttempts: asNumber(input.autoResumeMaxAttempts, DEFAULTS.autoResumeMaxAttempts, { min: 1, max: 10 }),
  }

  for (const key of Object.keys(config)) {
    if (input[key] === undefined) continue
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
