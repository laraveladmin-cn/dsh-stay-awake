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
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// The cues ship with the plugin as peak-normalised WAV files: the macOS system
// sounds sit well below full scale, so they disappear under music. These play
// at the maximum the system volume allows, and the user controls loudness from
// the OS mixer instead of an in-app slider.
const SOUND_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'sounds')
const SOUND_FILES = Object.freeze({
  success: join(SOUND_DIR, 'success.wav'),
  error: join(SOUND_DIR, 'error.wav'),
  question: join(SOUND_DIR, 'question.wav'),
})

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
  const bundled = isError ? SOUND_FILES.error : isQuestion ? SOUND_FILES.question : SOUND_FILES.success
  const configured = isError ? config.errorSound : isQuestion ? config.questionSound : config.successSound
  const file = typeof configured === 'string' && configured !== '' ? configured : bundled

  if (platform === 'darwin') {
    // afplay's -v is a linear gain: 1 is the file's own full scale (no
    // attenuation), values at or below 1 only make a cue quieter. Omit it at
    // full volume so nothing is lost to float rounding.
    const args = [file]
    if (Number.isFinite(volume) && volume > 0 && volume !== 1) args.push('-v', String(volume))
    return { command: '/usr/bin/afplay', args }
  }

  if (platform === 'win32') {
    // SystemSounds obey the "sound theme" volume and are quieter than media;
    // SoundPlayer plays the peak-normalised WAV at the system output level.
    // A non-default soundVolume needs MediaPlayer, the only built-in player
    // with a software gain stage.
    if (Number.isFinite(volume) && volume > 0 && volume !== 1) {
      const gain = Math.min(3, volume).toFixed(2)
      const quoted = file.replaceAll("'", "''")
      return {
        command: 'powershell.exe',
        args: ['-NoProfile', '-NonInteractive', '-STA', '-Command',
          `Add-Type -AssemblyName PresentationCore; $p = New-Object System.Windows.Media.MediaPlayer; $p.Open([Uri]'${quoted}'); $p.Volume = ${gain}; $p.Play(); Start-Sleep -Milliseconds 900`],
      }
    }
    const quoted = file.replaceAll("'", "''")
    return {
      command: 'powershell.exe',
      args: ['-NoProfile', '-NonInteractive', '-Command', `(New-Object System.Media.SoundPlayer '${quoted}').PlaySync()`],
    }
  }

  if (platform === 'linux') {
    const args = [file]
    // paplay's scale is 0..65536; 65536 is the maximum the mixer allows.
    if (Number.isFinite(volume) && volume > 0) args.push('--volume', String(Math.min(65536, Math.round(volume * 65536))))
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
