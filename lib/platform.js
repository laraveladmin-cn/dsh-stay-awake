/**
 * Platform backends: the exact commands that hold a system power assertion.
 *
 * Every builder is pure so the generated command line can be unit tested
 * without spawning anything. Three invariants matter more than the flags:
 *
 * 1. The assertion must die with the DSH host process (crash safety).
 * 2. `scope: 'system'` must never touch the display.
 * 3. `scope: 'display'` may keep the screen on, nothing more.
 */

const ES_CONTINUOUS = 0x80000000
const ES_SYSTEM_REQUIRED = 0x00000001
const ES_DISPLAY_REQUIRED = 0x00000002

function windowsScript(scope) {
  const flags = scope === 'display'
    ? (ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED) >>> 0
    : (ES_CONTINUOUS | ES_SYSTEM_REQUIRED) >>> 0
  return [
    '$ErrorActionPreference = "Stop"',
    '$signature = \'[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint esFlags);\'',
    '$power = Add-Type -MemberDefinition $signature -Name StayAwake -Namespace DshStayAwake -PassThru',
    `[void]$power::SetThreadExecutionState(${flags})`,
    // stdin EOF means the host process is gone: release and exit.
    'try { while ($null -ne [Console]::In.ReadLine()) { } }',
    `finally { [void]$power::SetThreadExecutionState(${ES_CONTINUOUS}) }`,
  ].join('\n')
}

/**
 * @param {object} options
 * @param {string} options.platform `process.platform`
 * @param {'system'|'display'} options.scope
 * @param {number} options.hostPid pid whose death must release the assertion
 * @param {string} options.caffeinatePath macOS binary override
 * @returns {{ kind: string, command: string, args: string[], stdin: boolean, displayScope: boolean } | null}
 */
export function buildLaunch({ platform, scope, hostPid, caffeinatePath = '/usr/bin/caffeinate' }) {
  if (!Number.isInteger(hostPid) || hostPid <= 0) return null
  const displayScope = scope === 'display'

  if (platform === 'darwin') {
    const args = []
    if (displayScope) args.push('-d')
    // -i: block idle system sleep. -w: exit when the watched pid exits.
    // Deliberately no -u: declaring the user active can wake the display and
    // is the opposite of letting the screen stay off overnight.
    args.push('-i', '-w', String(hostPid))
    return { kind: 'caffeinate', command: caffeinatePath, args, stdin: false, displayScope }
  }

  if (platform === 'win32') {
    return {
      kind: 'setthreadexecutionstate',
      command: 'powershell.exe',
      args: [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        windowsScript(scope),
      ],
      stdin: true,
      displayScope,
    }
  }

  if (platform === 'linux') {
    const what = displayScope ? 'idle:sleep' : 'sleep'
    return {
      kind: 'systemd-inhibit',
      command: 'systemd-inhibit',
      args: [
        `--what=${what}`,
        '--who=dsh-stay-awake',
        '--why=DSH unattended work is still running',
        '--mode=block',
        '/bin/sh',
        '-c',
        `while kill -0 ${hostPid} 2>/dev/null; do sleep 2; done`,
      ],
      stdin: false,
      displayScope,
    }
  }

  return null
}

export function backendName(platform) {
  if (platform === 'darwin') return 'caffeinate'
  if (platform === 'win32') return 'setthreadexecutionstate'
  if (platform === 'linux') return 'systemd-inhibit'
  return null
}

/** Human-verifiable status sources used by docs and the diagnostics payload. */
export function verifyCommand(platform) {
  if (platform === 'darwin') return 'pmset -g assertions'
  if (platform === 'win32') return 'powercfg /requests'
  if (platform === 'linux') return 'systemd-inhibit --list'
  return null
}
