/**
 * The session projection: pure fold of host events into per-attempt token
 * facts, plus the read-side pricing view.
 *
 * State stores facts only (no prices, no money), which keeps cached projections
 * valid across price refreshes. Pricing happens in `view`, using the service's
 * as-of rule/FX snapshots for each attempt's request time.
 */

import { localParts } from './calendar.js'
import { quoteAttempt } from './pricing.js'
import { passthroughSchema, objectSchema } from './schema.js'

export const COST_PROJECTION_KEY = 'stayAwakeCost'
export const COST_PROJECTION_VERSION = 1

function number(value, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function cloneTurn(turn) {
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

function ensureTurn(state, turnNumber) {
  const last = state.turns[state.turns.length - 1]
  if (last !== undefined && last.turn === turnNumber) return state
  return { ...state, turns: [...state.turns, { turn: turnNumber, endedAt: null, reason: null, messageId: null, attempts: [] }] }
}

/** Remember the last assistant message id of one turn (used for footer placement). */
function withTurnMessageId(state, turnNumber, messageId) {
  const next = ensureTurn(state, turnNumber)
  if (typeof messageId !== 'string' || messageId === '') return next
  return {
    ...next,
    turns: next.turns.map((turn) => (turn.turn === turnNumber ? { ...turn, messageId } : turn)),
  }
}

function appendAttempt(state, attempt) {
  const next = ensureTurn(state, attempt.turn)
  const turns = next.turns.map((turn) => (turn.turn === attempt.turn
    ? { ...turn, attempts: [...turn.attempts, attempt] }
    : turn))
  return { ...next, turns }
}

function usageFrom(value) {
  if (value === null || typeof value !== 'object') return null
  const miss = number(value.inputTokens ?? value.uncachedInputTokens, -1)
  const out = number(value.outputTokens, -1)
  if (miss < 0 || out < 0) return null
  return {
    miss,
    hit: number(value.cacheReadTokens, 0),
    write: number(value.cacheWriteTokens, 0),
    out,
    reasoning: number(value.reasoningTokens, 0),
  }
}

function usageFromStream(stream) {
  if (!Array.isArray(stream)) return null
  for (let index = stream.length - 1; index >= 0; index -= 1) {
    const record = stream[index]
    if (record?.type === 'chunk' && record.chunk?.type === 'usage') return usageFrom(record.chunk.usage)
  }
  return null
}

function routeOf(event, state) {
  const message = event?.data?.message
  const source = message?.source
  if (source !== null && typeof source === 'object' && typeof source.provider === 'string' && typeof source.model === 'string') {
    return { provider: source.provider, model: source.model }
  }
  return state.route ?? null
}

function atOf(event, state, turn, step) {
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

function zeroMicros() {
  return { cny: 0, usd: 0 }
}

function addMicros(target, quote) {
  if (!quote?.priced) return
  target.cny += quote.cny
  target.usd += quote.usd
}

function amountOut(micros) {
  return { cny: micros.cny / 1_000_000, usd: micros.usd / 1_000_000 }
}

function emptyBucket() {
  return { miss: 0, hit: 0, write: 0, out: 0, reasoning: 0 }
}

function emptyParts() {
  return { miss: 0, hit: 0, write: 0, out: 0 }
}

/** Convert a micro-CNY micro-bucket map into display units. */
function partsOut(parts) {
  return {
    miss: parts.miss / 1_000_000,
    hit: parts.hit / 1_000_000,
    write: parts.write / 1_000_000,
    out: parts.out / 1_000_000,
  }
}

function addParts(target, source) {
  if (source === null || source === undefined) return
  target.miss += source.miss
  target.hit += source.hit
  target.write += source.write
  target.out += source.out
}

function addTokens(bucket, tokens) {
  if (tokens === null) return
  bucket.miss += tokens.miss
  bucket.hit += tokens.hit
  bucket.write += tokens.write
  bucket.out += tokens.out
  bucket.reasoning += tokens.reasoning
}

/**
 * Price one attempt list and fold it into a turn summary.
 * @param {object} state projection state
 * @param {Array} attempts
 * @param {object} context
 */
function priceAttempts(attempts, { pricing, costConfig }) {
  const result = {
    micros: zeroMicros(),
    selfMicros: zeroMicros(),
    subMicros: zeroMicros(),
    maintenanceMicros: zeroMicros(),
    bucket: { cny: emptyBucket(), usd: emptyBucket() },
    tokens: emptyBucket(),
    bucketCost: { cny: emptyParts(), usd: emptyParts() },
    partsPriced: 0,
    requests: 0,
    incomplete: 0,
    unpriced: 0,
    estimated: 0,
    converted: { cny: false, usd: false },
    peak: { requests: 0, cny: 0, usd: 0 },
    offpeak: { requests: 0, cny: 0, usd: 0 },
    calendarMissing: false,
  }
  for (const attempt of attempts) {
    const scope = attempt.scope === 'sub' ? 'sub' : 'self'
    result.requests += 1
    if (attempt.tokens === null || attempt.tokens === undefined) {
      result.incomplete += 1
      continue
    }
    addTokens(result.tokens, attempt.tokens)
    const date = localParts(attempt.at, costConfig.timezone).date
    const rule = pricing.resolveRule(attempt.provider, attempt.model, date)
    const fx = pricing.fxAt(date)
    const quote = quoteAttempt({
      tokens: attempt.tokens,
      rule,
      at: attempt.at,
      calendar: pricing.calendar,
      defaults: { timezone: costConfig.timezone, workdayRule: costConfig.workdayRule },
      fx,
      fxPolicy: costConfig.fxPolicy,
    })
    addTokens(result.bucket.cny, attempt.tokens)
    addTokens(result.bucket.usd, attempt.tokens)
    if (!quote?.priced) {
      result.unpriced += 1
      continue
    }
    addMicros(result.micros, quote)
    addMicros(scope === 'sub' ? result.subMicros : result.selfMicros, quote)
    const cnyParts = quote.parts?.cny
    const usdParts = quote.parts?.usd
    if (cnyParts !== null && cnyParts !== undefined) addParts(result.bucketCost.cny, cnyParts)
    if (usdParts !== null && usdParts !== undefined) addParts(result.bucketCost.usd, usdParts)
    if (cnyParts !== null && cnyParts !== undefined && usdParts !== null && usdParts !== undefined) result.partsPriced += 1
    if (quote.converted.cny) result.converted.cny = true
    if (quote.converted.usd) result.converted.usd = true
    if (quote.calendarMissing) result.calendarMissing = true
    if (quote.period === 'peak') {
      result.peak.requests += 1
      result.peak.cny += quote.cny
      result.peak.usd += quote.usd
    } else if (quote.period === 'offpeak') {
      result.offpeak.requests += 1
      result.offpeak.cny += quote.cny
      result.offpeak.usd += quote.usd
    }
  }
  return result
}

function turnSummary(turn, context, extraAttempts = []) {
  const attempts = [...turn.attempts.map((attempt) => ({ ...attempt, scope: 'self' })), ...extraAttempts]
  const priced = priceAttempts(attempts, context)
  return {
    turn: turn.turn,
    ...(typeof turn.messageId === 'string' && turn.messageId !== '' ? { messageId: turn.messageId } : {}),
    ...(turn.endedAt === null ? {} : { endedAt: turn.endedAt, reason: turn.reason }),
    cost: amountOut(priced.micros),
    selfCost: amountOut(priced.selfMicros),
    subCost: amountOut(priced.subMicros),
    subagents: { count: 0, running: 0, unpriced: 0 },
    bucket: priced.bucket,
    tokens: priced.tokens,
    ...(priced.partsPriced > 0
      ? { bucketCost: { cny: partsOut(priced.bucketCost.cny), usd: partsOut(priced.bucketCost.usd) }, partsPriced: priced.partsPriced }
      : {}),
    requests: priced.requests,
    incomplete: priced.incomplete,
    unpriced: priced.unpriced,
    estimated: priced.estimated,
    converted: priced.converted,
    peak: { cny: priced.peak.cny / 1_000_000, usd: priced.peak.usd / 1_000_000, requests: priced.peak.requests },
    offpeak: { cny: priced.offpeak.cny / 1_000_000, usd: priced.offpeak.usd / 1_000_000, requests: priced.offpeak.requests },
    calendarMissing: priced.calendarMissing,
    _micros: priced.micros,
    _selfMicros: priced.selfMicros,
    _subMicros: priced.subMicros,
  }
}

function wireTurn(summary) {
  const { _micros, _selfMicros, _subMicros, ...rest } = summary
  return rest
}

function costByTurnEntry(summary) {
  return {
    cny: summary.cost.cny,
    usd: summary.cost.usd,
    self: summary.selfCost,
    sub: summary.subCost,
    unpriced: summary.unpriced,
    estimated: summary.estimated,
  }
}

function emptySubagentFacts(coverage = 'none') {
  return { children: [], byTurn: {}, unattributed: [], maintenance: [], running: 0, external: 0, coverage, ledgerRevision: 'none' }
}

/**
 * Collect descendants' own facts through the host provider. The provider is
 * synchronous by contract: live children are read with `readerFor`, ended ones
 * from the ledger. A missing child is marked partial, never invented.
 */
function collectSubagentFacts(state, context) {
  const { costConfig, subagents } = context
  if (costConfig.subagents === 'self-only' || subagents === undefined || subagents === null) {
    return emptySubagentFacts(costConfig.subagents === 'self-only' ? 'none' : 'partial')
  }
  let collected
  try {
    collected = subagents.collect(state.sessionId)
  } catch {
    return emptySubagentFacts('partial')
  }
  if (collected === null || typeof collected !== 'object') return emptySubagentFacts('partial')
  const byTurn = {}
  const unattributed = []
  const maintenance = []
  const children = []
  let running = 0
  let external = 0
  for (const child of Array.isArray(collected.children) ? collected.children : []) {
    if (child === null || typeof child !== 'object') continue
    const facts = child.facts
    if (facts === null || facts === undefined) {
      if (child.external === true) external += 1
      continue
    }
    if (child.running === true) running += 1
    const createdTurn = Number.isSafeInteger(child.createdTurn) ? child.createdTurn : null
    const attempts = []
    for (const turn of Array.isArray(facts.turns) ? facts.turns : []) {
      for (const attempt of Array.isArray(turn.attempts) ? turn.attempts : []) {
        attempts.push({ ...attempt, scope: 'sub', childSessionId: child.sessionId })
      }
    }
    for (const attempt of attempts) {
      if (createdTurn === null) unattributed.push(attempt)
      else {
        if (!Array.isArray(byTurn[createdTurn])) byTurn[createdTurn] = []
        byTurn[createdTurn].push(attempt)
      }
    }
    for (const entry of Array.isArray(facts.maintenance) ? facts.maintenance : []) maintenance.push({ ...entry, scope: 'sub' })
    children.push({
      sessionId: child.sessionId,
      name: child.name ?? child.sessionId,
      depth: child.depth ?? 1,
      createdTurn,
      status: child.running === true ? 'running' : 'settled',
      external: child.external === true,
      facts,
    })
  }
  return {
    children,
    byTurn,
    unattributed,
    maintenance,
    running,
    external,
    coverage: collected.coverage === 'full' ? 'full' : 'partial',
    ledgerRevision: typeof collected.ledgerRevision === 'string' ? collected.ledgerRevision : 'none',
  }
}

function priceSubagentChildren(children, context) {
  return children.map((child) => {
    const facts = child.facts
    if (facts === null || facts === undefined) return { ...child, cost: { cny: 0, usd: 0 }, unpriced: 0 }
    const attempts = []
    for (const turn of Array.isArray(facts.turns) ? facts.turns : []) {
      for (const attempt of Array.isArray(turn.attempts) ? turn.attempts : []) attempts.push({ ...attempt, scope: 'sub' })
    }
    const priced = priceAttempts(attempts, context)
    return { ...child, cost: amountOut(priced.micros), unpriced: priced.unpriced }
  })
}

function allAttempts(state, subFacts) {
  const attempts = []
  for (const turn of state.turns) {
    for (const attempt of Array.isArray(turn.attempts) ? turn.attempts : []) attempts.push({ ...attempt, scope: 'self' })
  }
  for (const list of Object.values(subFacts.byTurn)) attempts.push(...list)
  attempts.push(...subFacts.unattributed)
  return attempts
}

function buildView(state, context) {
  const { pricing, costConfig } = context
  const subFacts = collectSubagentFacts(state, context)
  const children = priceSubagentChildren(subFacts.children, context)
  const ended = state.turns.filter((turn) => turn.endedAt !== null)
  const summaries = ended.map((turn) => turnSummary(turn, context, subFacts.byTurn[turn.turn] ?? []))
  const allSummaries = state.turns.map((turn) => turnSummary(turn, context, subFacts.byTurn[turn.turn] ?? []))
  const max = Math.max(1, Math.min(2000, Math.floor(costConfig.maxWireTurns) || 200))
  const turns = summaries.slice(-max).map(wireTurn)
  const costByTurn = {}
  for (const summary of allSummaries) costByTurn[summary.turn] = costByTurnEntry(summary)

  const totalMicros = zeroMicros()
  const selfMicros = zeroMicros()
  const subMicros = zeroMicros()
  const maintenanceMicros = zeroMicros()
  const bucket = { cny: emptyBucket(), usd: emptyBucket() }
  const tokens = emptyBucket()
  let requests = 0
  let incomplete = 0
  let unpriced = 0
  let estimatedTurns = 0
  let peakRequests = 0
  let offpeakRequests = 0
  let peakCny = 0
  let peakUsd = 0
  let offpeakCny = 0
  let offpeakUsd = 0
  const byModel = {}
  const bucketCostTotals = { cny: emptyParts(), usd: emptyParts() }
  let partsPricedTotals = 0
  const unpricedModels = new Set()
  let subRequests = 0
  let subUnpriced = 0
  let subTokens = emptyBucket()

  for (const summary of allSummaries) {
    totalMicros.cny += summary._micros.cny
    totalMicros.usd += summary._micros.usd
    selfMicros.cny += summary._selfMicros?.cny ?? summary._micros.cny
    selfMicros.usd += summary._selfMicros?.usd ?? summary._micros.usd
    subMicros.cny += summary._subMicros?.cny ?? 0
    subMicros.usd += summary._subMicros?.usd ?? 0
    requests += summary.requests
    incomplete += summary.incomplete
    unpriced += summary.unpriced
    if (summary.estimated > 0) estimatedTurns += 1
    peakRequests += summary.peak.requests
    offpeakRequests += summary.offpeak.requests
    peakCny += summary.peak.cny
    peakUsd += summary.peak.usd
    offpeakCny += summary.offpeak.cny
    offpeakUsd += summary.offpeak.usd
    for (const key of ['cny', 'usd']) {
      bucket[key].miss += summary.bucket[key].miss
      bucket[key].hit += summary.bucket[key].hit
      bucket[key].write += summary.bucket[key].write
      bucket[key].out += summary.bucket[key].out
      bucket[key].reasoning += summary.bucket[key].reasoning
    }
    tokens.miss += summary.tokens.miss
    tokens.hit += summary.tokens.hit
    tokens.write += summary.tokens.write
    tokens.out += summary.tokens.out
    tokens.reasoning += summary.tokens.reasoning
    if (summary.bucketCost !== undefined) {
      for (const currency of ['cny', 'usd']) {
        const parts = summary.bucketCost[currency]
        for (const key of ['miss', 'hit', 'write', 'out']) bucketCostTotals[currency][key] += parts[key]
      }
      partsPricedTotals += summary.partsPriced ?? 0
    }
  }
  tokens.miss += subTokens.miss
  tokens.hit += subTokens.hit
  tokens.write += subTokens.write
  tokens.out += subTokens.out
  tokens.reasoning += subTokens.reasoning

  // Child attempts that cannot be attributed to a parent turn still count in
  // the session total and `subCost`; they never enter a turn row.
  const unattributedPriced = priceAttempts(subFacts.unattributed, context)
  totalMicros.cny += unattributedPriced.micros.cny
  totalMicros.usd += unattributedPriced.micros.usd
  subMicros.cny += unattributedPriced.micros.cny
  subMicros.usd += unattributedPriced.micros.usd
  addParts(bucketCostTotals.cny, partsOut(unattributedPriced.bucketCost.cny))
  addParts(bucketCostTotals.usd, partsOut(unattributedPriced.bucketCost.usd))
  partsPricedTotals += unattributedPriced.partsPriced
  requests += unattributedPriced.requests
  subRequests += unattributedPriced.requests
  unpriced += unattributedPriced.unpriced
  subUnpriced += unattributedPriced.unpriced
  subTokens.miss += unattributedPriced.tokens.miss
  subTokens.hit += unattributedPriced.tokens.hit
  subTokens.write += unattributedPriced.tokens.write
  subTokens.out += unattributedPriced.tokens.out
  subTokens.reasoning += unattributedPriced.tokens.reasoning

  if (costConfig.includeMaintenance !== false) {
    for (const entry of [...state.maintenance, ...subFacts.maintenance]) {
      const priced = priceAttempts([{ ...entry, tokens: entry.tokens }], context)
      maintenanceMicros.cny += priced.micros.cny
      maintenanceMicros.usd += priced.micros.usd
      totalMicros.cny += priced.micros.cny
      totalMicros.usd += priced.micros.usd
      addParts(bucketCostTotals.cny, partsOut(priced.bucketCost.cny))
      addParts(bucketCostTotals.usd, partsOut(priced.bucketCost.usd))
      partsPricedTotals += priced.partsPriced
      requests += priced.requests
      incomplete += priced.incomplete
      unpriced += priced.unpriced
      if (priced.unpriced > 0 && entry.model !== null) unpricedModels.add(`${entry.provider ?? '*'}/${entry.model}`)
      tokens.miss += priced.tokens.miss
      tokens.hit += priced.tokens.hit
      tokens.write += priced.tokens.write
      tokens.out += priced.tokens.out
      tokens.reasoning += priced.tokens.reasoning
    }
  }

  const byModelAttempts = allAttempts(state, subFacts)
  for (const attempt of byModelAttempts) {
    if (attempt.provider === null || attempt.model === null) continue
    const key = `${attempt.provider}/${attempt.model}`
    const entry = byModel[key] ?? { requests: 0, tokens: emptyBucket(), cost: { cny: 0, usd: 0 }, selfCost: { cny: 0, usd: 0 }, subCost: { cny: 0, usd: 0 }, priced: true }
    entry.requests += 1
    if (attempt.tokens === null) entry.priced = false
    else addTokens(entry.tokens, attempt.tokens)
    byModel[key] = entry
  }
  // Fill each model's monetary amount from the same quote pass: cheap enough for
  // the typical session and keeps the summary consistent with the turn rows.
  for (const [key, entry] of Object.entries(byModel)) {
    const [provider, ...rest] = key.split('/')
    const model = rest.join('/')
    const micros = zeroMicros()
    const selfMicrosModel = zeroMicros()
    const subMicrosModel = zeroMicros()
    for (const attempt of byModelAttempts) {
      if (attempt.provider !== provider || attempt.model !== model || attempt.tokens === null) continue
      const date = localParts(attempt.at, costConfig.timezone).date
      const rule = pricing.resolveRule(provider, model, date)
      const quote = quoteAttempt({
        tokens: attempt.tokens, rule, at: attempt.at, calendar: pricing.calendar,
        defaults: { timezone: costConfig.timezone, workdayRule: costConfig.workdayRule },
        fx: pricing.fxAt(date), fxPolicy: costConfig.fxPolicy,
      })
      if (!quote?.priced) continue
      addMicros(micros, quote)
      addMicros(attempt.scope === 'sub' ? subMicrosModel : selfMicrosModel, quote)
    }
    entry.cost = { cny: micros.cny / 1_000_000, usd: micros.usd / 1_000_000 }
    entry.selfCost = { cny: selfMicrosModel.cny / 1_000_000, usd: selfMicrosModel.usd / 1_000_000 }
    entry.subCost = { cny: subMicrosModel.cny / 1_000_000, usd: subMicrosModel.usd / 1_000_000 }
  }

  const unpricedList = []
  for (const attempt of byModelAttempts) {
    if (attempt.tokens === null || attempt.provider === null || attempt.model === null) continue
    const date = localParts(attempt.at, costConfig.timezone).date
    if (pricing.resolveRule(attempt.provider, attempt.model, date) === null) unpricedModels.add(`${attempt.provider}/${attempt.model}`)
  }
  unpricedList.push(...unpricedModels)

  const currentTurn = state.open?.turn ?? null
  let running = null
  if (currentTurn !== null && costConfig.showRunningCost !== false) {
    const turn = state.turns.find((entry) => entry.turn === currentTurn)
    if (turn !== undefined) {
      const summary = turnSummary(turn, context, subFacts.byTurn[currentTurn] ?? [])
      running = {
        turn: summary.turn,
        cost: summary.cost,
        selfCost: summary.selfCost,
        subCost: summary.subCost,
        subagents: { running: 0 },
        tokens: summary.tokens,
        requests: summary.requests,
        unpriced: summary.unpriced,
        estimated: summary.estimated,
      }
    }
  }

  const fx = pricing.fxAt(localParts(Date.now(), costConfig.timezone).date) ?? pricing.fxAt(new Date().toISOString().slice(0, 10))
  const cacheHitRate = tokens.miss + tokens.hit + tokens.write > 0
    ? tokens.hit / (tokens.miss + tokens.hit + tokens.write)
    : null
  const status = pricing.status()

  return {
    version: 3,
    turns,
    costByTurn,
    running,
    totals: {
      cost: amountOut(totalMicros),
      selfCost: amountOut(selfMicros),
      subCost: amountOut(subMicros),
      subagents: {
        sessions: children.length,
        running: subFacts.running,
        unpriced: subUnpriced,
        external: subFacts.external,
        unattributed: amountOut(unattributedPriced.micros),
        archived: 0,
        children: children.slice(0, Math.max(0, Math.floor(costConfig.maxWireChildren) || 200)).map((child) => ({
          sessionId: child.sessionId,
          name: child.name,
          depth: child.depth,
          createdTurn: child.createdTurn,
          status: child.status,
          external: child.external,
          cost: child.cost,
          unpriced: child.unpriced,
        })),
      },
      bucket,
      tokens,
      ...(partsPricedTotals > 0
        ? { bucketCost: bucketCostTotals, partsPriced: partsPricedTotals }
        : {}),
      turns: allSummaries.length,
      requests,
      incomplete,
      estimatedTurns,
      peak: { requests: peakRequests, cny: peakCny, usd: peakUsd },
      offpeak: { requests: offpeakRequests, cny: offpeakCny, usd: offpeakUsd },
      maintenance: amountOut(maintenanceMicros),
      byModel,
      unpriced: { requests: unpriced, models: unpricedList },
      cacheHitRate,
    },
    meta: {
      priceRevision: status.revision,
      ledgerRevision: subFacts.ledgerRevision,
      subagentCoverage: subFacts.coverage,
      priceVersions: status.priceVersions,
      fx: status.fx,
      calendar: { years: status.calendar.years, updatedAt: null },
      workdayRule: costConfig.workdayRule,
      timezone: costConfig.timezone,
      modelRules: pricing.modelRules(),
      stale: status.stale,
      estimatedTurns,
    },
  }
}


/**
 * Build the per-turn detail payload for the host detail route.
 * @param {object} state projection state
 * @param {object} context { pricing, costConfig }
 * @param {number} turnNumber
 * @param {'tree'|'self'} scope
 */
export function buildCostDetail(state, context, turnNumber, scope = 'tree') {
  const { pricing, costConfig } = context
  const turn = state.turns.find((entry) => entry.turn === turnNumber)
  if (turn === undefined) return null
  const subFacts = scope === 'self' ? emptySubagentFacts('none') : collectSubagentFacts(state, context)
  const summary = turnSummary(turn, context, subFacts.byTurn[turnNumber] ?? [])
  const groups = [buildGroup(null, 'self', turn.attempts.map((attempt) => ({ ...attempt, scope: 'self' })), context)]
  const children = []
  for (const child of subFacts.children) {
    if (child.createdTurn !== turnNumber) continue
    const facts = child.facts
    const attempts = []
    if (facts !== null && facts !== undefined) {
      for (const childTurn of Array.isArray(facts.turns) ? facts.turns : []) {
        for (const attempt of Array.isArray(childTurn.attempts) ? childTurn.attempts : []) {
          attempts.push({ ...attempt, scope: 'sub', childSessionId: child.sessionId })
        }
      }
    }
    if (attempts.length > 0) groups.push(buildGroup(child.sessionId, 'subagent', attempts, context, child.name, child.depth))
    children.push({
      sessionId: child.sessionId,
      name: child.name,
      depth: child.depth,
      createdTurn: child.createdTurn,
      status: child.status,
      external: child.external,
    })
  }
  return {
    turn: turnNumber,
    scope: scope === 'self' ? 'self' : 'tree',
    summary: wireTurn(summary),
    groups,
    children,
    rules: {
      modelRules: pricing.modelRules(),
      workdayRule: costConfig.workdayRule,
      timezone: costConfig.timezone,
      fxPolicy: costConfig.fxPolicy,
    },
    meta: {
      priceRevision: pricing.status().revision,
      ledgerRevision: subFacts.ledgerRevision,
    },
  }
}

function buildGroup(sessionId, role, attempts, context, name = null, depth = 0) {
  const { pricing, costConfig } = context
  const requests = []
  let costMicros = { cny: 0, usd: 0 }
  let unpriced = 0
  let estimated = 0
  for (const attempt of attempts) {
    const date = localParts(attempt.at, costConfig.timezone).date
    const rule = attempt.tokens === null ? null : pricing.resolveRule(attempt.provider, attempt.model, date)
    const quote = attempt.tokens === null ? null : quoteAttempt({
      tokens: attempt.tokens,
      rule,
      at: attempt.at,
      calendar: pricing.calendar,
      defaults: { timezone: costConfig.timezone, workdayRule: costConfig.workdayRule },
      fx: pricing.fxAt(date),
      fxPolicy: costConfig.fxPolicy,
    })
    if (quote?.priced) {
      costMicros.cny += quote.cny
      costMicros.usd += quote.usd
    } else {
      unpriced += 1
    }
    requests.push({
      at: attempt.at,
      atSource: attempt.atSource,
      provider: attempt.provider,
      model: attempt.model,
      period: quote?.period ?? 'flat',
      tokens: attempt.tokens,
      unit: quote?.unit ?? null,
      cost: quote?.priced ? { cny: quote.cny / 1_000_000, usd: quote.usd / 1_000_000 } : null,
      converted: quote?.converted ?? { cny: false, usd: false },
      priced: quote?.priced === true,
      pricing: quote === null ? null : {
        version: null,
        fxDate: pricing.fxAt(date)?.date ?? null,
        estimated: false,
        source: rule?.source ?? null,
      },
    })
  }
  return {
    sessionId,
    sessionName: role === 'self' ? null : (name ?? sessionId),
    depth,
    role,
    cost: { cny: costMicros.cny / 1_000_000, usd: costMicros.usd / 1_000_000 },
    unpriced,
    estimated,
    attempts: requests,
  }
}
