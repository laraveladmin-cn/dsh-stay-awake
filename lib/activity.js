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
  /** @type {Map<string, { compactionId: string | undefined, startedAt: number }>} */
  const maintenance = new Map()
  /** @type {Map<string, string>} jobId -> status */
  const jobs = new Map()

  function setAgent(id, running) {
    if (running) agents.add(id)
    else agents.delete(id)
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
      ? [...jobs.values()].filter((status) => status === 'running' || status === 'stopping').length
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

  return {
    setAgent,
    removeAgent: (id) => agents.delete(id),
    agentIds: () => [...agents],
    openMaintenance,
    closeMaintenance,
    pruneMaintenance,
    setJob: (id, status) => jobs.set(id, status),
    removeJob: (id) => jobs.delete(id),
    jobIds: () => [...jobs.keys()],
    counts,
    hasWork,
    reset() {
      agents.clear()
      maintenance.clear()
      jobs.clear()
    },
  }
}
