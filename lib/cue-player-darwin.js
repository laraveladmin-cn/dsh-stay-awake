/**
 * macOS cue player with a fade-out stop.
 *
 * `afplay` has no fade: the only way to stop it is SIGTERM, which tears the
 * audio queue down mid-waveform — the click users hear when DSH quits while a
 * long custom cue (a song) is playing. macOS ships nothing else that can fade
 * a running sound, so this player is a short JavaScript-for-Automation script
 * driving `NSSound` (volume is settable while it plays) through osascript.
 *
 * Stop is signalled with a flag FILE, not a signal: the player polls the file
 * every 20 ms, ramps the volume to zero over ~160 ms, then stops and exits.
 * The host only writes the file, so it can exit immediately; the detached
 * player finishes the fade on its own.
 *
 * If NSSound cannot load or play the file (for example a locked-down session)
 * the script throws, osascript exits non-zero, and the host falls back to the
 * plain afplay path — the cue still plays, just without the fade.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const CACHE_DIR = join(tmpdir(), 'dsh-stay-awake-cues')

export const FADE_PLAYER_SCRIPT = `ObjC.import('Foundation')
ObjC.import('AppKit')
function pump(ms) {
  $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(ms / 1000))
}
function run(argv) {
  const file = argv[0]
  const volume = Number(argv[1] || 1)
  const stopFile = argv[2] || ''
  const maxMs = Number(argv[3] || 0)
  const fm = $.NSFileManager.defaultManager
  const sound = $.NSSound.alloc.initWithContentsOfFileByReference(file, false)
  if (sound.isNil()) throw new Error('cue: cannot load ' + file)
  sound.volume = volume
  if (sound.play !== true) throw new Error('cue: cannot play ' + file)
  const started = Date.now()
  const durationMs = Number(sound.duration) > 0 ? Number(sound.duration) * 1000 : 0
  const deadline = maxMs > 0 ? maxMs : durationMs > 0 ? durationMs + 3000 : 0
  while (true) {
    if (stopFile !== '' && fm.fileExistsAtPath(stopFile)) {
      for (let i = 1; i <= 8; i++) {
        sound.volume = volume * (1 - i / 8)
        pump(20)
      }
      sound.stop
      try { fm.removeItemAtPathError(stopFile, null) } catch (e) {}
      return 0
    }
    if (deadline > 0 && Date.now() - started >= deadline) {
      sound.stop
      return 0
    }
    if (sound.isPlaying !== true) return 0
    // NSSound delivers its playback callbacks on the run loop: a plain sleep
    // starves them, so play() reports true yet nothing is ever heard and
    // isPlaying stays true forever. Pump the loop instead of sleeping.
    pump(20)
  }
}
`

/** Write the player script when it is missing or stale; returns its path (null on failure). */
export function fadePlayerScript(dir = CACHE_DIR) {
  try {
    mkdirSync(dir, { recursive: true })
    const path = join(dir, 'cue-player.js')
    let current = null
    try {
      current = readFileSync(path, 'utf8')
    } catch {
      current = null
    }
    if (current !== FADE_PLAYER_SCRIPT) writeFileSync(path, FADE_PLAYER_SCRIPT)
    return path
  } catch {
    return null
  }
}

let stopCounter = 0

/** A unique flag path the player watches for "fade out now". */
export function makeStopFile(dir = CACHE_DIR) {
  stopCounter += 1
  return join(dir, `stop-${process.pid}-${Date.now()}-${stopCounter}.flag`)
}

/** The osascript command line that plays one cue with fade-out stop. */
export function fadePlayerLaunch({ file, volume = 1, maxMs = 0, stopFile, script }) {
  return {
    command: '/usr/bin/osascript',
    args: ['-l', 'JavaScript', script, String(file), String(volume), String(stopFile), String(maxMs)],
  }
}

export { existsSync as fadePlayerScriptExists }
