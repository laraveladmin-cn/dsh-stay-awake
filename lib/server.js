/** Same-origin fetch route consumed by the composer indicator and its popover. */

const MAX_BODY_BYTES = 8 * 1024 * 1024 // custom cue uploads travel as base64
const SCOPES = new Set(['system', 'display'])
const SOUND_KINDS = new Set(['success', 'error', 'question'])
const LOCALE_TAG = /^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/u

export function createStatusHandler({ controller, activity, sound, config, platform, version, backend, verify, autoResume, onChange, soundsAdmin }) {
  return async function handle(request) {
    try {
      if (request.method === 'GET') {
        if (typeof controller.refresh === 'function') controller.refresh()
        return json(payload({ controller, activity, config, platform, version, backend, verify, autoResume, soundsAdmin }))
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

      const base = () => payload({ controller, activity, config, platform, version, backend, verify, autoResume, soundsAdmin })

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
        case 'set-language': {
          const language = body.language
          if (language !== null && typeof language !== 'string') return json({ error: 'invalid-body' }, 400)
          if (typeof language === 'string' && !LOCALE_TAG.test(language)) return json({ error: 'invalid-body' }, 400)
          config.language = language === null ? null : language
          notify(onChange)
          break
        }
        case 'upload-sound': {
          if (soundsAdmin === undefined || typeof soundsAdmin.save !== 'function') return json({ error: 'unsupported' }, 400)
          if (!SOUND_KINDS.has(body.kind)) return json({ error: 'invalid-body' }, 400)
          const data = typeof body.data === 'string' ? Buffer.from(body.data, 'base64') : Buffer.alloc(0)
          const saved = soundsAdmin.save({ kind: body.kind, name: typeof body.name === 'string' ? body.name : '', data })
          if (saved?.ok !== true) return json({ ...base(), soundError: saved?.code ?? 'write' }, 400)
          notify(onChange)
          return json({ ...base(), soundUploaded: true })
        }
        case 'reset-sound': {
          if (soundsAdmin === undefined || typeof soundsAdmin.reset !== 'function') return json({ error: 'unsupported' }, 400)
          if (!SOUND_KINDS.has(body.kind)) return json({ error: 'invalid-body' }, 400)
          soundsAdmin.reset(body.kind)
          notify(onChange)
          return json(base())
        }
        case 'restore-sound': {
          if (soundsAdmin === undefined || typeof soundsAdmin.restore !== 'function') return json({ error: 'unsupported' }, 400)
          if (!SOUND_KINDS.has(body.kind)) return json({ error: 'invalid-body' }, 400)
          const restored = soundsAdmin.restore(body.kind)
          notify(onChange)
          return json({ ...base(), soundRestored: restored?.ok === true, soundError: restored?.ok === true ? undefined : restored?.code ?? 'restore' })
        }
        case 'stop-sound':
          if (soundsAdmin === undefined || typeof soundsAdmin.stop !== 'function') return json({ error: 'unsupported' }, 400)
          soundsAdmin.stop()
          return json(base())
        case 'test-sound': {
          // The click is a request to hear the sound, so bypass the throttle and
          // tell the caller whether a player was actually spawned: the button
          // used to report the same "saved" note as a switch, which read as a
          // failed test. `kind` lets the panel audition each of the three cues.
          const kind = body.kind === undefined ? 'success' : body.kind
          if (!SOUND_KINDS.has(kind)) return json({ error: 'invalid-body' }, 400)
          // Play first: `base()` snapshots `sounds.playing`, and building it
          // before the spawn made the stop button appear only on the next poll.
          const played = sound?.play(kind, { force: true }) === true
          return json({
            ...base(),
            testSound: played ? 'played' : 'unavailable',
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

function payload({ controller, activity, config, platform, version, backend, verify, autoResume, soundsAdmin }) {
  return {
    ok: true,
    // 7 adds restoring the previous cue after a reset; a client that sees an
    // older number knows the host half is an older build and says so instead of
    // sending dead actions.
    protocol: 7,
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
    language: typeof config.language === 'string' ? config.language : null,
    support: config.supportChannels ?? [],
    sounds: soundsAdmin?.status?.() ?? null,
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
