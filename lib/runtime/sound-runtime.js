/**
 * Assemble the host-side cue player and its popover mutation surface.
 *
 * Extracted from the activation body so the wiring (including the schedule's
 * live calendar seam) stays readable and within the per-file line budget.
 */

import { dirname, join } from 'node:path'

import { createSoundAdmin } from '../sound.js'
import { createSoundsAdmin } from './sounds-admin.js'

/**
 * @param {{ platform: string, config: object, log: object, persist: () => void, statePath: string|false, soundsDir?: string, now: () => number, calendar: () => object|null, player?: object }} options
 */
export function createSoundRuntime({ platform, config, log, persist, statePath, soundsDir, now, calendar, player }) {
  const dir = soundsDir !== undefined
    ? soundsDir
    : statePath === false ? null : join(dirname(statePath), 'sounds')
  const sound = player ?? createSoundAdmin({ platform, config, log, now, calendar, dir })
  const soundsAdmin = createSoundsAdmin({ sound, soundsDir: dir, config, persist, platform })
  return { sound, soundsAdmin }
}
