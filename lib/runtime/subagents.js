/**
 * Subagent attribution for the stay-awake cost projection.
 *
 * Keeps the child registry, the durable ledger and the tree collector together;
 * the activation body only wires this provider into the projection.
 */

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

/**
 * @param {{ ctx: object, log: object, clockNow: () => number, costDataDir: string | null, turnTracker: Map<string, { current: number | null, last: number | null }>, getCostHandle: () => object | null }} options
 */
export function createSubagentRuntime({ ctx, log, clockNow, costDataDir, turnTracker, getCostHandle }) {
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
    const handle = getCostHandle()
    if (session !== null && handle !== null) {
      try {
        const state = handle.stateOf(session)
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
  return { provider: { collect: collectChildren }, rememberChild, rememberSettledChild, factsFor, collectChildren, agentStatus }
}
