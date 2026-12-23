/**
 * Completion-cue state machine for stay-awake.
 *
 * The default mode preserves the original contract: one cue for the whole
 * work segment, decided by its last ordinary turn. With `config.soundPerSession`
 * on, each top-level session gets its own cue as soon as that session's task
 * has really finished, even while other sessions keep working. A session is
 * not finished until its own agent, subagent tree, compaction and owned
 * background jobs have drained, and an active goal stays silent until its
 * durable phase leaves `active` (a transient disarm alone is not the end).
 *
 * Kept outside the activation body so both modes share the event wiring and
 * can be unit-tested with a fake clock, sound player and activity tracker.
 */

export function createCompletionCues({
  config,
  sound,
  log,
  now = Date.now,
  setTimer,
  clearTimer,
  hasWork,
  isSessionBusy,
  getGoalView,
}) {
  const scheduleTimer = typeof setTimer === 'function' ? setTimer : globalThis.setTimeout.bind(globalThis)
  const cancelTimer = typeof clearTimer === 'function' ? clearTimer : globalThis.clearTimeout.bind(globalThis)
  const warn = (message) => {
    try {
      log?.warn?.(message)
    } catch {
      // Logging must never break a cue decision.
    }
  }
  const errorText = (error) => (error instanceof Error ? error.message : String(error))

  // ---- whole-work-segment state (the default, `soundPerSession: false`) ----
  let wasWorking = false
  let workStartedAt = 0
  let pendingUserSound = false
  let lastEnding = 'done'
  let lastEndingSession = null
  /** Sessions whose goal activation was seen as armed. */
  const goalSessions = new Set()
  /** Sessions with a durable active goal (armed or temporarily disarmed). */
  const goalActiveSessions = new Set()
  /** A disarm already happened for this session while it was armed. */
  const goalDisarmed = new Set()
  /** A legacy one-shot: the last armed goal disarmed during this segment. */
  let goalJustFinished = false
  /** Turn start per session, so a missed activity edge can use the real duration. */
  const turnStartedAt = new Map()
  /** Per-session turn-end fallback timers; cleared when superseded. */
  const completionTimers = new Map()
  /** Last time a cue actually played, so the legacy fallback never double-rings. */
  let lastRungAt = 0

  // ---- per-session tasks (`soundPerSession: true`) ----
  /** @type {Map<string, { startedAt: number|null, endedAt: number|null, outcome: 'done'|'error'|'silent'|null, userTask: boolean, sawGoal: boolean }>} */
  const tasks = new Map()

  function ensureTask(sessionId) {
    let task = tasks.get(sessionId)
    if (task === undefined) {
      task = { startedAt: null, endedAt: null, outcome: null, userTask: false, sawGoal: false }
      tasks.set(sessionId, task)
    }
    return task
  }

  function maybeRing(durationMs) {
    try {
      if (config.soundPerSession === true) return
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
      if (sound.play(kind)) lastRungAt = now()
    } catch (error) {
      warn(`stay-awake: notification sound failed: ${errorText(error)}`)
    }
  }

  /**
   * Safety net for a turn that ends while the activity edge is missed or too
   * short to pass `soundMinSeconds`: ring from the turn's own duration instead.
   */
  function scheduleCompletionFallback(sessionId, kind, startedAt, endedAt, userTask) {
    const previous = completionTimers.get(sessionId)
    if (previous !== undefined) {
      try { cancelTimer(previous) } catch { /* ignore */ }
    }
    const timer = scheduleTimer(() => {
      completionTimers.delete(sessionId)
      try {
        if (config.soundPerSession === true) return
        if (!config.enabled || !config.sound) return
        if (lastEnding === 'silent' || lastEndingSession !== sessionId) return
        if (lastRungAt >= endedAt) return
        if (typeof hasWork === 'function' ? hasWork() : false) return
        // Same rule as `maybeRing`: the live goal service is the authority on
        // whether a goal is still running, not only the activation event set.
        if (isGoalActive(sessionId) && !goalJustFinished) return
        if (config.soundOnlyUserTasks && !userTask) return
        const duration = Number.isFinite(startedAt) ? endedAt - startedAt : Number.POSITIVE_INFINITY
        if (config.soundMinSeconds > 0 && duration < config.soundMinSeconds * 1000) return
        const currentKind = config.soundOnError && lastEnding === 'error' ? 'error' : 'success'
        if (currentKind !== kind) return
        if (sound.play(currentKind)) lastRungAt = now()
      } catch (error) {
        warn(`stay-awake: fallback notification sound failed: ${errorText(error)}`)
      }
    }, 1_500)
    if (typeof timer?.unref === 'function') timer.unref()
    completionTimers.set(sessionId, timer)
  }

  function observeWork(working) {
    const active = working === true
    if (active && !wasWorking) {
      workStartedAt = now()
      lastEnding = 'done'
      lastEndingSession = null
      goalJustFinished = false
    }
    if (!active && wasWorking) {
      maybeRing(now() - workStartedAt)
      pendingUserSound = false
      lastEnding = 'done'
      lastEndingSession = null
      goalJustFinished = false
    }
    wasWorking = active
    settleAll()
  }

  function observeAgent(agent, running) {
    const session = agent?.session
    const sessionId = typeof session?.id === 'string' ? session.id : (typeof agent?.id === 'string' ? agent.id : null)
    if (sessionId === null) return
    const ordinary = session?.header?.parentSession === undefined && session?.header?.origin !== 'subagent'
    if (!ordinary) return
    if (running === true) {
      const task = ensureTask(sessionId)
      if (task.startedAt === null) task.startedAt = now()
      // A new running edge belongs to a new turn; only its `turn/end` decides
      // the cue. In particular, do not ring a success when the idle edge lands
      // just before the turn-end event that carries an error.
      task.outcome = null
      task.endedAt = now()
    } else {
      settleSession(sessionId)
    }
  }

  function observeSession(session, event) {
    const sessionId = session?.id
    if (typeof sessionId !== 'string') return
    if (event?.type === 'turn/start') {
      // Preserve the legacy one-shot clear even when a goal round starts in a
      // session without goal activation information.
      goalJustFinished = false
    }
    if (event?.type === 'goal/change') {
      const phase = event.data?.goal?.phase
      if (phase === 'active') {
        goalActiveSessions.add(sessionId)
        goalDisarmed.delete(sessionId)
        ensureTask(sessionId).sawGoal = true
      } else if (phase !== undefined) {
        goalActiveSessions.delete(sessionId)
      } else if (event.data?.operation === 'clear') {
        // A clear tombstone carries no `goal` snapshot, but ends the goal.
        goalActiveSessions.delete(sessionId)
      }
      settleSession(sessionId)
    }
    const ordinary = session?.header?.parentSession === undefined && session?.header?.origin !== 'subagent'
    if (!ordinary) return
    if (event?.type === 'user/message') {
      pendingUserSound = true
      const task = ensureTask(sessionId)
      task.userTask = true
      if (task.startedAt === null) task.startedAt = now()
      task.outcome = null
      return
    }
    if (event?.type === 'turn/start') {
      pendingUserSound = true
      turnStartedAt.set(sessionId, now())
      const task = ensureTask(sessionId)
      task.userTask = true
      if (task.startedAt === null) task.startedAt = now()
      task.endedAt = now()
      task.outcome = null
      return
    }
    if (event?.type === 'turn/end') {
      const endedAt = now()
      const startedAt = turnStartedAt.get(sessionId)
      turnStartedAt.delete(sessionId)
      const userTask = pendingUserSound
      const kind = event.data?.reason?.kind
      lastEnding = kind === 'error' ? 'error' : kind === 'completed' ? 'done' : 'silent'
      lastEndingSession = sessionId
      const cueKind = config.soundOnError && lastEnding === 'error' ? 'error' : 'success'
      scheduleCompletionFallback(sessionId, cueKind, startedAt, endedAt, userTask)
      const task = ensureTask(sessionId)
      if (task.startedAt === null && Number.isFinite(startedAt)) task.startedAt = startedAt
      task.endedAt = endedAt
      task.outcome = lastEnding
      settleSession(sessionId)
    }
  }

  function observeGoalActivation(payload) {
    const sessionId = payload?.sessionId
    if (typeof sessionId !== 'string') return
    if (payload?.goal?.activation === 'armed') {
      goalSessions.add(sessionId)
      goalActiveSessions.add(sessionId)
      goalDisarmed.delete(sessionId)
      ensureTask(sessionId).sawGoal = true
    } else {
      if (goalSessions.delete(sessionId)) goalJustFinished = true
      goalDisarmed.add(sessionId)
    }
    settleSession(sessionId)
  }

  function isGoalActive(sessionId) {
    try {
      const view = getGoalView?.(sessionId)
      if (view !== undefined && view !== null && typeof view.phase === 'string') {
        const active = view.phase === 'active'
        if (active) goalActiveSessions.add(sessionId)
        else goalActiveSessions.delete(sessionId)
        return active
      }
    } catch {
      // Unavailable live goal service: fall back to the event cache.
    }
    return goalActiveSessions.has(sessionId)
  }

  /**
   * Per-session goal gate: only the durable phase is authoritative. A driver
   * disarm while the goal is still active (e.g. a network hiccup waiting for
   * auto-resume) must not be announced as a finished goal. Without a live
   * service, an explicit disarm ends the goal for the fallback cache.
   */
  function goalRunningForSession(sessionId) {
    let view
    try {
      view = getGoalView?.(sessionId)
    } catch {
      view = undefined
    }
    if (view !== undefined && view !== null && typeof view.phase === 'string') {
      const active = view.phase === 'active'
      if (active) {
        goalActiveSessions.add(sessionId)
        goalDisarmed.delete(sessionId)
      } else {
        goalActiveSessions.delete(sessionId)
      }
      return active
    }
    if (!goalActiveSessions.has(sessionId)) return false
    if (goalSessions.has(sessionId)) return true
    return !goalDisarmed.has(sessionId)
  }

  function settleSession(sessionId) {
    const task = tasks.get(sessionId)
    if (task === undefined || task.outcome === null) return
    try {
      if (typeof isSessionBusy === 'function' && isSessionBusy(sessionId)) return
      if (goalRunningForSession(sessionId)) return
    } catch (error) {
      warn(`stay-awake: session completion check failed: ${errorText(error)}`)
      return
    }
    // The task is settled regardless of the switch: enabling the switch later
    // must not replay a completion from before it was turned on.
    tasks.delete(sessionId)
    if (config.soundPerSession !== true) return
    try {
      if (!config.enabled || !config.sound) return
      if (task.outcome === 'silent') return
      if (config.soundOnlyUserTasks && !task.userTask && !task.sawGoal) return
      const duration = Number.isFinite(task.startedAt) && Number.isFinite(task.endedAt)
        ? task.endedAt - task.startedAt
        : Number.POSITIVE_INFINITY
      if (config.soundMinSeconds > 0 && duration < config.soundMinSeconds * 1000) return
      const kind = config.soundOnError && task.outcome === 'error' ? 'error' : 'success'
      if (sound.play(kind)) lastRungAt = now()
    } catch (error) {
      warn(`stay-awake: session notification sound failed: ${errorText(error)}`)
    }
  }

  function settleAll() {
    for (const sessionId of [...tasks.keys()]) settleSession(sessionId)
  }

  function rememberGoalActive(sessionId) {
    goalActiveSessions.add(sessionId)
  }

  function dispose() {
    for (const timer of completionTimers.values()) {
      try { cancelTimer(timer) } catch { /* ignore */ }
    }
    completionTimers.clear()
    tasks.clear()
  }

  return {
    observeWork,
    observeAgent,
    observeSession,
    observeGoalActivation,
    isGoalActive,
    rememberGoalActive,
    dispose,
  }
}
