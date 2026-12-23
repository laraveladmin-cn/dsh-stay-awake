# Stay Awake · 守夜

**A DeepSeek Harness plugin that keeps the machine awake only while unattended work is still running, then releases automatically.**

[简体中文](../README.md) · [繁體中文](zh-Hant.md) · **English** · [العربية](ar.md) · [Deutsch](de.md) · [Español](es.md) · [Français](fr.md) · [हिन्दी](hi.md) · [Bahasa Indonesia](id.md) · [Italiano](it.md) · [日本語](ja.md) · [한국어](ko.md) · [Nederlands](nl.md) · [Polski](pl.md) · [Português](pt.md) · [Русский](ru.md) · [ไทย](th.md) · [Türkçe](tr.md) · [Tiếng Việt](vi.md)

`@laraveladmin/dsh-stay-awake` · macOS / Windows / Linux

<p>
  <img alt="version" src="https://img.shields.io/badge/version-0.16.0-blue">
  <img alt="platform" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-4c6ef5">
  <img alt="ci" src="https://github.com/laraveladmin-cn/dsh-stay-awake/actions/workflows/ci.yml/badge.svg">
  <img alt="license" src="https://img.shields.io/badge/license-MIT-green">
  <a href="https://www.npmjs.com/package/@laraveladmin/dsh-stay-awake"><img alt="npm monthly downloads" src="https://img.shields.io/npm/dm/@laraveladmin/dsh-stay-awake"></a>
  <a href="https://www.npmjs.com/package/@laraveladmin/dsh-stay-awake"><img alt="npm total downloads" src="https://img.shields.io/npm/dt/@laraveladmin/dsh-stay-awake"></a>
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

## Sounds

Three moments each get one cue, played on the machine that runs the DSH host — they reach you even when the window is minimised.

- **Done**: by default one chime per work segment (from work starting to everything finishing), including background jobs and multiple sessions; open "Sound settings → Manage" and turn on "Per-session completion cues" if each session should chime as soon as its own task really finishes (off by default, see below). Built-in rising two-note chime at the maximum system volume.
- **Custom cues**: panel → "Sound settings → Manage" lets you pick a local file for Done / Failed / Your turn (WAV / MP3 / M4A / OGG / AIFF / FLAC, ≤ 5 MB). The file is copied into the plugin-data directory, so moving or deleting the original does not break playback; the choice applies immediately, persists, and can be reset to the built-in cue. On macOS OGG/FLAC are converted to WAV first.
- **Work-hours cues**: the same "Sound settings → Manage" view has a work-hours switch. Inside the window (default 09:00–18:00) the built-in system cue plays; outside it your chosen cue plays. Workdays can be **statutory holidays** for a chosen country/region (default China, which includes make-up workdays; the country list is searchable by native name, interface-language name, English name or code, and shows bilingual native + interface-language names like the language switcher — a single name when both agree), or Mon–Fri, custom days or every day. When a country has no holiday data yet the rule temporarily falls back to Mon–Fri and says so; an end before the start means a night shift; the time zone follows the host by default and can be searched by IANA name or UTC offset (e.g. +8, UTC+03:00) and overridden in a fixed-height popover (UTC offset shown, no panel height change); the section sits below the cue list and its form stays mounted but disabled when off (toggling never changes the card height); preview can audition "Now / Work hours / Other hours". Off by default, so existing cues are unchanged.
- **Per-session completion cues (optional, off by default)**: the default above still plays once when all work is over. Turn on "Per-session completion cues" under "Sound settings → Manage" (or set `soundPerSession: true`) and, when several sessions run together, each session plays its own cue as soon as its task is really finished; the final session still rings only its own once. A session counts as finished only after its own agent, subagent tree, maintenance and owned background jobs are all done. Goal rounds stay silent until the goal really leaves the `active` phase; a temporary driver disarm (for example while waiting for an auto-retry after a network loss) does not ring. The existing `sound`, `enabled`, `soundOnError`, `soundOnlyUserTasks` (a finished goal still rings) and `soundMinSeconds` (now measured from this session's task start) rules still apply; user aborts and other silent endings stay silent. With the switch on, the whole-segment completion cue is replaced, so the last session is not announced twice. Note: the player's existing "at most one cue per second / one cue at a time" limits remain — sessions finishing within the same second produce only the first audible cue.
- **Quick stop in the dock**: while a cue plays, a small ⏹ button sits at the right edge of the "Stay awake" pill; one click stops it without opening the panel and without changing the pill's width. It hides at most 1.5 s after playback so short chimes do not flicker.
- **Restore last**: "Reset" keeps the previous custom cue; a "Restore last" button appears in its place and brings it back without picking the file again.
- **Stopping**: only one cue plays at a time (a new one stops the previous); long cues **play to their natural end** by default and can always be stopped from the panel. Set `soundMaxSeconds` (>0) only if you want a hard cap (0 = unlimited).
- **You pressed stop**: silent. You are at the keyboard, and a "done" chime would be a lie.
- **Goals / autonomous work**: stage completions stay silent; by default the whole goal rings once when it disarms; with per-session cues on, it rings once the goal really leaves `active` and that session has no work left; a question or approval in the middle still rings.
- **Failed**: only when the turn **really errored** (`error`). Built-in low two-note cue. A stop you pressed, a rejected approval, a subagent wound down by its parent, `max-tokens` or `forked` do not count; when a work segment contains several turns, the **last ordinary-session turn** decides, so a retried success no longer rings the failure cue.
- **Your turn**: the agent asked a question (`ask_user_question`) or a tool call waits for approval — rings immediately, with a neutral built-in chime. This is the only cue that can fire while the turn is still open; without it the agent would wait for you in silence. It is detected by reading the Host's `sessionState.pendingInput` every 1.5 seconds (local, no network). One short cue is easy to miss, so it **repeats every 20 seconds until you answer** (capped at 10 minutes) and stops the moment the question is answered.
- **Every completed user turn rings by default**, including a one-second "hi"; set `soundMinSeconds` to a positive value to stay silent for shorter work (0 = no minimum, the default). Autonomous goal/scheduled rounds stay silent (questions and approvals still ring).
- The panel's **Sounds** master switch covers all three; three small buttons (Done / Error / Alert) audition each cue. Clicking the same playing cue again **pauses** it, and the next click resumes; choosing another cue switches to it.
- Sound files, volume, the minimum duration and whether questions ring live in `cordis.patch.yml`.

## Retry after reconnect

A closed lid drops the connection under a running turn: DSH retries `TRANSPORT` / `TIMEOUT` five times with backoff, then stops and waits for you to press Retry. This feature **presses that button for you once the network is back**; goal-mode rounds are re-armed with `goals.resume` so the goal driver continues by itself.

- **Trigger**: a turn ended with a network-class failure (default `TRANSPORT` / `TIMEOUT`) after a model request had actually been attempted. Ordinary turns also need your input; **autonomous goal rounds do not**. A `SERVER` failure whose message clearly names a DNS/proxy resolution problem (e.g. `ENOTFOUND`, `cannot resolve tunnel destination`) is treated as a network failure too; user aborts, approval waits, rate limits and genuine server errors still never trigger it.
- **When it fires**: every 15 seconds the plugin makes a **TCP connection probe** to `api.deepseek.com:443` — handshake only, no request data, no session content read. The retry happens on the first successful probe. Timers are suspended during host sleep, so after a wake it simply keeps waiting until Wi-Fi is really up.
- **How it retries**: exactly like the Retry button — an **empty `retry` message** re-runs the failed step. No text is injected into the conversation and completed tool calls are not replayed.
- **Budget**: at most **3** automatic retries per failure, valid for **60 minutes**. A message you send yourself, or a later successful turn, resets the budget. Subagent sessions are left alone (their parent owns the failure).
- **Off means off**: switching the panel toggle off clears the queue immediately; a host restart does not keep pending retries.
- **Dependency**: needs DSH's `sessionController` service (present in Desktop and Web). Without it the feature degrades silently — keep-awake and the sound keep working.

## Cost statistics

See what each model request cost, right in the conversation. It is computed locally from the usage events the host already emits — no prompt or reply content is read, and no conversation data leaves the machine.

![Cost statistics schematic](../images/cost.en.svg)

> ① The message action row shows the turn amount right of the usage display: hover for the itemized cost (input miss / hit, cache write, output, peak / off-peak), click for per-request detail. ② The composer cost pill opens the read-only session breakdown, including the cost composition. ③ Toggle, currency and subagent scope live in the Stay Awake settings panel.

- **Per turn**: the reply's action row shows the turn's amount next to the usage display (e.g. `¥0.0123`), not on a separate line. Subagent cost is merged into the turn that created it by default and split as `main agent / subagent / total` in the detail. A turn with no reported usage (a stopped turn, an empty stream, or an all-zero usage chunk from a rejected request) shows no amount.
- **Session total and usage detail**: a cost pill next to `activity` / `usage` under the composer shows the session total, including the session's subagent tree. Clicking it opens a read-only breakdown: total / main / subagent / maintenance, the four token buckets with cache hit rate, turns / requests, peak / off-peak, per-model amounts, subagent rows and source dates (preferences are not edited here).
- **The amount is the entry point**: hover for 200 ms for the subtotal breakdown (input miss / hit / cache write / output, peak / off-peak, requests); click for per-request detail and the calculation rules — model, time, the four token buckets, unit prices, multiplier and the final amount. There is no "click to expand" button.
- **Billing rules**: every request is priced with the snapshot of prices and FX at that moment, so later price changes never rewrite history. Tiers, per-request fees, multipliers, CNY/USD and cache read/write are supported; amounts accumulate as 1e-6 CNY integers and display 4 decimals (`<0.0001` below that). DeepSeek peak/off-peak follows **Chinese statutory workdays (including make-up weekends)**: peak 09:00–12:00 and 14:00–18:00 Beijing time, off-peak is half price; `workdayRule` can switch to `official` (Mon–Fri minus holidays) or `weekday`.
- **Auto-updated prices / FX / calendar**: every day the plugin assembles public sources — the official DeepSeek pricing page (Markdown), the ECB reference-rate XML and gov.cn holiday notices. When an official source is unavailable it falls back to community sources (LiteLLM, holiday-cn) and labels the source in the panel; failures keep the last good cache and built-in 2025–2027 data is the last resort, so **you never maintain a price JSON by hand**. Refreshed data is cached in `pricing-cache.json`, so a restart works immediately.
- **DSH model catalog fallback**: at startup the plugin reads the model catalog shipped inside the local DSH installation (the 42 providers / ~1,700 models its settings expose, each with a unit price) and covers the providers and models the public tables lack (HuggingFace, Google, Together, GitHub Copilot, Bedrock, OpenRouter, …). The catalog ranks after the official/community prices and before the bundled snapshot; DeepSeek keeps the official peak/off-peak rules; zero-priced plan models stay "unpriced". Disable with `cost.pricing.catalog: off`, or point it at an `app.asar` / unpacked directory.
- **Third-party models**: rules match the provider/model of each request (`assistant/message.source`). Common models come from the community source as list price; gateway markups or private prices can be overridden with `cost.pricing.models` / `cost.pricing.file`; switching models mid-session keeps old turns on their old rules. When a DSH provider id differs from the public price table it is priced through an alias: `deepseek-account` → `deepseek`, `xiaomi` → `xiaomi_mimo`, `moonshotai` / `moonshotai-cn` → `moonshot`, `google-vertex` → `vertex_ai-language-models`, `zai-coding-cn` → `zai` and `minimax-cn` → `minimax` (only channels whose model ids and per-token prices match exactly; the bundled snapshot also covers the Xiaomi v2.5 / ultraspeed ids the community table lacks; details still show the raw provider); prices configured explicitly for the raw provider win.
- **Toggle and currency**: the cost panel is a read-only statistics view. All preferences — the "Cost statistics" toggle, the global display currency (CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL) and the subagent split — are edited in the Stay Awake settings panel and saved in `state.json`. The first run follows the interface language (zh→CNY, zh-Hant→TWD, en→USD, de/es/fr/it/nl/pt→EUR, ja→JPY, ko→KRW, hi→INR, id→IDR, pl→PLN, ru→RUB, ar→SAR, th→THB, tr→TRY, vi→VND), and a manual choice persists; CNY / USD use the exact request-time price and FX, while other currencies are converted with the latest public rates and marked ≈. Disabling hides both UIs and stops price updates. While the main switch is off, cost statistics are hidden too (the preference is kept).
- **Unpriced models**: tokens are still counted and the amount shows `—` with a configuration hint — the plugin never silently substitutes another model's price.
- **Privacy**: only model names and token usage from host events are read; prompts and replies are never touched, and no conversation data is sent to any third party.

## Behaviour

- **Release debounce** (30s): the last work item ending does not release immediately; a new turn inside the window cancels it.
- **Hold cap** (8h): the assertion is rebuilt rather than abandoned, so day-long tasks are unaffected.
- **Crash safety**: the assertion is bound to the DSH host process — `caffeinate -w <pid>` on macOS, stdin EOF on Windows, a host watchdog on Linux. A host crash can never pin the machine awake forever.
- **Retry ladder**: an unexpected assertion exit retries with 1s → 60s backoff, never gives up, and logs once per failure round.
- **Reconciliation**: every 60 seconds the live registry corrects the state, covering missed events and plugin reloads.

## Screenshots

The schematics above are generated per language. An actual capture of the running panel is in the [Chinese README](../README.md#效果预览), since the GUI was only captured in Chinese.


## Interface

**Composer status-bar indicator** (below the input, after the shipped `activity` and `usage` entries):

![Status-bar indicator](../images/indicator.en.svg)

**Settings panel** (click the indicator):

![Settings panel](../images/panel.en.svg)

> These are **schematics** drawn from the real layout; the palette follows the active DSH theme and the wording and controls match the implementation. Real screenshots have to be captured from a running GUI and are not bundled yet.
>
> The DSH plugin page shows the status-bar, settings-panel and cost-statistics schematics from `docs/images/`; the language switcher at the top links to the full README in all 19 languages (`meta.detail` points at `docs/DETAIL*.md`).

## Install

**Requirements**: DSH 0.2.x (Desktop or `dsh web`). The plugin has no third-party runtime dependencies and needs no Node toolchain.

Published on npm: [`@laraveladmin/dsh-stay-awake@0.16.0`](https://www.npmjs.com/package/@laraveladmin/dsh-stay-awake)

### Option 1 — install from npm (recommended)

Run this in a DSH session:

```text
plugin_manager action: install_bundle target: @laraveladmin/dsh-stay-awake
```

Then **reload the session page** (`Cmd + R` on macOS, `Ctrl + R` on Windows); the `☾ Stay awake · …` indicator appears in the composer status bar.

### Option 2 — install from Discover (self-hosted index)

DSH ships no index source. Add the index file this npm package publishes and the plugin shows up in **Discover**:

1. Open **Plugins** → **More** → **Experimental plugins** and switch on **Custom plugin indexes**.
2. Open **Discover** → **Add index source** and paste:

   ```text
   https://raw.githubusercontent.com/laraveladmin-cn/dsh-stay-awake/main/market/index.json
   ```

3. Search for "Stay awake" or `dsh-stay-awake` and install a version.

> The index is a plugin-market format 1 document, updated with every release and validated with DSH's own validator.
> Alternate: jsDelivr `https://cdn.jsdelivr.net/npm/@laraveladmin/dsh-stay-awake/market/index.json` (its cache must be purged before it exposes a new release);
> or a version-pinned mirror URL: `https://registry.npmmirror.com/@laraveladmin/dsh-stay-awake/0.16.0/files/market/index.json`

### Option 3 — install from the DSH UI (local source directory)

Use this when you want to modify the code or prefer not to use npm:

1. Clone the repository:

   ```bash
   git clone https://gitee.com/laravel-admin/dsh-stay-awake.git
   ```

2. Open DSH and go to **Plugins**.
3. Choose **Add plugin** and pick the cloned directory (the one containing `package.json`).
4. After installation, **reload the session page** (`Cmd + R` on macOS, `Ctrl + R` on Windows).

### Option 4 — ask the agent to install it

Send this to the agent in DSH:

> Install @laraveladmin/dsh-stay-awake into the current DSH profile (or clone https://gitee.com/laravel-admin/dsh-stay-awake and install it).

### Post-install checks

| Check | Expected |
|---|---|
| Composer status bar | The "Stay awake" indicator appears |
| Plugins page | A "Stay awake" row whose title and description follow the UI language |
| macOS assertion | `pmset -g assertions \| grep caffeinate` shows an entry while a session is running |
| Idle release | About 30 seconds after the session ends, the same command prints nothing |

## Updating

How the plugin updates depends on how it was installed:

| Installed from | How to update |
|---|---|
| **npm / plugin manager** (recommended) | Open **Plugins**: the toolbar reports updatable plugins and the card shows **Update available**. Confirm; DSH's `pluginManager.updateBundle` verifies the target exists, declares a bundle and accepts the running DSH version, and rolls back on failure. Profiles without HMR ask for a restart |
| **Discover (index source)** | Once the index lists a newer version the entry shows both; installing the new version updates it |
| **A Git spec** | Update to a new commit (DSH only accepts Git targets pinned to a full commit) |
| **A local directory (`link:`)** | No versioning: `git pull`, the plugin hot-reloads; restart if prompted |

Worth knowing:

- **Settings survive**: an update only replaces the package; the `cordis.patch.yml` config and the plugin's state file (`~/.dsh/plugin-data/dsh-stay-awake/state.json`) are kept.
- **Updates are saved as an exact version**: DSH writes the exact installed version, so it does not follow `latest`; the next release needs another manual update.
- **The plugin never checks for updates itself** — deliberate, it promises no network access. Update detection belongs to the DSH plugin manager.
- Current version: the popover footer shows `vX.Y.Z`; `npm view @laraveladmin/dsh-stay-awake version` shows the latest published one.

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
    sound: true                  # sounds master switch (panel toggle)
    soundOnError: true           # different sound for failures
    soundMinSeconds: 0          # stay silent below this duration, 0 = always
    soundOnlyUserTasks: true     # ignore autonomous rounds
    soundPerSession: false       # false: one cue after all work ends; true: each session cues on its own completion
    soundOnQuestion: true        # ring when a question/approval waits (no separate toggle)
    questionSound: ''            # custom "your turn" sound file (absolute path)
    questionRepeatSeconds: 20    # repeat the cue while unanswered, 0 = once
    questionRepeatMaxMinutes: 10 # longest repeat window
    language: null               # interface language override, null = follow DSH
    supportChannels:             # donation channels for the panel's Support view
      - { id: alipay, image: https://www.laraveladmin.cn/dist/img/alipay.jpg }
      - { id: wechat, image: https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg }
      # 每个通道可选 fallbackImages：主图加载失败时按顺序尝试镜像（README 下方有说明）
    questionPollMs: 1500         # how often pending human input is checked
    soundVolume: 1               # 0-3, 1 = maximum (macOS normalises the system cue); lower is quieter
    soundMaxSeconds: 0           # hard cap for long cues in seconds, 0 = play to the end
    soundSchedule:              # work-hours cues (the panel writes state.json)
      enabled: false            # off by default; built-in cue in the window, custom outside
      start: '09:00'              # left-closed, right-open; start > end means a night shift
      end: '18:00'
      rule: legal               # legal (statutory holidays per country) | weekdays | custom | everyday
      country: CN               # country/region: CN (China, incl. make-up workdays) or any Nager.Date ISO code
      days: [1, 2, 3, 4, 5]     # used by rule=custom; 0=Sunday … 6=Saturday
      timezone: null            # null = host IANA zone; or e.g. Asia/Shanghai
    successSound: ''             # custom completion file (absolute path)
    errorSound: ''               # custom failure file
    autoResume: true             # retry after reconnect (panel toggle)
    autoResumeCodes: [TRANSPORT, TIMEOUT]   # failure codes that trigger it (SERVER has a DNS/proxy special case)
    autoResumeProbeHost: api.deepseek.com   # probe target (TCP, no data sent)
    autoResumeProbePort: 443
    autoResumeProbeIntervalMs: 15000        # probe interval
    autoResumeWindowMinutes: 60             # how long a failure stays retryable
    autoResumeMaxAttempts: 3                # automatic retries per failure
    cost:                       # cost statistics (toggle/currency in the panel write state.json)
      enabled: true             # master switch; off hides both UIs and stops price updates
      currency: CNY             # CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL, defaults to the interface language
      decimals: 4               # max fraction digits
      timezone: Asia/Shanghai   # timezone for peak/off-peak and "today"
      workdayRule: legal        # legal = statutory workdays incl. make-up weekends; official = Mon-Fri minus holidays; weekday = weekends only
      includeMaintenance: true  # count usage during /compact
      subagents: aggregate      # aggregate = merge into the creating turn and split; self-only = main agent only
      pricingUpdate:
        mode: auto              # auto = refresh daily; off = cached/built-in prices only
        intervalHours: 24       # minimum refresh interval
      pricing:
        catalog: auto           # auto=use the local DSH catalog as a fallback; off=disable; or a path
        unknownModel: unpriced  # unpriced models show —; tokens are still counted
        file: ''                # optional local price JSON overriding the auto sources
        models: []              # optional inline price rules (match + unit prices/tiers/multipliers)
```

Invalid values fall back to their defaults with a warning; a bad config never blocks loading.

## Usage

**Day to day you do nothing** — the plugin decides on its own. These are the only manual actions worth knowing.

### Check the state

- The label reads one of: holding, not holding, releasing, error, unknown.
- Click it to open the settings panel with active sources (agents / maintenance / jobs), scope, backend, hold duration, error reason and version.

### Settings panel

Clicking the icon or the "Stay awake" label opens a panel **above the status bar**, using the same surface, radius, shadow and typography as the shipped `activity` / `usage` popovers:

| Control | Effect |
|---|---|
| Enabled | Turning it off releases the assertion immediately |
| Allow display sleep | On = block system sleep only; off = keep the screen on too |
| Sounds | One cue when a task ends, fails, or needs your answer; three buttons audition each |
| Retry after reconnect | Retry the turn that failed offline once the network is back (on by default) |
| Interface language | Follow DSH or pin the plugin's own language (19 languages, native name plus the current one) |
| Hold for | 30 min / 2 h / 4 h / 8 h / always / cancel, for a temporary or long keep-awake |
| Status block | Active sources, scope, backend, hold duration, error reason |
| Footer | Where advanced options live, Support (heart), source link, version |
| Support | Heart opens the donation view: Alipay / WeChat Pay tabs, lazy-loaded images, click a QR to enlarge it **in the app** (no browser jump), plus an explicit open-original link |

The **enabled** and **display** preferences are stored in `~/.dsh/plugin-data/dsh-stay-awake/state.json` and survive a restart; everything else stays in `cordis.patch.yml` (the patch layer is the default, the panel overrides it). Press `Esc` or click outside to close.

### Change the configuration

Edit the profile's `cordis.patch.yml` as shown above; saving hot-reloads the plugin. If it does not take effect, restart DSH.

### Turn it off temporarily

Set `enabled: false`, or disable the plugin on the Plugins page. Both release the assertion **immediately**, without waiting for the 30-second debounce.

### Uninstall

Remove the bundle from the Plugins page; the assertion is released with it and no process is left behind.

## Verify

The indicator sits in the composer status bar, after the shipped `activity` and `usage` entries. It reports one of: holding, not holding, releasing, error, unknown (host unreachable), or off. **Click it to open the settings panel.**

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

**Verification scope**: macOS is the author's real-hardware acceptance platform; see the [verification record](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/docs/VERIFICATION.md) (Chinese) for per-case evidence. Windows and Linux ship with implementations and unit tests, but their power effect must be confirmed on the corresponding machine. A release note will never present "implemented" as "verified".

**Compatibility**: `package.json` declares `engines.dsh: >=0.2.0`, which the plugin market uses for its compatibility badge; older DSH versions are refused.

**Local writes and network**: exactly one state file, `~/.dsh/plugin-data/dsh-stay-awake/state.json` (the panel preferences). It does not modify system power plans, request privileges, read session content, or use the network for update checks. The one outbound action is the **TCP reachability probe** (default `api.deepseek.com:443`, handshake only, no data) while Retry after reconnect is enabled; turning that toggle off stops it.

## Interface language

The panel has an **Interface language** selector as its last switch-section row:

- **Follow DSH** is the default: the plugin follows the DSH locale and the option shows the current one (`Follow DSH · 日本語`).
- Picking a language **overrides** it for this plugin only — the rest of DSH keeps its own locale. The choice applies immediately and is stored in `~/.dsh/plugin-data/dsh-stay-awake/state.json`, so it survives refreshes and restarts.
- Picking "Follow DSH" again restores the automatic behaviour.
- Each option reads `native（current interface language）`, e.g. `English（英语）` in a Chinese UI and `简体中文（Simplified Chinese）` in an English one; the names live in `i18n/language-names.json` (full 19×19 table, aligned with hyperf-admin's `common.locales` and extended with Dutch/Polish/Thai).
- The list comes from `i18n/<locale>.json` and ships **19 languages**: Simplified and Traditional Chinese, English, Japanese, Korean, German, Spanish, French, Italian, Portuguese, Russian, Dutch, Polish, Turkish, Thai, Hindi, Indonesian, Vietnamese and Arabic.
- `zh-CN / zh-Hans → Simplified`, `zh-TW / zh-HK → Traditional`, other locales match by language prefix, unknown ones fall back to English.
- Text direction follows the **effective** language: overriding to Arabic flips the panel to RTL even while the rest of DSH stays LTR.

## Internationalization

- The UI ships **19 languages**: Simplified and Traditional Chinese, English, Japanese, Korean, German, Spanish, French, Italian, Portuguese, Russian, Dutch, Polish, Turkish, Thai, Hindi, Indonesian, Vietnamese and Arabic.
- The plugin owns its language (see Interface language above): it follows the DSH locale by default and the panel can pin an override. It no longer adds languages to DSH's global menu or registers shared dictionaries, so nothing else in the GUI changes.
- Translations live in `i18n/<locale>.json`; `npm run i18n` generates the embedded dictionaries, and tests enforce an identical key set, no empty values, no CJK leftovers in Latin-script locales, and that the generated bundle matches the sources.
- **Arabic is right-to-left** (`dir="rtl"`, logical alignment, the panel grows from the trigger's right edge); Latin fragments such as `v0.6.1` keep their own direction through `dir="auto"`.
- **Translations are AI-produced first drafts**, not reviewed by native speakers; corrections via a PR to the matching `i18n/<locale>.json` (then `npm run i18n`) are welcome.

## Development

```bash
node --test test/*.test.js              # 134 unit, wiring and i18n tests; no DSH runtime needed
node --test test/integration/*.test.js  # macOS integration tests (real caffeinate + kernel ledger)
```

Layout:

```
index.js          host entry: event wiring, reconciliation, route, lifecycle
client.js         browser half: indicator, panel and support view (19 dictionaries embedded by the build)
lib/config.js     config validation and defaults
lib/activity.js   activity bookkeeping (pure data structure)
lib/controller.js assertion state machine (injectable clock and power)
lib/platform.js   per-platform command generation (pure functions)
lib/power.js      assertion process lifecycle
lib/resume.js     network-failure retry eligibility (mirrors conversationContinuation)
lib/probe.js      TCP reachability probe
lib/auto-resume.js retry scheduler after the network returns
lib/server.js     same-origin status route
i18n/             translation sources (one JSON per locale + a name table)
scripts/build-i18n.mjs  generates the embedded dictionaries and locale/<locale>.json
docs/DETAIL*.md   plugin detail-page documents (language switcher + three previews)
docs/images/{indicator,panel,detail}.*.svg  detail-page previews (19 locales)
docs/REQUIREMENTS.md  requirements and acceptance criteria
docs/VERIFICATION.md  real-machine verification record and known gaps
test/             unit and wiring tests
test/integration/ integration tests (macOS)
```

## Publishing (maintainers)

```bash
npm login --registry https://registry.npmjs.org   # requires @laraveladmin scope access
npm publish                                        # package.json sets publishConfig: public + npmjs registry
```

`npm pack --dry-run` shows the tarball contents (about 20 files, tests excluded).

## Join the discussion

Questions, feedback, or just want to chat about DSH plugins? Join the LaravelAdmin QQ group: **391528810**.

<img src="https://cdn.jsdelivr.net/gh/laraveladmin-cn/dsh-stay-awake@main/docs/images/qq-group.png" width="320" alt="LaravelAdmin QQ group QR code">

## Support the project

If Stay awake helps you, you can buy the author a coffee. Donations are entirely voluntary and **never change the licence, the features or the update cadence**, and they unlock nothing.

<p align="center">
  <a href="https://www.laraveladmin.cn/dist/img/alipay.jpg"><img src="https://www.laraveladmin.cn/dist/img/alipay.jpg" width="200" alt="Alipay donation QR code"></a>
  <a href="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg"><img src="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg" width="200" alt="WeChat Pay donation QR code"></a>
</p>

> The panel has the same entry (heart icon in the footer → Support); images load only when that view is opened. Adding a payment channel is one line under `supportChannels` in `cordis.patch.yml` (`id` / `image`, optional `label` and `url`), with the tab text read from `support.channel.<id>` and falling back to `label` or `id`.

## License

Released under the [MIT](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/LICENSE) license: use, modify, redistribute and sell freely, as long as the copyright and permission notice are retained.
