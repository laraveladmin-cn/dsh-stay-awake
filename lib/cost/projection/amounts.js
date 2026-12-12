/**
 * Micro-money and token-bucket arithmetic for the cost projection.
 *
 * Every money figure inside the projection is an integer number of millionths
 * of a currency unit ("micros"): adding integers cannot accumulate float noise,
 * and the conversion happens once, at the wire boundary.
 *
 * Extracted from `detail.js` when the xdpool work pushed that file towards the
 * 800-line budget; the functions are pure and have no dependencies.
 *
 * @module lib/cost/projection/amounts
 */

/** Round to six decimals without carrying float noise onto the wire. */
export function round6(value) {
  return Math.round(value * 1_000_000) / 1_000_000
}

/** A zeroed micro-money pair. */
export function zeroMicros() {
  return { cny: 0, usd: 0 }
}

/** Add a quote's money into a micro accumulator (unpriced quotes contribute 0). */
export function addMicros(target, quote) {
  if (!quote?.priced) return
  target.cny += quote.cny
  target.usd += quote.usd
}

/** Micro-money → display units. */
export function amountOut(micros) {
  return { cny: micros.cny / 1_000_000, usd: micros.usd / 1_000_000 }
}

/** A zeroed token bucket. */
export function emptyBucket() {
  return { miss: 0, hit: 0, write: 0, out: 0, reasoning: 0 }
}

/** A zeroed money-part bucket (no `reasoning`: it bills as output). */
export function emptyParts() {
  return { miss: 0, hit: 0, write: 0, out: 0 }
}

/** Convert a micro-CNY part map into display units. */
export function partsOut(parts) {
  return {
    miss: parts.miss / 1_000_000,
    hit: parts.hit / 1_000_000,
    write: parts.write / 1_000_000,
    out: parts.out / 1_000_000,
  }
}

/** Accumulate one part map into another. */
export function addParts(target, source) {
  if (source === null || source === undefined) return
  target.miss += source.miss
  target.hit += source.hit
  target.write += source.write
  target.out += source.out
}

/** Accumulate one token bucket into another. */
export function addTokens(bucket, tokens) {
  if (tokens === null) return
  bucket.miss += tokens.miss
  bucket.hit += tokens.hit
  bucket.write += tokens.write
  bucket.out += tokens.out
  bucket.reasoning += tokens.reasoning
}
