/** Integer micro-unit money helpers (1e-6 of a currency unit). */

export const MICROS = 1_000_000

/** Round a finite amount in currency units to integer micros. */
export function toMicros(amount) {
  if (!Number.isFinite(amount)) return 0
  return Math.round(amount * MICROS)
}

/** Convert integer micros between CNY and USD. `usdPerCny` is USD per CNY. */
export function convertMicros(micros, from, to, usdPerCny) {
  if (from === to) return Math.round(micros)
  if (!(typeof usdPerCny === 'number') || !Number.isFinite(usdPerCny) || usdPerCny <= 0) return null
  return Math.round(from === 'CNY' ? micros * usdPerCny : micros / usdPerCny)
}

/** Format integer micros as a fixed-decimal string (no currency symbol). */
export function formatMicros(micros, decimals = 4) {
  const safe = Number.isFinite(micros) ? micros : 0
  const negative = safe < 0
  const abs = Math.abs(safe)
  const value = abs / MICROS
  const digits = Math.max(0, Math.min(8, Math.round(decimals)))
  if (value > 0 && value < 10 ** -digits / 2) return `<${negative ? '-' : ''}${(10 ** -digits).toFixed(digits)}`
  return `${negative ? '-' : ''}${value.toFixed(digits)}`
}
