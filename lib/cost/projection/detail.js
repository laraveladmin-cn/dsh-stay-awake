/**
 * Read-side pricing for the stay-awake cost projection.
 *
 * Turns stored attempt facts into per-turn/session totals, subagent rollups and
 * the detail document consumed by the web client.
 */

import { localParts } from '../calendar.js'
import { quoteAttempt, quoteCredits } from '../pricing.js'
import { isRoutingPreset } from '../xdpool.js'
import { addMicros, addParts, addTokens, amountOut, emptyBucket, emptyParts, partsOut, round6, zeroMicros } from './amounts.js'
import { creditPricingModel, describeRoute, foldContext, foldUnits, giftVerdict, pointsView, withSplitAmounts, xdpoolView } from './units.js'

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
    // Split by BILLING KIND, not by scope: a session can mix credit lanes and
    // direct-API lanes, and the two must stay separable so the client can show
    // "credits" and "money" without the credit equivalent leaking into the
    // money figure (which would count it twice).
    creditMicros: zeroMicros(),
    moneyMicros: zeroMicros(),
    bucket: { cny: emptyBucket(), usd: emptyBucket() },
    tokens: emptyBucket(),
    bucketCost: { cny: emptyParts(), usd: emptyParts() },
    partsPriced: 0,
    requests: 0,
    incomplete: 0,
    unpriced: 0,
    free: 0,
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
    const fx = pricing.fxAt(date)
    // An xdpool lane bills in credits, not money: there is no price rule to
    // match, so quoting it through `quoteAttempt` would always land on
    // "unpriced" and the amounts would read 0. Price it on the credit branch
    // instead and fold the CNY equivalent into the same money totals, so every
    // downstream consumer (turn footer, dock, panel) keeps working unchanged.
    const isCredits = pricing.isXdpoolProvider(attempt.provider) === true
    // A routing preset (`auto`, `fast-model`, …) is a picker row, not a model:
    // its coefficient lives on whichever model the gateway actually chose,
    // which the host reports as `servedModel`. Try the preset id first (it may
    // have been calibrated on its own), then fall back to the served model.
    const creditModel = creditPricingModel(attempt.model, attempt.servedModel)
    const quote = isCredits
      ? quoteCredits({
        tokens: attempt.tokens,
        model: creditModel,
        k: pricing.calibrationFor(creditModel),
        cnyPerCredit: pricing.cnyPerCredit() ?? 0,
        fx,
      })
      : quoteAttempt({
        tokens: attempt.tokens,
        rule: pricing.resolveRule(attempt.provider, attempt.model, date),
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
    // Priced at zero (free tier / subscription): neither an amount nor an unknown.
    if (quote.free === true) {
      result.free += 1
      continue
    }
    addMicros(result.micros, quote)
    addMicros(isCredits ? result.creditMicros : result.moneyMicros, quote)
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
  // Per-turn credit facts. The client's `costAmountNodes` reads `points` and
  // `gift` off the SUMMARY, so both have to live here — a credit figure kept
  // only on the session-level `unitMix` never reaches a turn footer.
  const points = foldUnits(attempts, foldContext(context.pricing))
  // The gift flag only means anything on a turn that actually spent credits:
  // a money-only turn paid real money, so it must never read as 免.
  const gift = points.points.requests > 0 ? giftVerdict(context.pricing) : false
  return {
    turn: turn.turn,
    ...(typeof turn.messageId === 'string' && turn.messageId !== '' ? { messageId: turn.messageId } : {}),
    ...(turn.endedAt === null ? {} : { endedAt: turn.endedAt, reason: turn.reason }),
    cost: amountOut(priced.micros),
    selfCost: amountOut(priced.selfMicros),
    subCost: amountOut(priced.subMicros),
    subagents: { count: 0, running: 0, unpriced: 0 },
    // Unit bookkeeping (§3.8): a turn has ONE unit by construction (a request
    // cannot switch provider mid-turn), but the shape mirrors the session mix
    // so the same client renderer serves both.
    points: pointsView(points.points, context.pricing),
    // The money request count is what suppresses 免 on a turn that also paid
    // real money (§3.7.3 rule 2). Without it a mixed turn looked all-gift.
    // `cny`/`usd` here are the DIRECT-API spend only — the credit equivalent
    // lives in `points` and must never be added into this row.
    money: {
      requests: points.money.requests,
      cny: round6(priced.moneyMicros.cny / 1_000_000),
      usd: round6(priced.moneyMicros.usd / 1_000_000),
    },
    unit: points.display === 'mixed' ? 'mixed' : points.points.requests > 0 ? 'points' : 'money',
    gift,
    bucket: priced.bucket,
    tokens: priced.tokens,
    ...(priced.partsPriced > 0
      ? { bucketCost: { cny: partsOut(priced.bucketCost.cny), usd: partsOut(priced.bucketCost.usd) }, partsPriced: priced.partsPriced }
      : {}),
    requests: priced.requests,
    incomplete: priced.incomplete,
    unpriced: priced.unpriced,
    free: priced.free,
    estimated: priced.estimated,
    converted: priced.converted,
    peak: { cny: priced.peak.cny / 1_000_000, usd: priced.peak.usd / 1_000_000, requests: priced.peak.requests },
    offpeak: { cny: priced.offpeak.cny / 1_000_000, usd: priced.offpeak.usd / 1_000_000, requests: priced.offpeak.requests },
    calendarMissing: priced.calendarMissing,
    _micros: priced.micros,
    _selfMicros: priced.selfMicros,
    _subMicros: priced.subMicros,
    _creditMicros: priced.creditMicros,
    _moneyMicros: priced.moneyMicros,
  }
}

function wireTurn(summary) {
  const { _micros, _selfMicros, _subMicros, _creditMicros, _moneyMicros, ...rest } = summary
  return rest
}

function costByTurnEntry(summary) {
  return {
    cny: summary.cost.cny,
    usd: summary.cost.usd,
    self: summary.selfCost,
    sub: summary.subCost,
    // The client needs the request counters to tell a real 0 amount from a
    // turn with no billed request at all (a manually stopped turn never gets
    // usage from the host). Older clients ignore the extra fields.
    requests: summary.requests,
    incomplete: summary.incomplete,
    unpriced: summary.unpriced,
    free: summary.free,
    estimated: summary.estimated,
    // The compact path must carry credits too, or a turn the client resolves
    // through `costByTurn` would show money only.
    points: summary.points,
    money: summary.money,
    gift: summary.gift,
    unit: summary.unit,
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

export function buildView(state, context) {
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
  // Per-billing-kind totals for `unitMix`: credits converted at the plan rate,
  // and the direct-API money. Keeping them apart is what lets the client show
  // "credits + money" without counting the credit equivalent twice.
  const creditMicros = zeroMicros()
  const moneyMicros = zeroMicros()
  const selfMicros = zeroMicros()
  const subMicros = zeroMicros()
  const maintenanceMicros = zeroMicros()
  const bucket = { cny: emptyBucket(), usd: emptyBucket() }
  const tokens = emptyBucket()
  let requests = 0
  let incomplete = 0
  let unpriced = 0
  let free = 0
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
    creditMicros.cny += summary._creditMicros?.cny ?? 0
    creditMicros.usd += summary._creditMicros?.usd ?? 0
    moneyMicros.cny += summary._moneyMicros?.cny ?? 0
    moneyMicros.usd += summary._moneyMicros?.usd ?? 0
    selfMicros.cny += summary._selfMicros?.cny ?? summary._micros.cny
    selfMicros.usd += summary._selfMicros?.usd ?? summary._micros.usd
    subMicros.cny += summary._subMicros?.cny ?? 0
    subMicros.usd += summary._subMicros?.usd ?? 0
    requests += summary.requests
    incomplete += summary.incomplete
    unpriced += summary.unpriced
    free += summary.free ?? 0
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
  creditMicros.cny += unattributedPriced.creditMicros.cny
  creditMicros.usd += unattributedPriced.creditMicros.usd
  moneyMicros.cny += unattributedPriced.moneyMicros.cny
  moneyMicros.usd += unattributedPriced.moneyMicros.usd
  subMicros.cny += unattributedPriced.micros.cny
  subMicros.usd += unattributedPriced.micros.usd
  addParts(bucketCostTotals.cny, partsOut(unattributedPriced.bucketCost.cny))
  addParts(bucketCostTotals.usd, partsOut(unattributedPriced.bucketCost.usd))
  partsPricedTotals += unattributedPriced.partsPriced
  requests += unattributedPriced.requests
  subRequests += unattributedPriced.requests
  unpriced += unattributedPriced.unpriced
  free += unattributedPriced.free ?? 0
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
      creditMicros.cny += priced.creditMicros.cny
      creditMicros.usd += priced.creditMicros.usd
      moneyMicros.cny += priced.moneyMicros.cny
      moneyMicros.usd += priced.moneyMicros.usd
      addParts(bucketCostTotals.cny, partsOut(priced.bucketCost.cny))
      addParts(bucketCostTotals.usd, partsOut(priced.bucketCost.usd))
      partsPricedTotals += priced.partsPriced
      requests += priced.requests
      incomplete += priced.incomplete
      unpriced += priced.unpriced
      free += priced.free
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
    const entry = byModel[key] ?? { requests: 0, free: 0, tokens: emptyBucket(), cost: { cny: 0, usd: 0 }, selfCost: { cny: 0, usd: 0 }, subCost: { cny: 0, usd: 0 }, priced: true }
    entry.requests += 1
    if (attempt.tokens === null) entry.priced = false
    else addTokens(entry.tokens, attempt.tokens)
    byModel[key] = entry
  }
  // Fill each model's monetary amount from the same quote pass: cheap enough for
  // the typical session and keeps the summary consistent with the turn rows.
  // byModel amounts: xdpool lanes price in credits, money lanes by their rule.
  for (const [key, entry] of Object.entries(byModel)) {
    const [provider, ...rest] = key.split('/')
    const model = rest.join('/')
    const micros = zeroMicros()
    const selfMicrosModel = zeroMicros()
    const subMicrosModel = zeroMicros()
    let creditTotal = 0
    let creditKnown = 0
    let creditUnpriced = 0
    let creditFree = 0
    for (const attempt of byModelAttempts) {
      if (attempt.provider !== provider || attempt.model !== model || attempt.tokens === null) continue
      const date = localParts(attempt.at, costConfig.timezone).date
      if (pricing.isXdpoolProvider(provider) === true) {
        // The credit branch, with the SAME preset→servedModel resolution the
        // money totals use, so a byModel row and its turns never disagree.
        const pricedModel = creditPricingModel(attempt.model, attempt.servedModel)
        const quote = quoteCredits({
          tokens: attempt.tokens,
          model: pricedModel,
          k: pricing.calibrationFor(pricedModel),
          cnyPerCredit: pricing.cnyPerCredit() ?? 0,
          fx: pricing.fxAt(date),
        })
        if (quote.free === true) creditFree += 1
        else if (typeof quote.credits === 'number') {
          creditTotal += quote.credits
          creditKnown += 1
        } else creditUnpriced += 1
        if (!quote.priced) continue
        addMicros(micros, quote)
        addMicros(attempt.scope === 'sub' ? subMicrosModel : selfMicrosModel, quote)
        continue
      }
      const rule = pricing.resolveRule(provider, model, date)
      const quote = quoteAttempt({
        tokens: attempt.tokens, rule, at: attempt.at, calendar: pricing.calendar,
        defaults: { timezone: costConfig.timezone, workdayRule: costConfig.workdayRule },
        fx: pricing.fxAt(date), fxPolicy: costConfig.fxPolicy,
      })
      if (quote?.free === true) { entry.free += 1; continue }
      if (!quote?.priced) continue
      addMicros(micros, quote)
      addMicros(attempt.scope === 'sub' ? subMicrosModel : selfMicrosModel, quote)
    }
    entry.cost = { cny: micros.cny / 1_000_000, usd: micros.usd / 1_000_000 }
    entry.selfCost = { cny: selfMicrosModel.cny / 1_000_000, usd: selfMicrosModel.usd / 1_000_000 }
    entry.subCost = { cny: subMicrosModel.cny / 1_000_000, usd: subMicrosModel.usd / 1_000_000 }
    // Each byModel row carries its own unit and, for credit lanes, the credit
    // figure. The panel lists units side by side and never adds across them.
    if (pricing.isXdpoolProvider(provider) === true) {
      entry.unit = 'points'
      entry.points = {
        total: Math.round(creditTotal * 1_000_000) / 1_000_000,
        requests: creditKnown + creditUnpriced + creditFree,
        unpriced: creditUnpriced,
        free: creditFree,
      }
      entry.gift = giftVerdict(pricing)
    } else {
      entry.unit = 'money'
    }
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
        free: summary.free,
        estimated: summary.estimated,
        points: summary.points,
        gift: summary.gift,
        unit: summary.unit,
      }
    }
  }

  const fx = pricing.fxAt(localParts(Date.now(), costConfig.timezone).date) ?? pricing.fxAt(new Date().toISOString().slice(0, 10))
  const cacheHitRate = tokens.miss + tokens.hit + tokens.write > 0
    ? tokens.hit / (tokens.miss + tokens.hit + tokens.write)
    : null
  const status = pricing.status()

  return {
    version: 4,
    turns,
    costByTurn,
    // Non-gated activity flag: true while a turn is open, even when
    // showRunningCost is off. The composer amount uses this to stop its
    // end-of-turn animation as soon as the turn really ends, instead of
    // waiting for the stay-awake hold to release.
    busy: state.open !== null,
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
      free,
      cacheHitRate,
    },
    // ---- unit bookkeeping (§3.8) ----
    // Which units this session spent, and which unit the current route bills
    // in. Money and credits are never summed: they are different quantities.
    currentRoute: describeRoute(state.route, (provider) => pricing.isXdpoolProvider(provider)),
    unitMix: withSplitAmounts(
      buildUnitMix(state, subFacts, { pricing, costConfig }),
      creditMicros,
      moneyMicros,
    ),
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
      // xdpool meter facts for the panel: plan rate, calibration day, coverage
      // and the authoritative charge for comparison (§3.4.4 / A8 / A13).
      xdpool: xdpoolView(pricing),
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
  let free = 0
  let estimated = 0
  for (const attempt of attempts) {
    const date = localParts(attempt.at, costConfig.timezone).date
    // A detail row must report the unit the attempt was actually billed in:
    // xdpool lanes bill in credits, so they take `quoteCredits`, not the money
    // branch — otherwise a credit request shows up here as a bare money figure.
    const credit = attempt.tokens !== null && pricing.isXdpoolProvider(attempt.provider) === true
    const quote = attempt.tokens === null
      ? null
      : credit
        ? quoteCredits({
          tokens: attempt.tokens,
          model: creditPricingModel(attempt.model, attempt.servedModel),
          k: pricing.calibrationFor(creditPricingModel(attempt.model, attempt.servedModel)),
          cnyPerCredit: pricing.cnyPerCredit() ?? 0,
          fx: pricing.fxAt(date),
        })
        : quoteAttempt({
          tokens: attempt.tokens,
          rule: pricing.resolveRule(attempt.provider, attempt.model, date),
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
    if (quote?.free === true) free += 1
    if (quote?.estimated === true) estimated += 1
    requests.push({
      at: attempt.at,
      atSource: attempt.atSource,
      provider: attempt.provider,
      model: attempt.model,
      servedModel: attempt.servedModel ?? null,
      period: quote?.period ?? 'flat',
      tokens: attempt.tokens,
      // Unit-aware: credits carry `credits` and the calibrated k; money rows
      // keep their price `unit` table. A null `unit` means unpriced.
      unit: credit ? 'points' : quote?.unit ?? null,
      credits: credit && typeof quote?.credits === 'number' ? Math.round(quote.credits * 1_000_000) / 1_000_000 : null,
      k: credit && Number.isFinite(quote?.k) ? quote.k : null,
      estimated: quote?.estimated === true,
      gift: credit ? giftVerdict(pricing) : false,
      cost: quote?.priced ? { cny: quote.cny / 1_000_000, usd: quote.usd / 1_000_000 } : null,
      converted: quote?.converted ?? { cny: false, usd: false },
      priced: quote?.priced === true,
      free: quote?.free === true,
      pricing: quote === null ? null : {
        version: null,
        fxDate: pricing.fxAt(date)?.date ?? null,
        estimated: quote?.estimated === true,
        source: credit ? 'credit-formula' : pricing.resolveRule(attempt.provider, attempt.model, date)?.source ?? null,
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
    free,
    estimated,
    attempts: requests,
  }
}

/**
 * The session's per-unit totals for the wire.
 *
 * Walks every attempt (own + subagent) once and folds it into either the money
 * or the credit bucket. A credit attempt that has no coefficient counts as
 * `unpriced`, never as zero — "we do not know" is not "it was free".
 *
 * @param {object} state projection state
 * @param {object} subFacts collected subagent facts
 * @param {{ pricing: object, costConfig: object }} context
 */
function buildUnitMix(state, subFacts, context) {
  const { pricing } = context
  const attempts = []
  for (const turn of state.turns) {
    for (const attempt of Array.isArray(turn.attempts) ? turn.attempts : []) attempts.push(attempt)
  }
  for (const list of Object.values(subFacts.byTurn ?? {})) attempts.push(...list)
  attempts.push(...(subFacts.unattributed ?? []))

  const folded = foldUnits(attempts, foldContext(pricing))

  // The credit half carries its money equivalent so the client can render the
  // `money` display mode without re-deriving the plan rate, and the gift flag so
  // the money half can carry 免. Never sum across the two units here.
  return {
    points: pointsView(folded.points, pricing),
    money: { requests: folded.money.requests },
    display: folded.display,
    // 免 marks the MONEY half only (§3.7.3): the credits really were spent.
    gift: giftVerdict(pricing),
  }
}
