/**
 * Eligibility tracking for "retry the turn that died with the network".
 *
 * DSH already owns the retry itself: `sessionController.prompt` with empty
 * content appends a `retry`-source user message and re-runs the failed step,
 * gated by the `conversationContinuation` projection — a turn is retryable only
 * when it started from admitted input, contained a failed model attempt, and
 * ended with one of the recoverable failure codes.
 *
 * This module mirrors those three facts from the session event feed so the
 * plugin can tell *when* the door is open, without depending on the projection
 * service. It tracks, per ordinary session:
 *
 *   - `admitted`: a real user message or an earlier retry (empty content) was
 *     admitted in this turn;
 *   - `failedAttempt`: an `assistant/attempt` never produced a committed
 *     assistant message (a successful message or the next step clears it);
 *   - `ending`: the `turn/end` sequence that closed a recoverable failure.
 */

/** Failure codes that a lost connection produces; the popover can widen this. */
export const NETWORK_CODES = Object.freeze(['TRANSPORT', 'TIMEOUT'])

/**
 * Some network failures reach the model gateway through a local proxy and are
 * reported as a generic `SERVER` 5xx (for example a stale DNS resolver after a
 * VPN/WSL network change). Only classify `SERVER` as recoverable when the
 * message names a DNS/proxy/connection failure; a genuine provider 5xx still
 * stays out of the auto-retry queue.
 *
 * `fetch failed` / `transport error` / `http 0` cover a model-pool gateway
 * (xdpool's WorkBuddy upstream) that never obtained an HTTP status from the
 * upstream: it reports the dropped socket as `502 {..., "code": "server"}` even
 * though no provider ever answered. A real 5xx always carries a numeric status
 * (`http 502`), so `http 0` is the discriminator.
 */
const SERVER_NETWORK_MESSAGE = /(?:ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ECONNABORTED|ETIMEDOUT|EPIPE|EHOSTUNREACH|ENETUNREACH|DNS|resolver|resolve (?:tunnel|destination)|tunnel destination|socket hang up|fetch failed|transport error|network error|connection (?:refused|reset|timed out|error)|network (?:is )?unreachable|\bhttp 0\b)/i

/**
 * Failure codes the host's own LLM retry policy emits for a transport loss.
 * `llm/retry` carries them per attempt, so an episode that already retried on
 * one of these proves the failure was transport — whatever wording the gateway
 * finally wrapped it in.
 */
const NATIVE_NETWORK_CODES = new Set(['TRANSPORT', 'TIMEOUT', 'STREAM_CLOSED'])

function isRecoverable(reason, wanted, networkEvidence = false) {
  const code = reason.error?.code
  if (typeof code !== 'string') return false
  const normalized = code.toUpperCase()
  if (wanted.has(normalized)) return true
  if (normalized !== 'SERVER') return false
  const message = reason.error?.message
  if (typeof message === 'string' && SERVER_NETWORK_MESSAGE.test(message)) return true
  return networkEvidence
}

const EMPTY = Object.freeze({
  admitted: false,
  failedAttempt: false,
  ending: null,
  attempts: 0,
  eligibleAt: 0,
  /** 'turn' for human/retry work, 'goal' for an autonomous goal round. */
  kind: 'turn',
  /**
   * True when the latest `llm/retry` in this turn failed on a transport code.
   * A gateway may wrap that same loss into a generic `SERVER` at `turn/end`;
   * the retry record keeps the evidence.
   */
  networkEvidence: false,
})

/**
 * @param {object} options
 * Goal rounds are autonomous turns (no human message), so they are normally
 * not retryable; the caller may mark a goal-active session when observing a
 * turn so a network failure can be resumed by re-arming the goal driver.
 *
 * @param {readonly string[]} [options.codes] failure codes that count as network loss
 * @param {number} [options.maxAttempts] automatic retries allowed per episode
 * @param {number} [options.windowMs] how long a failure stays eligible
 * @param {() => number} [options.now]
 */
export function createResumeTracker({ codes = NETWORK_CODES, maxAttempts = 3, windowMs = 60 * 60_000, now = Date.now } = {}) {
  const wanted = new Set(codes.map((code) => String(code).toUpperCase()))
  /** @type {Map<string, typeof EMPTY & { admitted: boolean, failedAttempt: boolean, ending: number | null }>} */
  const sessions = new Map()
  let sent = 0
  let lastSentAt = 0
  let lastResult = null

  function stateOf(sessionId) {
    let state = sessions.get(sessionId)
    if (state === undefined) {
      state = { ...EMPTY }
      sessions.set(sessionId, state)
    }
    return state
  }

  /**
   * Fold one `session/event` into the eligibility state. Unknown event types
   * are ignored on purpose: this is a projection, not a log.
   * @param {string} sessionId
   * @param {any} event
   * @param {{ goal?: boolean }} [context] whether this turn belongs to an active goal
   */
  function observe(sessionId, event, context = {}) {
    if (typeof sessionId !== 'string' || sessionId === '') return
    if (event === null || typeof event !== 'object') return
    const state = stateOf(sessionId)
    switch (event.type) {
      case 'turn/start':
        state.admitted = false
        state.failedAttempt = false
        state.ending = null
        state.networkEvidence = false
        state.kind = context.goal === true ? 'goal' : 'turn'
        return
      case 'step/start':
      case 'assistant/message':
        if (state.failedAttempt) {
          state.failedAttempt = false
          state.networkEvidence = false
        }
        return
      case 'user/message': {
        const data = event.data ?? {}
        const source = data.source ?? {}
        const content = Array.isArray(data.content) ? data.content : []
        const human = source.kind === 'user' && content.length > 0
        const retry = source.kind === 'retry' && content.length === 0
        if (event.surfaceOp !== 'append' || (!human && !retry)) return
        // A real message starts a new episode; a retry message is our own.
        if (human) {
          state.attempts = 0
          state.ending = null
        }
        state.admitted = true
        return
      }
      case 'assistant/attempt':
        state.failedAttempt = true
        return
      case 'llm/retry': {
        // The host's own retry loop reports the failure it is about to retry
        // (message + code), including the transport class of the attempt.
        const failure = event.data?.failure
        const code = typeof failure?.code === 'string' ? failure.code.toUpperCase() : null
        if (code !== null && (NATIVE_NETWORK_CODES.has(code) || wanted.has(code))) {
          state.networkEvidence = true
          return
        }
        if (code === 'SERVER') {
          const message = typeof failure?.message === 'string' ? failure.message : ''
          if (SERVER_NETWORK_MESSAGE.test(message)) state.networkEvidence = true
        }
        return
      }
      case 'turn/end': {
        const reason = event.data?.reason ?? {}
        const goalRound = state.kind === 'goal'
        if (reason.kind === 'error' && isRecoverable(reason, wanted, state.networkEvidence)
          && state.failedAttempt && (state.admitted || goalRound)) {
          state.ending = typeof event.seq === 'number' ? event.seq : 0
          state.eligibleAt = now()
          state.kind = state.admitted ? 'turn' : 'goal'
        } else {
          state.ending = null
          if (reason.kind === 'completed') {
            state.attempts = 0
            state.networkEvidence = false
          }
        }
        state.failedAttempt = false
        return
      }
      default:
    }
  }

  /**
   * Sessions whose last turn can be retried right now: a recoverable failure,
   * within the window, with attempts left. Oldest first.
   */
  function pending(at = now()) {
    const list = []
    for (const [sessionId, state] of sessions) {
      if (state.ending === null) continue
      if (state.attempts >= maxAttempts) continue
      if (at - state.eligibleAt > windowMs) continue
      list.push({ sessionId, eligibleAt: state.eligibleAt, attempts: state.attempts, kind: state.kind })
    }
    return list.sort((a, b) => a.eligibleAt - b.eligibleAt)
  }

  /** Count one automatic retry and close the current window so it cannot repeat. */
  function recordSend(sessionId, at = now()) {
    const state = stateOf(sessionId)
    state.attempts += 1
    state.ending = null
    state.eligibleAt = 0
    sent += 1
    lastSentAt = at
    lastResult = 'sent'
  }

  /** The attempt was rejected (session busy, user took over): stop offering it. */
  function recordRejected(sessionId, reason) {
    const state = stateOf(sessionId)
    state.ending = null
    state.eligibleAt = 0
    lastResult = 'failed'
    lastFailure = reason ?? null
  }

  function forget(sessionId) {
    sessions.delete(sessionId)
  }

  function clear() {
    sessions.clear()
  }

  let lastFailure = null

  return {
    observe,
    pending,
    recordSend,
    recordRejected,
    forget,
    clear,
    stateOf,
    stats: () => ({ sent, lastSentAt, lastResult, lastFailure }),
    get maxAttempts() {
      return maxAttempts
    },
    get windowMs() {
      return windowMs
    },
  }
}
