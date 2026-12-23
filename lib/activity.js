/**
 * Live activity sources.
 *
 * The tracker is a plain data structure: the plugin's event wiring mutates it,
 * and the controller only ever asks for counts. Keeping it pure makes the
 * "who counts as work" rules unit-testable without a DSH runtime.
 */

export function createActivity({ now = Date.now } = {}) {
  /** @type {Set<string>} running agent/session ids */
  const agents = new Set()
  /** @type {Map<string, string>} child agent id -> parent session id (kept while alive) */
  const parents = new Map()
  /** @type {Map<string, { compactionId: string | undefined, startedAt: number }>} */
  const maintenance = new Map()
  /** @type {Map<string, { status: string, owner: string | undefined }>} jobId -> status and owner */
  const jobs = new Map()

  function setAgent(id, running, parentSessionId) {
    if (running) agents.add(id)
    else agents.delete(id)
    if (typeof parentSessionId === 'string' && parentSessionId !== '') parents.set(id, parentSessionId)
  }

  function openMaintenance(sessionId, compactionId) {
    maintenance.set(sessionId, { compactionId, startedAt: now() })
  }

  function closeMaintenance(sessionId, compactionId) {
    const current = maintenance.get(sessionId)
    if (current === undefined) return
    if (compactionId !== undefined && current.compactionId !== undefined && current.compactionId !== compactionId) return
    maintenance.delete(sessionId)
  }

  function pruneMaintenance(maxMinutes) {
    const cutoff = now() - maxMinutes * 60_000
    for (const [sessionId, record] of maintenance) {
      if (record.startedAt < cutoff) maintenance.delete(sessionId)
    }
  }

  function counts(config) {
    const liveJobs = config.includeBackgroundJobs
      ? [...jobs.values()].filter((job) => job.status === 'running' || job.status === 'stopping').length
      : 0
    return {
      agents: agents.size,
      maintenance: config.includeMaintenance ? maintenance.size : 0,
      jobs: liveJobs,
    }
  }

  function hasWork(config) {
    const value = counts(config)
    return value.agents + value.maintenance + value.jobs > 0
  }

  /**
   * Work owned by one session, including its live subagent tree. A session's
   * completion cue must wait for its own compaction, running/stopping jobs and
   * descendants, but never for work belonging to another concurrent session.
   */
  function hasSessionWork(sessionId, config) {
    const owners = new Set([sessionId])
    let changed = true
    while (changed) {
      changed = false
      for (const [id, parent] of parents) {
        if (!owners.has(parent) || owners.has(id)) continue
        owners.add(id)
        changed = true
      }
    }
    for (const id of owners) {
      if (agents.has(id)) return true
    }
    if (config.includeMaintenance) {
      for (const id of owners) {
        if (maintenance.has(id)) return true
      }
    }
    if (config.includeBackgroundJobs) {
      for (const job of jobs.values()) {
        if (job.owner !== undefined && owners.has(job.owner)
          && (job.status === 'running' || job.status === 'stopping')) return true
      }
    }
    return false
  }

  return {
    setAgent,
    removeAgent: (id) => {
      agents.delete(id)
      parents.delete(id)
    },
    agentIds: () => [...agents],
    openMaintenance,
    closeMaintenance,
    pruneMaintenance,
    setJob: (id, status, owner) => {
      const previous = jobs.get(id)
      const keptOwner = typeof owner === 'string' && owner !== '' ? owner : previous?.owner
      jobs.set(id, { status, owner: keptOwner })
    },
    removeJob: (id) => jobs.delete(id),
    jobIds: () => [...jobs.keys()],
    counts,
    hasWork,
    hasSessionWork,
    reset() {
      agents.clear()
      parents.clear()
      maintenance.clear()
      jobs.clear()
    },
  }
}
