import { isCurrency } from './cost/currencies.js'
import { COST_ANIMATIONS } from './config.js'
import { sanitizeSchedulePatch } from './sound-schedule.js'
/**
 * UI-owned state persistence.
 *
 * The popover can change two settings that must survive a reload; everything
 * else (debounce, hold cap, reconciliation) stays in `cordis.patch.yml`.
 *
 * Deliberately a plain JSON file under the DSH plugin-data directory instead of
 * the Host `storage` service: two booleans do not justify an async storage
 * handshake, and a deterministic file can be verified end to end.
 */

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

const STATE_VERSION = 1
const SCOPES = new Set(['system', 'display'])
/** xdpool credit display modes; must match `lib/config.js`. */
const COST_DISPLAY_MODES = new Set(['both', 'money', 'points'])

export function defaultStatePath() {
  return join(homedir(), '.dsh', 'plugin-data', 'dsh-stay-awake', 'state.json')
}

/** Keep only fields this version understands and that pass their own validation. */
export function sanitizeState(raw) {
  const result = {}
  if (raw === null || typeof raw !== 'object') return result
  if (typeof raw.enabled === 'boolean') result.enabled = raw.enabled
  if (SCOPES.has(raw.scope)) result.scope = raw.scope
  if (typeof raw.sound === 'boolean') result.sound = raw.sound
  if (typeof raw.soundPerSession === 'boolean') result.soundPerSession = raw.soundPerSession
  if (typeof raw.autoResume === 'boolean') result.autoResume = raw.autoResume
  // The credit display mode is a UI preference: persisted here so it survives a
  // reload without a config edit (same reason as the currency).
  if (COST_DISPLAY_MODES.has(raw.costDisplay)) result.costDisplay = raw.costDisplay
  if (typeof raw.language === 'string' && /^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/u.test(raw.language)) {
    result.language = raw.language
  }
  // Absolute paths of the three custom cues selected from the popover. They
  // live under the plugin-data directory, so recording them here is enough to
  // restore them across restarts.
  for (const kind of ['successSound', 'errorSound', 'questionSound']) {
    const value = raw[kind]
    if (typeof value === 'string' && value.startsWith('/') && value.length < 1024) result[kind] = value
  }
  // Work-hours cue switching. Only the fields the user actually saved are kept,
  // so a partial file still lets the patch layer provide the rest.
  const schedule = sanitizeSchedulePatch(raw.soundSchedule)
  if (schedule !== null) result.soundSchedule = schedule
  // Cost statistics preferences: the switch and display currency live in the
  // panel; the subagent mode is a display-scope decision. `costNoticeShown`
  // makes the first-run hint one-shot.
  if (typeof raw.costEnabled === 'boolean') result.costEnabled = raw.costEnabled
  if (isCurrency(raw.costCurrency)) result.costCurrency = raw.costCurrency
  if (raw.costSubagents === 'aggregate' || raw.costSubagents === 'self-only') result.costSubagents = raw.costSubagents
  if (COST_ANIMATIONS.has(raw.costAnimation)) result.costAnimation = raw.costAnimation
  if (raw.costNoticeShown === true) result.costNoticeShown = true
  return result
}

/**
 * @returns {{ state: { enabled?: boolean, scope?: 'system'|'display', sound?: boolean, soundPerSession?: boolean, autoResume?: boolean, language?: string, successSound?: string, errorSound?: string, questionSound?: string, soundSchedule?: object }, warning: string | null }}
 */
export function loadState(path) {
  let text
  try {
    text = readFileSync(path, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return { state: {}, warning: null }
    return { state: {}, warning: `state file unreadable (${error?.code ?? 'error'}); using defaults` }
  }
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    return { state: {}, warning: 'state file is not valid JSON; using defaults' }
  }
  if (parsed === null || typeof parsed !== 'object') {
    return { state: {}, warning: 'state file has no object root; using defaults' }
  }
  return { state: sanitizeState(parsed), warning: null }
}

/**
 * Atomic write: a crash mid-write leaves the previous file intact.
 * @returns {{ ok: true } | { ok: false, error: string }}
 */
export function saveState(path, state) {
  try {
    mkdirSync(dirname(path), { recursive: true })
    const temporary = `${path}.${process.pid}.tmp`
    const body = JSON.stringify({ version: STATE_VERSION, ...sanitizeState(state) }, null, 2)
    writeFileSync(temporary, `${body}\n`, 'utf8')
    renameSync(temporary, path)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}
