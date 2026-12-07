/**
 * Stay awake — a DeepSeek Harness plugin that holds a system power assertion
 * only while unattended work is still running:
 *
 *   - agent turns that are actually running (`agent/status`);
 *   - the maintenance bracket of a manual `/compact` (session events
 *     `compaction/start` .. `compaction/end`, while `Agent.status` reports idle);
 *   - live background jobs (`ctx.jobs`), which keep running after the agent idles.
 *
 * The assertion is released after a debounce window once no source remains, and
 * every process it spawns is bound to this host process so a crash cannot pin
 * the machine awake forever.
 */

import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { createActivity } from './lib/activity.js'
import { createAutoResume } from './lib/auto-resume.js'
import { buildCostDetail, createCostProjectionDefinition } from './lib/cost/projection.js'
import { createPricingService } from './lib/cost/service.js'
import { applyState, normalizeConfig } from './lib/config.js'
import { createController } from './lib/controller.js'
import { createLog } from './lib/log.js'
import { backendName, verifyCommand } from './lib/platform.js'
import { createPower } from './lib/power.js'
import { createResumeTracker } from './lib/resume.js'
import { createStatusHandler } from './lib/server.js'
import { clearCustomSound, createSoundAdmin, restoreCustomSound, saveCustomSound } from './lib/sound.js'
import { defaultStatePath, loadState, saveState } from './lib/state.js'

const ROUTE = '/api/stay-awake'

let VERSION = '0.0.0'
try {
  VERSION = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version
} catch {
  // A packaged copy without package.json still works; the version is cosmetic.
}

export const inject = ['agents']

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {Record<string, unknown> | undefined} rawConfig
 */
export function apply(ctx, rawConfig) {
  return start(ctx, rawConfig, {})
}

/**
 * Activation body. `deps` is a test seam: production leaves it empty, tests
 * inject a fake power backend and a deterministic clock.
 *
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {Record<string, unknown> | undefined} rawConfig
 * @param {{ power?: object, sound?: object, platform?: string, statePath?: string | false, now?: () => number, setTimer?: Function, clearTimer?: Function, fetch?: typeof fetch, autoRefresh?: boolean }} deps
 */
export function start(ctx, rawConfig, deps = {}) {
  const normalized = normalizeConfig(rawConfig)
  const log = createLog()
  for (const warning of normalized.warnings) log.warn(warning)

  // Launcher-owned preferences (popover switches) are persisted next to the
  // profile; the patch layer remains the default for everything else.
  const statePath = deps.statePath ?? defaultStatePath()
  const loaded = deps.statePath === false ? { state: {}, warning: null } : loadState(statePath)
  if (loaded.warning !== null) log.warn(`stay-awake: ${loaded.warning}`)
  const config = applyState(normalized.config, loaded.state)

  let costNoticeShown = loaded.state.costNoticeShown === true
  // Until the user picks a currency (or the client applies the language
  // default once), state.json does not pin one and config stays authoritative.
  let costCurrencyExplicit = typeof loaded.state.costCurrency === 'string'
  // A currency written in cordis.patch.yml is an explicit preference too; the
  // client then must not apply the interface-language default over it.
  const costCurrencyConfigured = rawConfig !== null && typeof rawConfig === 'object'
    && rawConfig.cost !== null && typeof rawConfig.cost === 'object'
    && rawConfig.cost.currency !== undefined

  const persist = () => {
    if (deps.statePath === false) return
    const result = saveState(statePath, {
      enabled: config.enabled,
      scope: config.scope,
      sound: config.sound,
      autoResume: config.autoResume,
      language: config.language ?? null,
      ...(config.successSound ? { successSound: config.successSound } : {}),
      ...(config.errorSound ? { errorSound: config.errorSound } : {}),
      ...(config.questionSound ? { questionSound: config.questionSound } : {}),
      costEnabled: config.cost.enabled,
      ...(costCurrencyExplicit ? { costCurrency: config.cost.currency } : {}),
      costSubagents: config.cost.subagents,
      costNoticeShown,
    })
    if (!result.ok) log.warn(`stay-awake: could not persist settings: ${result.error}`)
  }

  const platform = deps.platform ?? process.platform
  const backend = backendName(platform)
  const supported = backend !== null

  const activity = createActivity()
  const sound = deps.sound ?? createSoundAdmin({ platform, config, log, dir: deps.soundsDir ?? (deps.statePath === false ? null : join(dirname(statePath), 'sounds')) })
  // Where uploaded cues live. Derived from the state file so a linked profile and
  // a packaged install use the same plugin-data directory.
  const soundsDir = deps.soundsDir !== undefined
    ? deps.soundsDir
    : deps.statePath === false ? null : join(dirname(statePath), 'sounds')

  const soundsAdmin = {
    status: () => (typeof sound.status === 'function' ? { ...sound.status(), customAllowed: soundsDir !== null } : null),
    stop: () => (typeof sound.stop === 'function' ? sound.stop() : false),
    toggle: (kind) => (typeof sound.toggle === 'function' ? sound.toggle(kind) : null),
    cue: (kind) => (typeof sound.cue === 'function' ? sound.cue(kind) : null),
    restore: (kind) => {
      if (soundsDir === null) return { ok: false, code: 'nostore' }
      const restored = restoreCustomSound({ kind, dir: soundsDir })
      if (restored.ok) {
        config[kind === 'error' ? 'errorSound' : kind === 'question' ? 'questionSound' : 'successSound'] = restored.path
        persist()
      }
      return restored
    },
    save: ({ kind, name, data }) => {
      if (soundsDir === null) return { ok: false, code: 'nostore' }
      const saved = saveCustomSound({ platform, kind, name, data, dir: soundsDir })
      if (saved.ok) {
        config[kind === 'error' ? 'errorSound' : kind === 'question' ? 'questionSound' : 'successSound'] = saved.path
        persist()
      }
      return saved
    },
    reset: (kind) => {
      const key = kind === 'error' ? 'errorSound' : kind === 'question' ? 'questionSound' : 'successSound'
      clearCustomSound({ kind, dir: soundsDir ?? '', path: config[key] ?? '' })
      config[key] = ''
      persist()
      return true
    },
  }
  const clockNow = deps.now ?? Date.now
  const costDataDir = deps.statePath === false ? null : dirname(statePath)
  const cost = createPricingService({
    config,
    log,
    dataDir: costDataDir,
    now: clockNow,
    fetchImpl: deps.fetch ?? globalThis.fetch,
  })
  /** Set once the host projection registration succeeds; child readers use it. */
  let costHandle = null
  /** Session turn tracker for createdTurn attribution (independent of projection readiness). */
  const turnTracker = new Map()
  /** child Session id -> { parentSessionId, createdTurn, name, local }. */
  const childInfo = new Map()
  /** Settled child facts captured at subagent/end (live Session may be gone). */
  const subagentLedger = new Map()
  /**
   * Last facts seen while a child was alive. Team members may never emit
   * `subagent/end`; without this snapshot their cost vanished from the total
   * when the agent was disposed, making the dock amount jump backwards.
   */
  const lastChildFacts = new Map()
  let ledgerRevision = 0
  const ledgerPath = costDataDir === null ? null : join(costDataDir, 'subagent-ledger.json')

  function loadSubagentLedger() {
    if (ledgerPath === null) return
    try {
      const raw = JSON.parse(readFileSync(ledgerPath, 'utf8'))
      if (raw?.v !== 1 || !Array.isArray(raw.entries)) return
      for (const entry of raw.entries.slice(-200)) {
        if (typeof entry?.childId !== 'string' || entry.facts === null || typeof entry.facts !== 'object') continue
        subagentLedger.set(entry.childId, {
          parentSessionId: typeof entry.parentSessionId === 'string' ? entry.parentSessionId : null,
          facts: entry.facts,
          at: Number.isFinite(entry.at) ? entry.at : 0,
        })
      }
      ledgerRevision = Number.isFinite(raw.revision) ? raw.revision : subagentLedger.size
    } catch (error) {
      if (error?.code !== 'ENOENT') log.warn(`stay-awake: subagent ledger unreadable (${error?.code ?? 'error'}); ignoring`)
    }
  }

  function saveSubagentLedger() {
    if (ledgerPath === null) return
    try {
      while (subagentLedger.size > 200) {
        let oldest = null
        for (const [id, entry] of subagentLedger) {
          if (oldest === null || entry.at < oldest.at) oldest = { id, at: entry.at }
        }
        if (oldest === null) break
        subagentLedger.delete(oldest.id)
      }
      const entries = [...subagentLedger.entries()].map(([childId, entry]) => ({
        childId,
        parentSessionId: entry.parentSessionId,
        at: entry.at,
        facts: entry.facts,
      }))
      const body = JSON.stringify({ v: 1, revision: ledgerRevision, entries })
      if (Buffer.byteLength(body, 'utf8') > 4 * 1024 * 1024) return
      mkdirSync(dirname(ledgerPath), { recursive: true })
      const temporary = `${ledgerPath}.${process.pid}.tmp`
      writeFileSync(temporary, body, 'utf8')
      renameSync(temporary, ledgerPath)
    } catch (error) {
      log.warn(`stay-awake: could not persist subagent ledger: ${error?.message ?? error}`)
    }
  }

  loadSubagentLedger()

  function rememberSettledChild(id, parentSessionId, facts) {
    if (typeof id !== 'string' || facts === null || facts === undefined || typeof facts !== 'object') return
    lastChildFacts.set(id, facts)
    if (typeof parentSessionId !== 'string') return
    const current = subagentLedger.get(id)
    if (current !== undefined && current.facts === facts && current.parentSessionId === parentSessionId) return
    const entry = { parentSessionId, facts, at: clockNow() }
    subagentLedger.set(id, entry)
    ledgerRevision += 1
    saveSubagentLedger()
  }

  function rememberChild(info) {
    if (typeof info?.id !== 'string' || typeof info?.parentSessionId !== 'string') return
    const tracker = turnTracker.get(info.parentSessionId) ?? null
    const createdTurn = tracker?.current ?? tracker?.last ?? null
    childInfo.set(info.id, {
      parentSessionId: info.parentSessionId,
      createdTurn: Number.isSafeInteger(createdTurn) ? createdTurn : null,
      local: info.local !== false,
    })
  }

  function liveSession(id) {
    try {
      return ctx.agents.get(id)?.session ?? null
    } catch {
      return null
    }
  }

  function factsFor(id) {
    const session = liveSession(id)
    if (session !== null && costHandle !== null) {
      try {
        const state = costHandle.stateOf(session)
        if (state !== null && typeof state === 'object') return state
      } catch {
        // Fall through to the settled ledger.
      }
    }
    return subagentLedger.get(id)?.facts ?? lastChildFacts.get(id) ?? null
  }

  function collectChildren(parentSessionId) {
    if (typeof parentSessionId !== 'string') return { children: [], coverage: 'partial', ledgerRevision: `0:${ledgerRevision}` }
    // Live ordinary children carry their parent in the durable header; the
    // event map covers children whose Session is already gone.
    try {
      for (const agent of ctx.agents.list()) {
        const session = agent?.session
        const parent = session?.header?.parentSession
        if (typeof parent === 'string' && typeof session?.id === 'string' && !childInfo.has(session.id)) {
          childInfo.set(session.id, { parentSessionId: parent, createdTurn: null, local: true })
        }
      }
    } catch {
      // The event map/ledger still describe known children.
    }
    const byParent = new Map()
    for (const [id, info] of childInfo) {
      if (!byParent.has(info.parentSessionId)) byParent.set(info.parentSessionId, [])
      byParent.get(info.parentSessionId).push(id)
    }
    const children = []
    let missing = false
    let external = 0
    const walk = (parentId, inheritedTurn, depth) => {
      for (const id of byParent.get(parentId) ?? []) {
        const info = childInfo.get(id)
        // Root rollup attributes every descendant to the top-level child's
        // creation turn; a nested creator's own turn stays meaningful only in
        // that nested session's own view.
        const createdTurn = depth === 1 ? (info.createdTurn ?? null) : inheritedTurn
        const session = liveSession(id)
        const facts = factsFor(id)
        const running = session !== null && (() => {
          try { return agentStatus(session) === 'running' } catch { return false }
        })()
        if (session !== null && facts !== null) {
          lastChildFacts.set(id, facts)
        } else if (session === null && facts !== null && !subagentLedger.has(id)) {
          // A child disappeared without a subagent/end event (team members);
          // settle its last known facts now so the session total stays monotonic.
          rememberSettledChild(id, info.parentSessionId, facts)
        }
        if (facts === null) {
          if (!info.local) external += 1
          else missing = true
        }
        children.push({
          sessionId: id,
          name: id,
          depth,
          createdTurn: Number.isSafeInteger(createdTurn) ? createdTurn : null,
          running,
          external: !info.local,
          facts,
        })
        walk(id, createdTurn, depth + 1)
      }
    }
    walk(parentSessionId, null, 1)
    return {
      children,
      coverage: missing || external > 0 ? 'partial' : 'full',
      ledgerRevision: `${children.length}:${ledgerRevision}`,
    }
  }

  function agentStatus(session) {
    for (const agent of ctx.agents.list()) {
      if (agent?.session === session) return agent.status
    }
    return undefined
  }

  const subagentsProvider = { collect: collectChildren }
  const costProjection = createCostProjectionDefinition({ pricing: cost, config, subagents: subagentsProvider })
  function findSession(sessionId) {
    try {
      for (const agent of ctx.agents.list()) {
        const session = agent?.session
        if (session?.id === sessionId) return session
      }
    } catch {
      // Fall through to the unavailable answer.
    }
    return null
  }
  async function costDetail({ sessionId, turn, scope }) {
    if (costHandle === null) return null
    const session = findSession(sessionId)
    if (session === null) return null
    let state
    try {
      state = costHandle.stateOf(session)
    } catch {
      return null
    }
    return buildCostDetail(state, { pricing: cost, costConfig: config.cost, subagents: subagentsProvider }, turn, scope)
  }
  const power = deps.power ?? createPower({ platform, config, log })
  const controller = createController({
    config,
    power,
    log,
    supported,
    now: deps.now,
    setTimer: deps.setTimer,
    clearTimer: deps.clearTimer,
  })

  // ---- work-segment edges drive the completion sound ----
  let wasWorking = false
  let workStartedAt = 0
  let pendingUserSound = false
  /**
   * How this segment ended: `done` rings the completion cue, `error` the failure
   * cue, and `silent` rings nothing. A stop you pressed, a blocked guard, a
   * `max-tokens` or `forked` ending are neither success nor failure, so they
   * must not claim "done" — DSH's own chat view shows no failure row for them
   * either.
   */
  let lastEnding = 'done'
  /** Session that produced `lastEnding`; a goal there silences its stage edges. */
  let lastEndingSession = null
  /** Sessions whose goal is armed (the autonomous loop keeps running turns). */
  const goalSessions = new Set()
  /** Sessions with a durable active goal (armed or temporarily disarmed). */
  const goalActiveSessions = new Set()
  /** A goal disarmed during this segment: its completion rings once at the end. */
  let goalJustFinished = false
  /** Turn start per session, so a missed activity edge can still use the real duration. */
  const turnStartedAt = new Map()
  /** Per-session turn-end fallback timers; cleared when superseded. */
  const completionTimers = new Map()
  /** Last time a cue actually played, so the fallback never double-rings. */
  let lastRungAt = 0

  function maybeRing(durationMs) {
    try {
      if (!config.enabled || !config.sound) return
      if (lastEnding === 'silent') return
      // A goal continues turn after turn; its stage edges stay silent and only
      // the segment after the disarm rings, so "goal finished" is heard once.
      const goalRunning = lastEndingSession !== null && goalSessions.has(lastEndingSession)
      if (goalRunning && !goalJustFinished) return
      const goalEnded = goalJustFinished
      if (!goalEnded && config.soundOnlyUserTasks && !pendingUserSound) return
      if (config.soundMinSeconds > 0 && durationMs < config.soundMinSeconds * 1000) return
      const kind = config.soundOnError && lastEnding === 'error' ? 'error' : 'success'
      if (sound.play(kind)) lastRungAt = clockNow()
    } catch (error) {
      log.warn(`stay-awake: notification sound failed: ${describe(error)}`)
    }
  }

  /**
   * Safety net for a turn that ends while the activity edge is missed or too
   * short to pass `soundMinSeconds`: ring from the turn's own duration instead.
   */
  const scheduleTimer = typeof deps.setTimer === 'function' ? deps.setTimer : globalThis.setTimeout.bind(globalThis)
  const cancelTimer = typeof deps.clearTimer === 'function' ? deps.clearTimer : globalThis.clearTimeout.bind(globalThis)

  function scheduleCompletionFallback(sessionId, kind, startedAt, endedAt, userTask) {
    const previous = completionTimers.get(sessionId)
    if (previous !== undefined) {
      try { cancelTimer(previous) } catch { /* ignore */ }
    }
    const timer = scheduleTimer(() => {
      completionTimers.delete(sessionId)
      try {
        if (!config.enabled || !config.sound) return
        if (lastEnding === 'silent' || lastEndingSession !== sessionId) return
        if (lastRungAt >= endedAt) return
        if (activity.hasWork(config)) return
        if (goalSessions.has(sessionId) && !goalJustFinished) return
        if (config.soundOnlyUserTasks && !userTask) return
        const duration = Number.isFinite(startedAt) ? endedAt - startedAt : Number.POSITIVE_INFINITY
        if (config.soundMinSeconds > 0 && duration < config.soundMinSeconds * 1000) return
        const currentKind = config.soundOnError && lastEnding === 'error' ? 'error' : 'success'
        if (currentKind !== kind) return
        if (sound.play(currentKind)) lastRungAt = clockNow()
      } catch (error) {
        log.warn(`stay-awake: fallback notification sound failed: ${describe(error)}`)
      }
    }, 1_500)
    if (typeof timer?.unref === 'function') timer.unref()
    completionTimers.set(sessionId, timer)
  }

  // ---- automatic retry of a turn that died with the network ----
  const resumeTracker = createResumeTracker({
    codes: config.autoResumeCodes,
    maxAttempts: config.autoResumeMaxAttempts,
    windowMs: config.autoResumeWindowMinutes * 60_000,
    now: clockNow,
  })

  /**
   * Press DSH's own retry door: an empty prompt becomes a `retry`-source user
   * message and re-runs the failed step, exactly like the Retry button. The
   * host refuses it with `session/agent-busy` when the turn is no longer
   * retryable, so a stale decision fails closed.
   */
  async function promptRetry(sessionId) {
    const sessionController = ctx.get('sessionController')
    if (sessionController === undefined || sessionController === null
      || typeof sessionController.prompt !== 'function') {
      return { ok: false, reason: 'session-controller-unavailable' }
    }
    try {
      await sessionController.prompt({
        requestId: randomUUID(),
        sessionId,
        mode: 'queue',
        content: [],
      }, AbortSignal.timeout(20_000))
      return { ok: true }
    } catch (error) {
      return { ok: false, reason: describe(error) }
    }
  }

  /**
   * Re-arm a goal whose driver was disarmed by the network failure. The goal
   * round driver then queues the next round by itself; if the goal is still
   * armed but idle, nudge the failed turn with the normal empty retry.
   */
  async function resumeGoal(sessionId) {
    const agent = typeof ctx.agents.get === 'function' ? ctx.agents.get(sessionId) : undefined
    if (agent === undefined || agent === null) return { ok: false, reason: 'agent-unavailable' }
    const goals = ctx.get('goals')
    if (goals === undefined || goals === null || typeof goals.resume !== 'function') {
      return promptRetry(sessionId)
    }
    try {
      const current = typeof goals.get === 'function' ? goals.get(agent) : undefined
      if (current !== undefined && current !== null && current.phase === 'active' && current.activation === 'armed') {
        return promptRetry(sessionId)
      }
      goals.resume(agent)
      goalActiveSessions.add(sessionId)
      return { ok: true }
    } catch (error) {
      const message = describe(error)
      if (/already active and armed/i.test(message)) return promptRetry(sessionId)
      return { ok: false, reason: message }
    }
  }

  async function retryTurn(sessionId, kind = 'turn') {
    return kind === 'goal' ? resumeGoal(sessionId) : promptRetry(sessionId)
  }

  const autoResume = createAutoResume({
    tracker: resumeTracker,
    config,
    log,
    retry: retryTurn,
    now: clockNow,
  })

  // ---- "your turn": the agent is waiting for an answer or an approval ----
  /**
   * Why this polls instead of listening to the waterfall events: the web
   * bridge that answers `user-questions/request` / `approval/request` is
   * registered before this plugin, and a waterfall listener that answers does
   * not call `next()`, so a later listener never runs. The Host's passive
   * `sessionState.pendingInput` carries exactly the same fact and does not
   * depend on listener order.
   */
  const ringQuestion = () => {
    try {
      if (!config.enabled || !config.sound || config.soundOnQuestion !== true) return
      sound.play('question')
    } catch (error) {
      log.warn(`stay-awake: question sound failed: ${describe(error)}`)
    }
  }

  let attentionTimer = null
  let attentionSince = 0
  let attentionActive = false

  function stopAttentionRepeats() {
    if (attentionTimer !== null && typeof clearInterval === 'function') clearInterval(attentionTimer)
    attentionTimer = null
  }

  /**
   * A single short cue is easy to miss while the user is away, so the alert
   * repeats while anything still waits for a human and stops the moment the
   * state clears.
   * @param {boolean} active
   */
  function setAttention(active) {
    if (active === attentionActive) return
    attentionActive = active
    if (!active) {
      attentionSince = 0
      stopAttentionRepeats()
      return
    }
    attentionSince = clockNow()
    ringQuestion()
    const repeatMs = Number(config.questionRepeatSeconds) * 1_000
    const maxMs = Number(config.questionRepeatMaxMinutes) * 60_000
    if (!(repeatMs > 0) || !(maxMs > 0) || typeof setInterval !== 'function') return
    stopAttentionRepeats()
    attentionTimer = setInterval(() => {
      if (clockNow() - attentionSince >= maxMs) {
        stopAttentionRepeats()
        return
      }
      ringQuestion()
    }, repeatMs)
    if (typeof attentionTimer.unref === 'function') attentionTimer.unref()
  }

  async function pollHumanInput() {
    if (!config.enabled || !config.sound || config.soundOnQuestion !== true) {
      setAttention(false)
      return
    }
    const sessionController = ctx.get('sessionController')
    if (sessionController === undefined || sessionController === null
      || typeof sessionController.state !== 'function') return
    let agents = []
    try {
      agents = ctx.agents.list()
    } catch {
      agents = []
    }
    let pending = false
    let warned = false
    for (const agent of agents) {
      const session = agent?.session
      if (session === undefined || session === null) continue
      try {
        // The read cancels through this signal (`signal.throwIfAborted()` is the
        // first statement of the Host implementation) — omitting it made every
        // read throw, and the old catch swallowed that into "nothing pending".
        const state = await sessionController.state({ sessionId: session.id }, AbortSignal.timeout(3_000))
        const input = Array.isArray(state?.pendingInput) ? state.pendingInput : []
        if (input.includes('question') || input.includes('approval') || input.includes('other')) {
          pending = true
          break
        }
      } catch (error) {
        // A cold or disposed session answers nothing; keep looking at the rest,
        // but leave a trace so a systematic failure is not silent — once per
        // poll, not once per session.
        if (!warned) {
          warned = true
          log.warn(`stay-awake: pending-input read failed: ${describe(error)}`)
        }
      }
    }
    setAttention(pending)
  }

  ctx.effect(() => {
    const timer = setInterval(() => {
      Promise.resolve(pollHumanInput()).catch(() => {})
    }, Number(config.questionPollMs) || 1_500)
    if (typeof timer.unref === 'function') timer.unref()
    return () => {
      clearInterval(timer)
      setAttention(false)
    }
  }, 'stay-awake: human attention')

  // A goal keeps the turn loop going; its disarm is the moment the whole
  // autonomous run is over, so that segment may ring even without a user prompt.
  ctx.effect(() => {
    try {
      return ctx.on('goal/activation-changed', (payload) => {
        const sessionId = payload?.sessionId
        if (typeof sessionId !== 'string') return
        if (payload?.goal?.activation === 'armed') {
          goalSessions.add(sessionId)
          goalActiveSessions.add(sessionId)
          return
        }
        // A network failure disarms the goal driver but leaves the durable goal
        // active; keep the session eligible for an automatic goal resume.
        if (goalSessions.delete(sessionId)) goalJustFinished = true
      })
    } catch (error) {
      log.warn(`stay-awake: could not subscribe to goal/activation-changed: ${describe(error)}`)
      return () => {}
    }
  }, 'stay-awake: goal activation')

  /**
   * A goal round may be retried after a network failure even though no human
   * message admitted it. Ask the goal service for the live phase when possible,
   * and remember goal/change events for sessions loaded before this plugin.
   */
  function isGoalActive(sessionId) {
    if (goalActiveSessions.has(sessionId)) return true
    try {
      const agent = typeof ctx.agents.get === 'function' ? ctx.agents.get(sessionId) : undefined
      const goals = ctx.get('goals')
      const view = agent !== undefined && goals !== undefined && typeof goals?.get === 'function' ? goals.get(agent) : undefined
      if (view !== undefined && view !== null && view.phase === 'active') {
        goalActiveSessions.add(sessionId)
        return true
      }
    } catch {
      // A non-live agent or unavailable goal service falls back to the event set.
    }
    return false
  }

  const sync = () => {
    const working = activity.hasWork(config)
    if (working && !wasWorking) {
      workStartedAt = clockNow()
      lastEnding = 'done'
      lastEndingSession = null
      goalJustFinished = false
    }
    if (!working && wasWorking) {
      maybeRing(clockNow() - workStartedAt)
      pendingUserSound = false
      lastEnding = 'done'
      lastEndingSession = null
      goalJustFinished = false
    }
    wasWorking = working
    controller.update(activity.counts(config))
  }

  if (!supported) {
    log.warn(`stay-awake: no power backend on "${platform}"; the plugin is a no-op here`)
  }

  ctx.effect(() => () => controller.dispose(), 'stay-awake: assertion')
  // A paused afplay child is SIGSTOPped; stop it before the plugin unloads so
  // it cannot linger as an orphaned stopped process.
  ctx.effect(() => () => {
    try { sound.stop?.() } catch { /* unload is best effort */ }
  }, 'stay-awake: sound player')
  ctx.effect(() => () => {
    for (const timer of completionTimers.values()) {
      try { cancelTimer(timer) } catch { /* ignore */ }
    }
    completionTimers.clear()
  }, 'stay-awake: completion sound timers')

  ctx.effect(() => {
    const disposers = [
      ctx.on('agent/status', (payload) => {
        const agent = payload?.agent
        if (agent === undefined) return
        activity.setAgent(agent.id, payload.status === 'running')
        sync()
      }),
      ctx.on('agent/created', (payload) => {
        const agent = payload?.agent
        if (agent === undefined) return
        const parentSessionId = agent?.session?.header?.parentSession
        if (typeof parentSessionId === 'string' && typeof agent.id === 'string') {
          rememberChild({ id: agent.id, parentSessionId, local: true })
        }
        const status = statusOf(ctx, agent)
        if (status !== undefined) activity.setAgent(agent.id, status === 'running')
        sync()
      }),
      ctx.on('agent/disposed', (payload) => {
        const agent = payload?.agent
        if (agent === undefined) return
        const parentSessionId = agent?.session?.header?.parentSession
        if (typeof parentSessionId === 'string' && typeof agent.id === 'string') {
          rememberSettledChild(agent.id, parentSessionId, factsFor(agent.id))
        }
        activity.removeAgent(agent.id)
        sync()
      }),
      ctx.on('session/event', (session, event) => {
        if (typeof session?.id === 'string' && (event?.type === 'turn/start' || event?.type === 'turn/end')) {
          const tracker = turnTracker.get(session.id) ?? { current: null, last: null }
          const turn = Number(event?.data?.turn)
          if (event.type === 'turn/start' && Number.isSafeInteger(turn)) {
            turnTracker.set(session.id, { ...tracker, current: turn })
          } else if (event.type === 'turn/end' && Number.isSafeInteger(turn)) {
            turnTracker.set(session.id, { current: null, last: turn })
          }
        }
        // Subagent sessions are not resumed automatically (their parent owns
        // the work) and are not part of the sound decision: their turns are
        // routinely closed by the parent, which used to look like a failure.
        const ordinary = session?.header?.parentSession === undefined && session?.header?.origin !== 'subagent'
        if (typeof session?.id === 'string' && event?.type === 'goal/change') {
          const phase = event.data?.goal?.phase
          if (phase === 'active') goalActiveSessions.add(session.id)
          else if (phase !== undefined) goalActiveSessions.delete(session.id)
        }
        // Sound state is decided before the resume tracker runs: a retry-tracker
        // error must never swallow the completion cue state.
        if (ordinary && event?.type === 'user/message') {
          // A subagent's internal prompt is not a task the user started, so it
          // must not make a background completion audible.
          pendingUserSound = true
        }
        if (ordinary && event?.type === 'turn/start') {
          // A user message normally marks this; a turn that starts without one
          // (host reload mid-turn, auto-resume) still counts as a user task.
          pendingUserSound = true
          turnStartedAt.set(session.id, clockNow())
        }
        if (ordinary && event?.type === 'turn/end') {
          // The *last* ordinary turn decides the cue: a failure the user then
          // retried into a success must not keep the failure sound.
          const endedAt = clockNow()
          const startedAt = turnStartedAt.get(session.id)
          turnStartedAt.delete(session.id)
          const userTask = pendingUserSound
          const kind = event.data?.reason?.kind
          lastEnding = kind === 'error' ? 'error' : kind === 'completed' ? 'done' : 'silent'
          lastEndingSession = session?.id ?? null
          const cueKind = config.soundOnError && lastEnding === 'error' ? 'error' : 'success'
          scheduleCompletionFallback(session.id, cueKind, startedAt, endedAt, userTask)
        }
        try {
          if (ordinary) {
            const goal = event?.type === 'turn/start' || event?.type === 'turn/end' ? isGoalActive(session.id) : false
            resumeTracker.observe(session.id, event, { goal })
          }
        } catch (error) {
          log.warn(`stay-awake: resume tracker failed: ${describe(error)}`)
        }
        if (event?.type === 'user/message' || event?.type === 'turn/end') return
        if (config.includeMaintenance !== true) return
        if (event?.type === 'compaction/start') {
          activity.openMaintenance(session.id, event.data?.compactionId)
          sync()
        } else if (event?.type === 'compaction/end') {
          activity.closeMaintenance(session.id, event.data?.compactionId)
          sync()
        }
      }),
    ]
    return () => {
      for (const dispose of disposers) {
        try {
          dispose()
        } catch {
          // Unloading is best effort.
        }
      }
    }
  }, 'stay-awake: activity sources')

  // Subagent directory/ledger: start immediately, independent of the 2.5 s
  // price preflight. The projection view reads live child states synchronously
  // through costHandle.readerFor; settled/offline children come from the ledger.
  ctx.effect(() => {
    const disposers = []
    try {
      disposers.push(ctx.on('subagent/start', (info) => {
        rememberChild(info)
      }))
    } catch (error) {
      log.warn(`stay-awake: could not subscribe to subagent/start: ${describe(error)}`)
    }
    try {
      disposers.push(ctx.on('subagent/end', (info) => {
        if (typeof info?.id !== 'string') return
        const session = liveSession(info.id)
        let facts = null
        if (session !== null && costHandle !== null) {
          try { facts = costHandle.stateOf(session) } catch { facts = null }
        }
        if (facts !== null) {
          subagentLedger.set(info.id, { parentSessionId: info.parentSessionId, facts, at: clockNow() })
          ledgerRevision += 1
          saveSubagentLedger()
        }
      }))
    } catch (error) {
      log.warn(`stay-awake: could not subscribe to subagent/end: ${describe(error)}`)
    }
    return () => {
      for (const dispose of disposers) {
        try { dispose() } catch { /* unload best effort */ }
      }
    }
  }, 'stay-awake: subagent cost directory')
  const jobs = ctx.get('jobs')
  if (jobs !== undefined && jobs !== null && config.includeBackgroundJobs) {
    ctx.effect(() => {
      try {
        return jobs.events.subscribe({ owners: 'all' }, (event) => {
          const job = event?.job
          if (job === undefined || job === null) return
          if (event.type === 'settled' || event.type === 'removed') activity.removeJob(job.id)
          else activity.setJob(job.id, job.status)
          sync()
        })
      } catch (error) {
        log.warn(`stay-awake: could not subscribe to background jobs: ${describe(error)}`)
        return () => {}
      }
    }, 'stay-awake: background jobs')
  }

  function reconcile() {
    try {
      const live = new Set()
      for (const agent of ctx.agents.list()) {
        if (agent === undefined || agent === null) continue
        live.add(agent.id)
        const status = statusOf(ctx, agent)
        if (status !== undefined) activity.setAgent(agent.id, status === 'running')
      }
      for (const id of activity.agentIds()) {
        if (!live.has(id)) activity.removeAgent(id)
      }
    } catch (error) {
      log.warn(`stay-awake: agent reconcile failed: ${describe(error)}`)
    }

    if (jobs !== undefined && jobs !== null && config.includeBackgroundJobs) {
      const seen = new Set()
      try {
        for (const view of jobs.list()) {
          seen.add(view.id)
          activity.setJob(view.id, view.status)
        }
        for (const id of activity.agentIds()) {
          for (const view of jobs.list(id)) {
            seen.add(view.id)
            activity.setJob(view.id, view.status)
          }
        }
      } catch (error) {
        log.warn(`stay-awake: job reconcile failed: ${describe(error)}`)
      }
      for (const id of activity.jobIds()) {
        if (!seen.has(id)) activity.removeJob(id)
      }
    }

    activity.pruneMaintenance(config.maxMaintenanceMinutes)
    sync()
  }

  // The runner schedules its own probes (default every 15 s) and only acts when
  // the tracker says a turn is retryable; the tick itself is cheap.
  ctx.effect(() => {
    const timer = setInterval(() => {
      Promise.resolve(autoResume.tick()).catch((error) => {
        log.warn(`stay-awake: auto-resume tick failed: ${describe(error)}`)
      })
    }, 5_000)
    if (typeof timer.unref === 'function') timer.unref()
    return () => clearInterval(timer)
  }, 'stay-awake: auto-resume')

  if (config.reconcileSeconds > 0) {
    ctx.effect(() => {
      const timer = setInterval(reconcile, config.reconcileSeconds * 1000)
      if (typeof timer.unref === 'function') timer.unref()
      return () => clearInterval(timer)
    }, 'stay-awake: reconcile')
  }

  if (typeof ctx.get('sessionProjections')?.register === 'function') {
    ctx.effect(() => {
      let disposed = false
      let handle = null
      Promise.resolve(ctx.get('sessionProjections').register(costProjection)).then((registered) => {
        if (disposed) {
          Promise.resolve(registered?.dispose?.()).catch(() => {})
          return
        }
        handle = registered
        costHandle = registered
      }).catch((error) => {
        log.warn(`stay-awake: cost projection registration failed: ${describe(error)}`)
      })
      return () => {
        disposed = true
        costHandle = null
        if (handle !== null) {
          try { Promise.resolve(handle.dispose()).catch(() => {}) } catch { /* unload best effort */ }
        }
      }
    }, 'stay-awake: cost projection')
  } else {
    log.warn('stay-awake: session projections unavailable; cost statistics disabled')
  }

  ctx.inject(['connection'], (scope) => {
    const handler = createStatusHandler({
      controller,
      activity,
      sound,
      config,
      platform,
      version: VERSION,
      backend,
      verify: verifyCommand(platform),
      autoResume,
      onChange: persist,
      soundsAdmin,
      cost,
      costDetail,
      costNoticeShown: () => costNoticeShown,
      onCostNoticeShown: () => { costNoticeShown = true; persist() },
      costCurrencyExplicit: () => costCurrencyExplicit,
      onCostCurrencyExplicit: () => { costCurrencyExplicit = true },
      costCurrencyConfigured: () => costCurrencyConfigured,
    })
    scope.effect(() => {
      let dispose
      try {
        dispose = scope.connection.fetch.register({
          path: ROUTE,
          methods: ['GET', 'POST'],
          requestBody: 'buffered',
          fetch: handler,
        })
      } catch (error) {
        log.warn(`stay-awake: could not register ${ROUTE}: ${describe(error)}`)
        return () => {}
      }
      return () => {
        try {
          Promise.resolve(dispose()).catch(() => {})
        } catch {
          // Unloading is best effort.
        }
      }
    }, 'stay-awake: status route')
  })

  ctx.effect(() => () => cost.dispose(), 'stay-awake: cost service')

  // Public-source refresh runs in the background on activation and at the
  // configured daily cadence. Tests with an injected clock stay offline unless
  // they explicitly ask for refresh, so the suite never depends on the network.
  const autoRefresh = deps.autoRefresh ?? deps.now === undefined
  if (autoRefresh && config.enabled && config.cost.enabled && config.cost.pricingUpdate.mode === 'auto') {
    ctx.effect(() => {
      let disposed = false
      const run = () => {
        if (disposed) return
        Promise.resolve(cost.refresh()).catch((error) => {
          log.warn(`stay-awake: cost refresh failed: ${describe(error)}`)
        })
      }
      // N6: check on activation and then periodically, but only hit the network
      // when the last successful refresh is older than the configured interval
      // (default 24h). A fresh cache therefore makes plugin reloads cheap.
      const intervalHours = Math.max(1, Number(config.cost.pricingUpdate.intervalHours) || 24)
      const minAgeMs = intervalHours * 60 * 60 * 1000
      const refreshIfDue = () => {
        // Pausing the plugin (master switch) also pauses public-source updates.
        if (!config.enabled) return
        const fetchedAt = Number(cost.status()?.fetchedAt ?? 0)
        if (fetchedAt > 0 && clockNow() - fetchedAt < minAgeMs) return
        run()
      }
      refreshIfDue()
      const timer = setInterval(refreshIfDue, Math.min(6, intervalHours) * 60 * 60 * 1000)
      if (typeof timer.unref === 'function') timer.unref()
      return () => {
        disposed = true
        clearInterval(timer)
      }
    }, 'stay-awake: cost refresh')
  }

  // A plugin loaded while a turn is already running has no event to replay.
  reconcile()
  log.info(`stay-awake ${VERSION} active on ${platform} (${backend ?? 'no backend'})`)
}

/**
 * Read an agent's running state without trusting one internal shape.
 * `Agent.status` reports `idle` during maintenance; an open turn is the
 * fallback for a future version that drops the getter.
 */
function statusOf(ctx, agent) {
  try {
    const status = agent.status
    if (status === 'running' || status === 'idle') return status
  } catch {
    // Fall through to the turn-boundary probe.
  }
  try {
    const session = agent.session
    if (session === undefined || session === null) return undefined
    const boundary = ctx.agents.turnBoundaryOf(session)
    if (boundary?.openTurnStartSeq !== null && boundary?.openTurnStartSeq !== undefined) return 'running'
    return 'idle'
  } catch {
    return undefined
  }
}

function describe(error) {
  if (error instanceof Error) return error.message
  return String(error)
}
