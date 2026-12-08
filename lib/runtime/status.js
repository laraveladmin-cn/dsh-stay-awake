/** Read an agent's running state without trusting one internal shape. */
export function statusOf(ctx, agent) {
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

export function describe(error) {
  if (error instanceof Error) return error.message
  return String(error)
}
