/**
 * Mutation surface shared by the HTTP status handler and the settings panel.
 * Keeps configuration/persistence details out of the activation body.
 */

import { clearCustomSound, restoreCustomSound, saveCustomSound } from '../sound.js'
import { readScheduleInput } from '../sound-schedule.js'

/**
 * @param {{ sound: object, soundsDir: string | null, config: object, persist: () => void, platform: string, onSchedule?: Function }} options
 */
export function createSoundsAdmin({ sound, soundsDir, config, persist, platform, onSchedule }) {
  const configKey = (kind) => (kind === 'error' ? 'errorSound' : kind === 'question' ? 'questionSound' : 'successSound')
  return {
    status: () => (typeof sound.status === 'function' ? { ...sound.status(), customAllowed: soundsDir !== null } : null),
    stop: () => (typeof sound.stop === 'function' ? sound.stop() : false),
    toggle: (kind) => (typeof sound.toggle === 'function' ? sound.toggle(kind) : null),
    cue: (kind, options) => (typeof sound.cue === 'function' ? sound.cue(kind, options) : null),
    /** Validate and persist the work-hours schedule; the player reads it live. */
    setSchedule: (body) => {
      const parsed = readScheduleInput(body)
      if (!parsed.ok) return { ok: false, code: parsed.error }
      config.soundSchedule = parsed.value
      persist()
      if (typeof onSchedule === 'function') {
        try { onSchedule(parsed.value) } catch { /* best effort */ }
      }
      return { ok: true }
    },
    restore: (kind) => {
      if (soundsDir === null) return { ok: false, code: 'nostore' }
      const restored = restoreCustomSound({ kind, dir: soundsDir })
      if (restored.ok) {
        config[configKey(kind)] = restored.path
        persist()
      }
      return restored
    },
    save: ({ kind, name, data }) => {
      if (soundsDir === null) return { ok: false, code: 'nostore' }
      const saved = saveCustomSound({ platform, kind, name, data, dir: soundsDir })
      if (saved.ok) {
        config[configKey(kind)] = saved.path
        persist()
      }
      return saved
    },
    reset: (kind) => {
      const key = configKey(kind)
      clearCustomSound({ kind, dir: soundsDir ?? '', path: config[key] ?? '' })
      config[key] = ''
      persist()
      return true
    },
  }
}
