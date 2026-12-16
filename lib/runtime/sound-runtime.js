/**
 * Assemble the host-side cue player and its popover mutation surface.
 *
 * Extracted from the activation body so the wiring (including the schedule's
 * live calendar seam) stays readable and within the per-file line budget.
 */

import { dirname, join } from 'node:path'

import { createCountryHolidays } from '../country-holidays.js'
import { createSoundAdmin } from '../sound.js'
import { createSoundsAdmin } from './sounds-admin.js'

/**
 * @param {{ platform: string, config: object, log: object, persist: () => void, statePath: string|false, soundsDir?: string, now: () => number, calendar: () => object|null, player?: object, holidays?: object, fetchImpl?: Function, autoRefresh?: boolean }} options
 */
export function createSoundRuntime({ platform, config, log, persist, statePath, soundsDir, now, calendar, player, holidays, fetchImpl, autoRefresh }) {
  const dir = soundsDir !== undefined
    ? soundsDir
    : statePath === false ? null : join(dirname(statePath), 'sounds')
  const dataDir = statePath === false ? null : dirname(statePath)
  const countryHolidays = holidays ?? createCountryHolidays({ dataDir, log, now, fetchImpl, autoRefresh })
  const refreshHolidays = (schedule) => {
    if (schedule?.enabled === true && (schedule.rule === 'legal' || schedule.rule === 'china') && schedule.country !== undefined && schedule.country !== 'CN') {
      countryHolidays.ensure?.(schedule.country)
    }
  }
  refreshHolidays(config.soundSchedule)
  const sound = player ?? createSoundAdmin({ platform, config, log, now, calendar, holidays: countryHolidays, dir })
  const soundsAdmin = createSoundsAdmin({ sound, soundsDir: dir, config, persist, platform, onSchedule: refreshHolidays })
  return { sound, soundsAdmin, holidays: countryHolidays }
}
