/**
 * The session projection: pure fold of host events into per-attempt token
 * facts. Pricing lives in `projection/detail.js`; shared state helpers live in
 * `projection/state.js`.
 */

/**
 * The session projection: pure fold of host events into per-attempt token
 * facts, plus the read-side pricing view.
 *
 * State stores facts only (no prices, no money), which keeps cached projections
 * valid across price refreshes. Pricing happens in `view`, using the service's
 * as-of rule/FX snapshots for each attempt's request time.
 */

import { passthroughSchema, objectSchema } from './schema.js'
import { buildView } from './projection/detail.js'
import { number, ensureTurn, appendAttempt, usageFrom, usageFromStream, routeOf, servedModelOf, atOf, withTurnMessageId } from './projection/state.js'

export const COST_PROJECTION_KEY = 'stayAwakeCost'
export const COST_PROJECTION_VERSION = 1

export function createCostProjectionDefinition({ pricing, config, subagents = null }) {
  const costConfig = config.cost
  const stateSchema = objectSchema((state) => Array.isArray(state.turns) && Array.isArray(state.maintenance))

  return {
    key: COST_PROJECTION_KEY,
    stateVersion: COST_PROJECTION_VERSION,
    stateSchema,
    init(_header, inheritedEventCount) {
      return {
        v: COST_PROJECTION_VERSION,
        startSeq: Number(inheritedEventCount) || 0,
        sessionId: typeof _header?.id === 'string' ? _header.id : null,
        turns: [],
        maintenance: [],
        open: null,
        route: null,
        lastTurn: null,
      }
    },
    apply(state, event) {
      const seq = Number(event?.seq)
      if (Number.isFinite(seq) && seq < state.startSeq) return state
      const data = event?.data ?? {}
      switch (event?.type) {
        case 'turn/start': {
          const turn = number(data.turn, state.lastTurn ?? 0)
          const next = { ...state, lastTurn: turn, open: { turn, step: 0, at: number(event.time, Date.now()), atSource: 'turn', route: state.route } }
          return next
        }
        case 'step/start': {
          const turn = number(data.turn, state.lastTurn ?? 0)
          const step = number(data.step)
          const next = ensureTurn({ ...state, lastTurn: turn }, turn)
          return { ...next, open: { turn, step, at: number(event.time, Date.now()), atSource: 'step', route: state.route } }
        }
        case 'llm/retry-started': {
          const turn = number(data.turn, state.lastTurn ?? 0)
          const step = number(data.step)
          return {
            ...state,
            lastTurn: turn,
            open: { turn, step, at: number(event.time, Date.now()), atSource: 'retry', route: state.route },
          }
        }
        case 'request/header': {
          const headerConfig = data.header?.config
          if (headerConfig !== null && typeof headerConfig === 'object'
            && typeof headerConfig.provider === 'string' && typeof headerConfig.model === 'string') {
            const route = { provider: headerConfig.provider, model: headerConfig.model }
            return {
              ...state,
              route,
              open: state.open === null ? null : { ...state.open, route },
            }
          }
          return state
        }
        case 'assistant/message': {
          const turn = number(data.turn, state.lastTurn ?? 0)
          const step = number(data.step)
          const usage = usageFrom(data.usage) ?? usageFromStream(data.stream)
          const route = routeOf(event, state)
          const when = atOf(event, state, turn, step)
          const attempt = {
            at: when.at,
            atSource: when.atSource,
            turn,
            step,
            provider: route?.provider ?? null,
            model: route?.model ?? null,
            // The real model behind a routing preset; null when the host does
            // not report one (money providers never set it).
            servedModel: servedModelOf(event),
            kind: 'message',
            tokens: usage,
          }
          const next = appendAttempt({ ...state, lastTurn: turn }, attempt)
          return withTurnMessageId(next, turn, data.message?.id)
        }
        case 'assistant/attempt': {
          const turn = number(data.turn, state.lastTurn ?? 0)
          const step = number(data.step)
          const usage = usageFromStream(data.stream)
          if (usage === null) return state
          const route = state.route
          const when = atOf(event, state, turn, step)
          return appendAttempt({ ...state, lastTurn: turn }, {
            at: when.at,
            atSource: when.atSource,
            turn,
            step,
            provider: route?.provider ?? null,
            model: route?.model ?? null,
            kind: 'attempt',
            tokens: usage,
          })
        }
        case 'compaction/summary': {
          const usage = usageFrom(data.usage) ?? usageFromStream(data.stream)
          if (usage === null) return state
          return {
            ...state,
            maintenance: [...state.maintenance, {
              at: number(event.time, Date.now()),
              provider: typeof data.provider === 'string' ? data.provider : null,
              model: typeof data.model === 'string' ? data.model : null,
              tokens: usage,
            }],
          }
        }
        case 'turn/end': {
          const turnNumber = number(data.turn, state.lastTurn ?? 0)
          const turns = state.turns.map((turn) => (turn.turn === turnNumber
            ? { ...turn, endedAt: number(event.time, Date.now()), reason: data.reason?.kind ?? null }
            : turn))
          return { ...state, turns, open: null }
        }
        default:
          return state
      }
    },
    wire: {
      viewSchema: passthroughSchema(),
      view: (state) => buildView(state, { pricing, costConfig, subagents }),
    },
  }
}


export { buildCostDetail } from './projection/detail.js'
