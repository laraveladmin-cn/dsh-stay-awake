/**
 * Pure state helpers for the stay-awake cost projection.
 *
 * The fold (`projection.js`) and the read-side view (`detail.js`) both operate
 * on the same attempt facts; keeping these helpers here avoids a circular
 * import between the two.
 */

export function number(value, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

export function cloneTurn(turn) {
  return {
    turn: turn.turn,
    endedAt: turn.endedAt ?? null,
    reason: turn.reason ?? null,
    // The host renders per-turn message actions with the closing assistant
    // message id; the wire repeats it so the client can place the turn cost
    // in the same footer row instead of a separate line above it.
    messageId: turn.messageId ?? null,
    attempts: [...turn.attempts],
  }
}

export function ensureTurn(state, turnNumber) {
  const last = state.turns[state.turns.length - 1]
  if (last !== undefined && last.turn === turnNumber) return state
  return { ...state, turns: [...state.turns, { turn: turnNumber, endedAt: null, reason: null, messageId: null, attempts: [] }] }
}

/** Remember the last assistant message id of one turn (used for footer placement). */
export function withTurnMessageId(state, turnNumber, messageId) {
  const next = ensureTurn(state, turnNumber)
  if (typeof messageId !== 'string' || messageId === '') return next
  return {
    ...next,
    turns: next.turns.map((turn) => (turn.turn === turnNumber ? { ...turn, messageId } : turn)),
  }
}

export function appendAttempt(state, attempt) {
  const next = ensureTurn(state, attempt.turn)
  const turns = next.turns.map((turn) => (turn.turn === attempt.turn
    ? { ...turn, attempts: [...turn.attempts, attempt] }
    : turn))
  return { ...next, turns }
}

export function usageFrom(value) {
  if (value === null || typeof value !== 'object') return null
  const miss = number(value.inputTokens ?? value.uncachedInputTokens, -1)
  const out = number(value.outputTokens, -1)
  if (miss < 0 || out < 0) return null
  const hit = number(value.cacheReadTokens, 0)
  const write = number(value.cacheWriteTokens, 0)
  const reasoning = number(value.reasoningTokens, 0)
  // A failed or cancelled request can still emit a usage chunk with every
  // bucket at zero (the provider rejected the model before generating any
  // token). That is "no usage", not a billed zero-cost request: returning null
  // keeps the turn amount hidden instead of asserting `¥0.0000`.
  if (miss === 0 && hit === 0 && write === 0 && out === 0 && reasoning === 0) return null
  return { miss, hit, write, out, reasoning }
}

export function usageFromStream(stream) {
  if (!Array.isArray(stream)) return null
  for (let index = stream.length - 1; index >= 0; index -= 1) {
    const record = stream[index]
    if (record?.type === 'chunk' && record.chunk?.type === 'usage') return usageFrom(record.chunk.usage)
  }
  return null
}

/**
 * The model that ACTUALLY served a call, when the host reports it.
 *
 * xdpool's routing presets (`auto`, `fast-model`, …) are picker rows, not
 * models: the gateway chooses a real model per request and reports it as
 * `message.source.replayState.response.responseModel`. Without it a preset can
 * never be priced, because the coefficient belongs to the real model.
 *
 * @param {object} event
 * @returns {string|null}
 */
export function servedModelOf(event) {
  const response = event?.data?.message?.source?.replayState?.response
  const served = response?.responseModel
  return typeof served === 'string' && served !== '' ? served : null
}

export function routeOf(event, state) {
  const message = event?.data?.message
  const source = message?.source
  if (source !== null && typeof source === 'object' && typeof source.provider === 'string' && typeof source.model === 'string') {
    return { provider: source.provider, model: source.model }
  }
  return state.route ?? null
}

export function atOf(event, state, turn, step) {
  const open = state.open
  if (open !== null && open.turn === turn && (step === undefined || open.step === step)) {
    return { at: open.at, atSource: open.atSource ?? 'step' }
  }
  return { at: number(event.time, Date.now()), atSource: 'settle' }
}

/**
 * Create the projection definition.
 * @param {object} options
 * @param {ReturnType<import('./service.js').createPricingService>} options.pricing
 * @param {{ cost: object }} options.config
 */
