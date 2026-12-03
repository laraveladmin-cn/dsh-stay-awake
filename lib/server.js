/** Same-origin fetch route consumed by the composer indicator. */

const MAX_BODY_BYTES = 4096

export function createStatusHandler({ controller, activity, config, platform, version, backend, verify }) {
  return async function handle(request) {
    try {
      if (request.method === 'GET') {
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

      if (body.action === 'hold') {
        controller.hold(typeof body.minutes === 'number' ? body.minutes : 30)
        return json(payload({ controller, activity, config, platform, version, backend, verify }))
      }
      return json({ error: 'invalid-action' }, 400)
    } catch {
      return json({ error: 'internal' }, 500)
    }
  }
}

function payload({ controller, activity, config, platform, version, backend, verify }) {
  return {
    ok: true,
    version,
    platform,
    backend,
    verify,
    scope: config.scope,
    releaseDelayMs: config.releaseDelayMs,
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
