/**
 * Minimal zod-shaped schema adapter.
 *
 * The Host projection registry only calls `.parse(value)` on state/view
 * schemas. This plugin ships no runtime dependency, so a tiny validator with
 * the same single method is enough; validation is intentionally structural and
 * fail-soft (the projection's own apply builds the shape).
 */

export function passthroughSchema() {
  return {
    parse(value) {
      return value
    },
  }
}

/** Object-shape validator used for the projection state. */
export function objectSchema(check) {
  return {
    parse(value) {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        throw new TypeError('expected object')
      }
      if (typeof check === 'function' && check(value) !== true) throw new TypeError('invalid object')
      return value
    },
  }
}
