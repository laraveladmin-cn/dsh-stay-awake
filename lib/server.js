/** Same-origin fetch route consumed by the composer indicator and its popover. */

const MAX_BODY_BYTES = 4096
const SCOPES = new Set(['system', 'display'])
const SOUND_KINDS = new Set(['success', 'error', 'question'])

export function createStatusHandler({ controller, activity, sound, config, platform, version, backend, verify, autoResume, onChange }) {
  return async function handle(request) {
    try {
      if (request.method === 'GET') {
        if (typeof controller.refresh === 'function') controller.refresh()
        return json(payload({ controller, activity, config, platform, version, backend, verify, autoResume }))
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

      const base = () => payload({ controller, activity, config, platform, version, backend, verify, autoResume })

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
        case 'set-auto-resume':
          if (typeof body.enabled !== 'boolean') return json({ error: 'invalid-body' }, 400)
          config.autoResume = body.enabled
          autoResume?.setEnabled?.(body.enabled)
          notify(onChange)
          break
        case 'test-sound': {
          // The click is a request to hear the sound, so bypass the throttle and
          // tell the caller whether a player was actually spawned: the button
          // used to report the same "saved" note as a switch, which read as a
          // failed test. `kind` lets the panel audition each of the three cues.
          const kind = body.kind === undefined ? 'success' : body.kind
          if (!SOUND_KINDS.has(kind)) return json({ error: 'invalid-body' }, 400)
          return json({
            ...base(),
            testSound: sound?.play(kind, { force: true }) === true ? 'played' : 'unavailable',
          })
        }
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

function payload({ controller, activity, config, platform, version, backend, verify, autoResume }) {
  return {
    ok: true,
    // 3 adds the auto-resume switch and status; a client that sees 2 knows the
    // host half is an older build and says so instead of sending dead actions.
    protocol: 3,
    version,
    platform,
    backend,
    verify,
    scope: config.scope,
    releaseDelayMs: config.releaseDelayMs,
    maxHoldHours: config.maxHoldHours,
    sound: config.sound,
    soundMinSeconds: config.soundMinSeconds,
    autoResume: config.autoResume === true,
    resume: autoResume?.view?.() ?? null,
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
