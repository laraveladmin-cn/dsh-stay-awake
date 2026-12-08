/**
 * Read a cost detail document from a live session projection.
 */

import { buildCostDetail } from '../cost/projection.js'

/**
 * @param {{ ctx: object, getCostHandle: () => object | null, pricing: object, costConfig: object, subagents: object }} options
 */
export function createCostDetail({ ctx, getCostHandle, pricing, costConfig, subagents }) {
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
    const handle = getCostHandle()
    if (handle === null) return null
    const session = findSession(sessionId)
    if (session === null) return null
    let state
    try {
      state = handle.stateOf(session)
    } catch {
      return null
    }
    return buildCostDetail(state, { pricing, costConfig, subagents }, turn, scope)
  }
  return costDetail
}
