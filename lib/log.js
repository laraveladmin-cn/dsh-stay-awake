/** Bounded in-memory log. Never written to disk, never contains session data. */
export function createLog(limit = 200) {
  const entries = []
  let lastError = null

  function add(level, message) {
    const entry = { time: Date.now(), level, message: String(message) }
    entries.push(entry)
    if (entries.length > limit) entries.shift()
    if (level === 'error') lastError = entry.message
    return entry
  }

  return {
    info: (message) => add('info', message),
    warn: (message) => add('warn', message),
    error: (message) => add('error', message),
    entries: () => entries.slice(),
    lastError: () => lastError,
  }
}
