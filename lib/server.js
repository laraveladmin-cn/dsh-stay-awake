/** Same-origin fetch route consumed by the composer indicator and its popover. */

const MAX_BODY_BYTES = 4096
const SCOPES = new Set(['system', 'display'])

export function createStatusHandler({ controller, activity, sound, config, platform, version, backend, verify, onChange }) {
  return async function handle(request) {
    try {
      if (request.method === 'GET') {
        if (typeof controller.refresh === 'function') controller.refresh()
        return json(payload({ controller, activity, config, platform, version, backend, verify }))
      }
      if (request.method !== 'POST') {
        return new Response(null, { status: 405, headers: { allow: 'GET, POST' } })
      }

      const declared = Number(request.headers.get('content-length') ?? 0)
      if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
        return json({ error: 'body-too-large' }, 413)
      }

      let body
      try {
        body = await request.json()
      } catch {
        return json({ error: 'invalid-json' }, 400)
      }
      if (body === null || typeof body !== 'object') return json({ error: 'invalid-body' }, 400)

      const base = () => payload({ controller, activity, config, platform, version, backend, verify })

      switch (body.action) {
        case 'hold':
          controller.hold(typeof body.minutes === 'number' ? body.minutes : 30)
          break
        case 'cancel-hold':
          controller.cancelHold()
          break
        case 'set-enabled':
          if (typeof body.enabled !== 'boolean') return json({ error: 'invalid-body' }, 400)
          controller.configure({ enabled: body.enabled })
          notify(onChange)
          break
        case 'set-scope':
          if (!SCOPES.has(body.scope)) return json({ error: 'invalid-body' }, 400)
          controller.configure({ scope: body.scope })
          notify(onChange)
          break
        case 'set-sound':
          if (typeof body.enabled !== 'boolean') return json({ error: 'invalid-body' }, 400)
          config.sound = body.enabled
          notify(onChange)
          break
        case 'test-sound':
          // The click is a request to hear the sound, so bypass the throttle and
          // tell the caller whether a player was actually spawned: the button
          // used to report the same "saved" note as a switch, which read as a
          // failed test.
          return json({
            ...base(),
            testSound: sound?.play('success', { force: true }) === true ? 'played' : 'unavailable',
          })
        default:
          return json({ error: 'invalid-action' }, 400)
      }

      return json(base())
    } catch {
      return json({ error: 'internal' }, 500)
    }
  }
}

function notify(onChange) {
  if (typeof onChange !== 'function') return
  try {
    onChange()
  } catch {
    // Persisting a preference must never fail the request.
  }
}

function payload({ controller, activity, config, platform, version, backend, verify }) {
  return {
    ok: true,
    protocol: 2,
    version,
    platform,
    backend,
    verify,
    scope: config.scope,
    releaseDelayMs: config.releaseDelayMs,
    maxHoldHours: config.maxHoldHours,
    sound: config.sound,
    soundMinSeconds: config.soundMinSeconds,
    counts: activity.counts(config),
    ...controller.status(),
  }
}

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'cache-control': 'no-store',
      'content-type': 'application/json; charset=utf-8',
    },
  })
}
