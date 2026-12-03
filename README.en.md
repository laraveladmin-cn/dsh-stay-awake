# Stay Awake · 守夜

**A DeepSeek Harness plugin that keeps the machine awake only while unattended work is still running, then releases automatically.**

[简体中文](README.md) · [English](README.en.md) · [Repository](https://gitee.com/laravel-admin/dsh-stay-awake)

`@laraveladmin/dsh-stay-awake` · macOS / Windows / Linux

<p>
  <img alt="version" src="https://img.shields.io/badge/version-0.1.0-blue">
  <img alt="platform" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-4c6ef5">
  <img alt="license" src="https://img.shields.io/badge/license-MIT-green">
</p>

---

## Why this exists

Long DSH tasks die quietly when the machine idle-sleeps: processes are suspended, streams drop, model requests time out, and background builds stop halfway. The operating system cannot tell that the work is still alive — **Stay Awake** can. It holds the system assertion while work is running and lets go when there is none, so you never have to remember to turn it on or off.

## What counts as work

Most existing plugins equate "a task" with "a session in the running state". DSH has at least three states where **the session is not running but work continues**:

| Source | Signal | Why it needs its own handling |
|---|---|---|
| Running agent turns | `agent/status` + `ctx.agents.list()` | The main path: streaming output and tool execution |
| Background jobs | `ctx.jobs` plus durable events `job/registered` / `job/settled` | `run_in_background` keeps running after the agent idles |
| Maintenance | session events `compaction/start` → `compaction/end` | `Agent.status` reports idle during a manual `/compact` |

The rule is a pure function: `wanted = enabled && (agents + maintenance + jobs > 0)`. Exactly one system power assertion is held process-wide.

## Behaviour

- **Release debounce** (30s): the last work item ending does not release immediately; a new turn inside the window cancels it.
- **Hold cap** (8h): the assertion is rebuilt rather than abandoned, so day-long tasks are unaffected.
- **Crash safety**: the assertion is bound to the DSH host process — `caffeinate -w <pid>` on macOS, stdin EOF on Windows, a host watchdog on Linux. A host crash can never pin the machine awake forever.
- **Retry ladder**: an unexpected assertion exit retries with 1s → 60s backoff, never gives up, and logs once per failure round.
- **Reconciliation**: every 60 seconds the live registry corrects the state, covering missed events and plugin reloads.

## Install

Installing from a local directory is the supported path today (the package is not published yet):

1. Clone the repository.
2. Open DSH → **Plugins** → **Add plugin** and choose the repository directory.
3. Reload the session page; the indicator appears in the composer status bar.

Or use the plugin manager:

```text
plugin_manager action: install_bundle target: /absolute/path/to/dsh-stay-awake
```

## Configure

Override the row by id in the profile's `cordis.patch.yml`:

```yaml
- id: stay-awake
  name: '@laraveladmin/dsh-stay-awake'
  config:
    enabled: true                # master switch
    scope: system                # system = allow display sleep; display = keep the screen on too
    releaseDelayMs: 30000        # release debounce in ms, 0 = release immediately
    maxHoldHours: 8              # hold cap in hours, 0 = no cap
    includeBackgroundJobs: true  # count background jobs
    includeMaintenance: true     # count manual /compact maintenance
    reconcileSeconds: 60         # reconciliation interval, 0 = disabled
    maxMaintenanceMinutes: 120   # longest a maintenance bracket may stay open
    caffeinatePath: /usr/bin/caffeinate   # macOS only, advanced override
```

Invalid values fall back to their defaults with a warning; a bad config never blocks loading.

## Verify

The indicator sits in the composer status bar, after the shipped `activity` and `usage` entries. It reports one of: holding, not holding, releasing, error, unknown (host unreachable), or off. Hover it for active sources, backend, hold duration and version. The indicator is read-only in v0.1.

```bash
# macOS: exactly one assertion while working, no output when idle
pmset -g assertions | grep -A2 caffeinate
pgrep -fl "caffeinate -i -w"
```

```powershell
# Windows
powercfg /requests
```

```bash
# Linux
systemd-inhibit --list
```

## Limitations

**What no user-space tool can block**: lid-close sleep, manual sleep, critical-battery sleep, and MDM policies. On macOS a closed lid keeps running only through clamshell mode (power plus an external display). Inside WSL the plugin can only inhibit the distribution, not the Windows host.

**Verification scope**: macOS is the author's real-hardware acceptance platform; see the [verification record](docs/VERIFICATION.md) (Chinese) for per-case evidence. Windows and Linux ship with implementations and unit tests, but their power effect must be confirmed on the corresponding machine. A release note will never present "implemented" as "verified".

**What it deliberately does not do**: modify system power plans, request privileges, use the network, read session content, or write any local file (all state is in memory and resets on restart).

## Internationalization

- The composer indicator follows the active DSH locale, with built-in Simplified Chinese and English; other locales fall back to English.
- The plugin manager title and description are localized as well (`locale/zh.json`, `locale/en.json`).
- Repository documentation: [简体中文](README.md) / [English](README.en.md).

## Development

```bash
node --test test/*.test.js              # 39 unit and wiring tests, no DSH runtime needed
node --test test/integration/*.test.js  # macOS integration tests (real caffeinate + kernel ledger)
```

Layout:

```
index.js          host entry: event wiring, reconciliation, route, lifecycle
client.js         browser half: composer status-bar indicator with zh/en dictionaries
lib/config.js     config validation and defaults
lib/activity.js   activity bookkeeping (pure data structure)
lib/controller.js assertion state machine (injectable clock and power)
lib/platform.js   per-platform command generation (pure functions)
lib/power.js      assertion process lifecycle
lib/server.js     same-origin status route
docs/REQUIREMENTS.md  requirements and acceptance criteria
docs/VERIFICATION.md  real-machine verification record and known gaps
test/             unit and wiring tests
test/integration/ integration tests (macOS)
```

## License

[MIT](LICENSE)
