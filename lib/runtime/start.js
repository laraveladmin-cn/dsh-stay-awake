/**
 * Host activation body for the stay-awake plugin.
 *
 * Kept out of index.js so the plugin entry point stays a small registration
 * surface; shared runtime pieces live in sibling modules under lib/runtime/.
 */

import { randomUUID } from 'node:crypto'
import { dirname } from 'node:path'

import { createActivity } from '../activity.js'
import { createAutoResume } from '../auto-resume.js'
import { createCostProjectionDefinition } from '../cost/projection.js'
import { createCostDetail } from './cost-detail.js'
import { startCatalogLoader } from './cost-catalog.js'
import { startCostRefresh } from './cost-refresh.js'
import { startXdpoolMeter } from './cost-xdpool.js'
import { createPricingService } from '../cost/service.js'
import { applyState, normalizeConfig } from '../config.js'
import { createController } from '../controller.js'
import { createLog } from '../log.js'
import { backendName, verifyCommand } from '../platform.js'
import { createPower } from '../power.js'
import { createResumeTracker } from '../resume.js'
import { createStatusHandler } from '../server.js'
import { createSubagentRuntime } from './subagents.js'
import { createSoundRuntime } from './sound-runtime.js'
import { defaultStatePath, loadState, saveState } from '../state.js'
import { describe, statusOf } from './status.js'
import { VERSION } from './version.js'

const ROUTE = '/api/stay-awake'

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
  // The credit display mode is a UI preference: once the user picks one, it is
  // persisted and the config default stops applying.
  let costDisplayExplicit = typeof loaded.state.costDisplay === 'string'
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
      costAnimation: config.cost.animation,
      ...(costDisplayExplicit ? { costDisplay: config.cost.xdpool.display } : {}),
      costNoticeShown,
      soundSchedule: config.soundSchedule,
    })
    if (!result.ok) log.warn(`stay-awake: could not persist settings: ${result.error}`)
  }

  const platform = deps.platform ?? process.platform
  const backend = backendName(platform)
  const supported = backend !== null

  const clockNow = deps.now ?? Date.now
  const activity = createActivity()
  const costDataDir = deps.statePath === false ? null : dirname(statePath)
  // The pricing service owns the auto-updated Chinese statutory-workday
  // calendar; the work-hours schedule reuses it for the `china` rule. It is
  // created before the player so the schedule always sees the live calendar.
  const cost = createPricingService({
    config,
    log,
    dataDir: costDataDir,
    now: clockNow,
    fetchImpl: deps.fetch ?? globalThis.fetch,
  })
  // Host catalog: fills providers the public tables miss, off the startup path.
  ctx.effect(() => startCatalogLoader({ cost, config, dataDir: costDataDir, log, now: clockNow, loader: deps.catalogLoader }))
  // The host exposes no listening port, so the meter learns its origin from the
  // first `/api/stay-awake` request's Host header (see cost-xdpool.js).
  const xdpoolMeter = startXdpoolMeter({ ctx, cost, config, log, now: clockNow, deps: deps.xdpool })
  ctx.effect(() => () => xdpoolMeter.dispose(), 'stay-awake: xdpool meter')
  const { sound, soundsAdmin } = createSoundRuntime({
    platform, config, log, persist, statePath, soundsDir: deps.soundsDir,
    now: clockNow, calendar: () => cost.calendar, player: deps.sound,
    fetchImpl: deps.fetch, autoRefresh: deps.autoRefresh ?? deps.now === undefined,
  })
  /** Set once the host projection registration succeeds; child readers use it. */
  let costHandle = null
  /** Session turn tracker for createdTurn attribution (independent of projection readiness). */
  const turnTracker = new Map()
  const subagents = createSubagentRuntime({
    ctx,
    log,
    clockNow,
    costDataDir,
    turnTracker,
    getCostHandle: () => costHandle,
  })
  const subagentsProvider = subagents.provider
  const costProjection = createCostProjectionDefinition({ pricing: cost, config, subagents: subagentsProvider })
  const costDetail = createCostDetail({ ctx, getCostHandle: () => costHandle, pricing: cost, costConfig: config.cost, subagents: subagentsProvider })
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
      // A goal continues turn after turn: its stage edges stay silent and only
      // the segment after the disarm rings, so "goal finished" is heard once.
      // Ask `isGoalActive`, not just the activation-event set — a host driven by
      // the goal service never emits that event. `goalJustFinished` must ring,
      // so it is checked first.
      const goalRunning = lastEndingSession !== null && isGoalActive(lastEndingSession)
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
        // Same rule as `maybeRing`: the live goal service is the authority on
        // whether a goal is still running, not only the activation event set.
        if (isGoalActive(sessionId) && !goalJustFinished) return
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
        // A network failure disarms the driver but leaves the durable goal
        // active, so the ACTIVE cache is kept: when the service is unreachable
        // it is the only signal, and `goal/change` maintains it. When the
        // service IS readable, `isGoalActive` clears a finished goal.
        if (goalSessions.delete(sessionId)) goalJustFinished = true
      })
    } catch (error) {
      log.warn(`stay-awake: could not subscribe to goal/activation-changed: ${describe(error)}`)
      return () => {}
    }
  }, 'stay-awake: goal activation')

  /**
   * A goal round may be retried after a network failure even though no human
   * message admitted it, so ask the goal service for the live phase and fall
   * back to the `goal/change` cache.
   */
  function isGoalActive(sessionId) {
    // Ask the LIVE service first: the set is only a cache, and trusting it
    // ahead of the service made it latch — a session that once ran a goal stayed
    // "goal running" forever, so every later completion cue was swallowed.
    try {
      const agent = typeof ctx.agents.get === 'function' ? ctx.agents.get(sessionId) : undefined
      const goals = ctx.get('goals')
      const view = agent !== undefined && goals !== undefined && typeof goals?.get === 'function' ? goals.get(agent) : undefined
      if (view !== undefined && view !== null && typeof view.phase === 'string') {
        const active = view.phase === 'active'
        // Re-sync the cache in BOTH directions, so a finished goal is cleared.
        if (active) goalActiveSessions.add(sessionId)
        else goalActiveSessions.delete(sessionId)
        return active
      }
    } catch {
      // A non-live agent or unavailable goal service falls back to the event set.
    }
    return goalActiveSessions.has(sessionId)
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
          subagents.rememberChild({ id: agent.id, parentSessionId, local: true })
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
          subagents.rememberSettledChild(agent.id, parentSessionId, subagents.factsFor(agent.id))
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
            // One-shot: `maybeRing` clears it, but the 1.5s fallback could ring
            // instead and leave it set, so later turns rang again.
            goalJustFinished = false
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
        subagents.rememberChild(info)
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
      onCostDisplayExplicit: () => { costDisplayExplicit = true },
      learnHost: (host) => xdpoolMeter.learnBaseUrl(host),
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
  // Extracted to `cost-refresh.js` to keep this file under the structure budget.
  startCostRefresh({
    cost,
    config,
    log,
    clockNow,
    autoRefresh: deps.autoRefresh ?? deps.now === undefined,
    effect: (fn, label) => ctx.effect(fn, label),
  })

  // A plugin loaded while a turn is already running has no event to replay.
  reconcile()
  log.info(`stay-awake ${VERSION} active on ${platform} (${backend ?? 'no backend'})`)
}
