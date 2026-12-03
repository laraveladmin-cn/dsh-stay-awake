/**
 * Power assertion process lifecycle.
 *
 * Every exit is classified by origin, never by exit code: an exit is either
 * something this module caused (release/dispose/replacement) or an unexpected
 * death that must enter the retry ladder. There is no `-t` timeout in the
 * command lines, so a clean exit is never a normal outcome.
 */

import { spawn as nodeSpawn } from 'node:child_process'

import { buildLaunch } from './platform.js'

const TERM_GRACE_MS = 2_000
const STDIN_GRACE_MS = 5_000
const KILL_GRACE_MS = 1_000

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * @param {object} options
 * @param {string} options.platform
 * @param {object} options.config normalized config
 * @param {ReturnType<typeof createLogLike>} options.log
 */
export function createPower({ platform, config, log, spawn = nodeSpawn, delay = wait, hostPid = process.pid }) {
  /**
   * @param {'system'|'display'} scope
   * @returns {{ child: any, launch: object, expected: boolean, exited: Promise<object>, exit: object | null } | null}
   */
  function start(scope) {
    const launch = buildLaunch({ platform, scope, hostPid, caffeinatePath: config.caffeinatePath })
    if (launch === null) return null

    let child
    try {
      child = spawn(launch.command, launch.args, {
        stdio: launch.stdin ? ['pipe', 'ignore', 'ignore'] : ['ignore', 'ignore', 'ignore'],
        windowsHide: true,
        detached: platform !== 'win32',
      })
    } catch (error) {
      log.error(`spawn ${launch.kind} failed: ${describe(error)}`)
      return null
    }

    const handle = { child, launch, expected: false, exit: null, exited: null }
    handle.exited = new Promise((resolve) => {
      let settled = false
      const settle = (value) => {
        if (settled) return
        settled = true
        handle.exit = value
        resolve(value)
      }
      child.once('exit', (code, signal) => settle({ code, signal }))
      child.once('error', (error) => settle({ code: null, signal: null, error: describe(error) }))
    })

    if (launch.stdin) {
      // EPIPE is expected when the host dies before the holder reads stdin.
      child.stdin.on('error', () => {})
    }

    return handle
  }

  /** @param {ReturnType<typeof start>} handle */
  async function stop(handle) {
    if (handle === null || handle === undefined) return
    handle.expected = true
    const { child, launch } = handle
    if (child === undefined || child === null) return

    signal(child, 'SIGTERM', platform)

    if (launch.stdin) {
      try {
        child.stdin.end()
      } catch {
        // The pipe is already gone; the exit wait below still applies.
      }
    }

    const grace = launch.stdin ? STDIN_GRACE_MS : TERM_GRACE_MS
    const settled = await Promise.race([handle.exited, delay(grace).then(() => 'timeout')])
    if (settled !== 'timeout') return

    signal(child, 'SIGKILL', platform)
    await Promise.race([handle.exited, delay(KILL_GRACE_MS)])
  }

  return { start, stop }
}

function signal(child, name, platform) {
  if (child.exitCode !== null || child.signalCode !== null) return
  try {
    if (platform !== 'win32' && typeof child.pid === 'number') {
      // Kill the whole group: systemd-inhibit owns a watchdog child.
      process.kill(-child.pid, name)
      return
    }
  } catch {
    // Fall through to the direct kill; the group may already be gone.
  }
  try {
    child.kill(name)
  } catch {
    // Nothing left to signal.
  }
}

function describe(error) {
  if (error instanceof Error) return error.message
  return String(error)
}

/** @typedef {ReturnType<typeof import('./log.js').createLog>} createLogLike */
