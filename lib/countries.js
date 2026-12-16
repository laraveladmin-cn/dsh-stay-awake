/**
 * Countries with a public-holiday calendar we can fetch.
 *
 * The list mirrors the country codes served by the Nager.Date public-holiday
 * API (https://date.nager.at/api/v3/AvailableCountries). It is DATA, not
 * behaviour: the UI renders names through Intl.DisplayNames, and the holiday
 * service fetches whatever code is selected. China is always present and is
 * handled by the statutory workday calendar in lib/cost/calendar.js instead.
 */
export const DEFAULT_COUNTRY = 'CN'

export const COUNTRY_CODES = Object.freeze(["AD", "AG", "AI", "AL", "AM", "AO", "AR", "AT", "AU", "AW", "AX", "BA", "BB", "BD", "BE", "BF", "BG", "BH", "BI", "BJ", "BL", "BM", "BO", "BQ", "BR", "BS", "BW", "BY", "BZ", "CA", "CC", "CD", "CF", "CG", "CH", "CI", "CK", "CL", "CM", "CN", "CO", "CR", "CU", "CV", "CW", "CX", "CY", "CZ", "DE", "DJ", "DK", "DM", "DO", "DZ", "EC", "EE", "EG", "ER", "ES", "ET", "FI", "FK", "FM", "FO", "FR", "GA", "GB", "GD", "GE", "GF", "GG", "GH", "GI", "GL", "GM", "GN", "GP", "GQ", "GR", "GT", "GW", "GY", "HK", "HN", "HR", "HT", "HU", "ID", "IE", "IM", "IQ", "IS", "IT", "JE", "JM", "JP", "KE", "KH", "KI", "KM", "KN", "KR", "KY", "KZ", "LC", "LI", "LR", "LS", "LT", "LU", "LV", "LY", "MA", "MC", "MD", "ME", "MF", "MG", "MH", "MK", "ML", "MN", "MP", "MQ", "MR", "MS", "MT", "MW", "MX", "MZ", "NA", "NC", "NE", "NF", "NG", "NI", "NL", "NO", "NR", "NU", "NZ", "PA", "PE", "PF", "PG", "PH", "PL", "PM", "PN", "PR", "PT", "PW", "PY", "RO", "RS", "RU", "RW", "SB", "SC", "SD", "SE", "SG", "SH", "SI", "SJ", "SK", "SL", "SM", "SN", "SO", "SR", "SS", "ST", "SV", "SX", "SY", "SZ", "TC", "TD", "TG", "TK", "TN", "TO", "TR", "TT", "TV", "TZ", "UA", "UG", "US", "UY", "VA", "VC", "VE", "VG", "VI", "VN", "VU", "WF", "WS", "YE", "ZA", "ZM", "ZW"])

const COUNTRY_CODE_SET = new Set(COUNTRY_CODES)

/** Whether a value is an uppercase ISO 3166-1 alpha-2 code we can serve. */
export function isCountryCode(value) {
  return typeof value === 'string' && COUNTRY_CODE_SET.has(value)
}
