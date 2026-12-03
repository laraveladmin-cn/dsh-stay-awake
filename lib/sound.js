/**
 * Host-side completion sound.
 *
 * Plays on the machine that runs the DSH host, so the alert still arrives when
 * the window is minimised or behind other apps (a browser-side player would be
 * subject to autoplay policies and background throttling).
 *
 * Every failure path is silent: a missing player, a missing audio file or a
 * muted system must never affect the plugin's actual job.
 */

import { spawn as nodeSpawn } from 'node:child_process'

const MAC_SUCCESS = '/System/Library/Sounds/Glass.aiff'
const MAC_ERROR = '/System/Library/Sounds/Basso.aiff'
// A third voice for "the agent needs an answer": recognisably not "done" and
// not "failed", so a question never gets mistaken for the end of the work.
const MAC_QUESTION = '/System/Library/Sounds/Ping.aiff'
const LINUX_SUCCESS = '/usr/share/sounds/freedesktop/stereo/complete.oga'
const LINUX_ERROR = '/usr/share/sounds/freedesktop/stereo/dialog-error.oga'
const LINUX_QUESTION = '/usr/share/sounds/freedesktop/stereo/message.oga'

/**
 * @param {object} options
 * @param {string} options.platform
 * @param {'success'|'error'|'question'} [options.kind]
 * @param {object} [options.config]
 * @returns {{ command: string, args: string[] } | null}
 */
export function buildSoundCommand({ platform, kind = 'success', config = {} }) {
  const isError = kind === 'error'
  const isQuestion = kind === 'question'
  const volume = Number(config.soundVolume)

  if (platform === 'darwin') {
    const file = isError
      ? config.errorSound || MAC_ERROR
      : isQuestion
        ? config.questionSound || MAC_QUESTION
        : config.successSound || MAC_SUCCESS
    const args = [file]
    if (Number.isFinite(volume) && volume > 0 && volume !== 1) args.push('-v', String(volume))
    return { command: '/usr/bin/afplay', args }
  }

  if (platform === 'win32') {
    const sound = isError ? 'Hand' : isQuestion ? 'Question' : 'Asterisk'
    return {
      command: 'powershell.exe',
      args: ['-NoProfile', '-NonInteractive', '-Command', `[System.Media.SystemSounds]::${sound}.Play()`],
    }
  }

  if (platform === 'linux') {
    const file = isError
      ? config.errorSound || LINUX_ERROR
      : isQuestion
        ? config.questionSound || LINUX_QUESTION
        : config.successSound || LINUX_SUCCESS
    const args = [file]
    if (Number.isFinite(volume) && volume > 0) args.push('--volume', String(Math.round(volume * 65536)))
    return { command: 'paplay', args }
  }

  return null
}

/**
 * @param {object} options
 * @param {string} options.platform
 * @param {object} options.config normalized config (`soundVolume`, custom files)
 * @param {{ warn: (message: string) => void }} options.log
 */
export function createSound({ platform, config, log, spawn = nodeSpawn, now = Date.now, throttleMs = 1_000 }) {
  // `null` (not 0) so the very first trigger is never mistaken for a repeat.
  let lastPlayedAt = null

  /**
   * @param {'success'|'error'} kind
   * @param {{ force?: boolean }} [options] `force` skips the throttle — for the
   *   manual test button, where the click is the user asking for a sound.
   */
  function play(kind = 'success', options = {}) {
    const timestamp = now()
    if (options.force !== true && lastPlayedAt !== null && timestamp - lastPlayedAt < throttleMs) return false

    const launch = buildSoundCommand({ platform, kind, config })
    if (launch === null) return false

    try {
      const child = spawn(launch.command, launch.args, {
        stdio: 'ignore',
        windowsHide: true,
        detached: true,
      })
      child.on?.('error', (error) => log.warn(`stay-awake: sound failed: ${describe(error)}`))
      child.unref?.()
      lastPlayedAt = timestamp
      return true
    } catch (error) {
      log.warn(`stay-awake: sound failed: ${describe(error)}`)
      return false
    }
  }

  return { play }
}

function describe(error) {
  if (error instanceof Error) return error.message
  return String(error)
}
