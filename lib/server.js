/** Same-origin fetch route consumed by the composer indicator and its popover. */

import { readFileSync } from 'node:fs'

import { isCurrency } from './cost/currencies.js'
import { COST_ANIMATIONS, DEFAULT_COST_ANIMATION } from './config.js'

const MAX_BODY_BYTES = 8 * 1024 * 1024 // custom cue uploads travel as base64
const SCOPES = new Set(['system', 'display'])
const SOUND_KINDS = new Set(['success', 'error', 'question'])
const LOCALE_TAG = /^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/u

export function createStatusHandler({ controller, activity, sound, config, platform, version, backend, verify, autoResume, onChange, soundsAdmin, cost, costDetail, costNoticeShown, onCostNoticeShown, costCurrencyExplicit, onCostCurrencyExplicit, costCurrencyConfigured, onCostDisplayExplicit, learnHost }) {
  return async function handle(request) {
    try {
      // Teach the xdpool meter the host's origin. The host exposes no port, so
      // the first request's `Host` header is the only reliable source; the
      // callback ignores everything after the first usable value.
      try {
        learnHost?.(request.headers?.get?.('host') ?? null)
      } catch { /* learning must never break a request */ }
      if (request.method === 'GET') {
        let url
        try {
          url = new URL(request.url)
        } catch {
          url = null
        }
        if (url?.searchParams.get('view') === 'cue') {
          const kind = url.searchParams.get('kind') ?? 'success'
          if (!SOUND_KINDS.has(kind)) return json({ error: 'invalid-body' }, 400)
          // `source` lets the panel audition the work-time (built-in) cue even
          // while the current period would play the custom one, and vice versa.
          const requested = url.searchParams.get('source')
          const builtin = requested === 'builtin' ? true : requested === 'custom' ? false : undefined
          const cue = typeof soundsAdmin?.cue === 'function' ? soundsAdmin.cue(kind, { builtin }) : null
          if (cue === null || cue === undefined) return json({ error: 'not-found' }, 404)
          try {
            const data = readFileSync(cue.path)
            return new Response(data, {
              status: 200,
              headers: {
                'cache-control': 'no-store',
                'content-type': cue.mime,
                'content-length': String(data.length),
              },
            })
          } catch {
            return json({ error: 'not-found' }, 404)
          }
        }
        if (url?.searchParams.get('view') === 'detail') {
          if (typeof costDetail !== 'function') return json({ error: 'cost-unavailable' }, 409)
          const sessionId = url.searchParams.get('sessionId')
          const turn = Number(url.searchParams.get('turn'))
          const scope = url.searchParams.get('scope') === 'self' ? 'self' : 'tree'
          if (typeof sessionId !== 'string' || sessionId === '' || !Number.isSafeInteger(turn) || turn < 0) {
            return json({ error: 'invalid-body' }, 400)
          }
          let detail = null
          try {
            detail = await costDetail({ sessionId, turn, scope })
          } catch {
            detail = null
          }
          if (detail === null) return json({ error: 'not-found' }, 404)
          return json(detail)
        }
        if (typeof controller.refresh === 'function') controller.refresh()
        return json(payload({ controller, activity, config, platform, version, backend, verify, autoResume, soundsAdmin, cost, costNoticeShown, costCurrencyExplicit, costCurrencyConfigured }))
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

      const base = () => payload({ controller, activity, config, platform, version, backend, verify, autoResume, soundsAdmin, cost, costNoticeShown, costCurrencyExplicit, costCurrencyConfigured })

      switch (body.action) {
        case 'hold':
          controller.hold(typeof body.minutes === 'number' ? body.minutes : 30)
          break
        case 'hold-forever':
          controller.holdForever()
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
        case 'set-sound-per-session':
          if (typeof body.enabled !== 'boolean') return json({ error: 'invalid-body' }, 400)
          config.soundPerSession = body.enabled
          notify(onChange)
          break
        case 'set-auto-resume':
          if (typeof body.enabled !== 'boolean') return json({ error: 'invalid-body' }, 400)
          config.autoResume = body.enabled
          autoResume?.setEnabled?.(body.enabled)
          notify(onChange)
          break
        case 'set-cost-enabled':
          if (typeof body.enabled !== 'boolean') return json({ error: 'invalid-body' }, 400)
          config.cost = { ...config.cost, enabled: body.enabled }
          notify(onChange)
          break
        case 'set-currency':
          if (typeof body.currency !== 'string' || !isCurrency(body.currency)) return json({ error: 'invalid-body' }, 400)
          config.cost = { ...config.cost, currency: body.currency }
          onCostCurrencyExplicit?.()
          notify(onChange)
          break
        case 'set-display': {
          // xdpool credit display: both (default) / money / points.
          if (body.display !== 'both' && body.display !== 'money' && body.display !== 'points') {
            return json({ error: 'invalid-body' }, 400)
          }
          config.cost = { ...config.cost, xdpool: { ...config.cost.xdpool, display: body.display } }
          onCostDisplayExplicit?.()
          notify(onChange)
          break
        }
        case 'set-cost-subagents':
          if (body.mode !== 'aggregate' && body.mode !== 'self-only') return json({ error: 'invalid-body' }, 400)
          config.cost = { ...config.cost, subagents: body.mode }
          notify(onChange)
          break
        case 'set-cost-animation':
          if (!COST_ANIMATIONS.has(body.animation)) return json({ error: 'invalid-body' }, 400)
          config.cost = { ...config.cost, animation: body.animation }
          notify(onChange)
          break
        case 'cost-notice-shown':
          if (typeof onCostNoticeShown === 'function') onCostNoticeShown()
          break
        case 'refresh-pricing': {
          const refreshed = await cost?.refresh?.()
          return json({ ...base(), pricingRefresh: refreshed ?? null })
        }
        case 'set-sound-schedule': {
          if (soundsAdmin === undefined || typeof soundsAdmin.setSchedule !== 'function') return json({ error: 'unsupported' }, 400)
          const saved = soundsAdmin.setSchedule(body)
          if (saved?.ok !== true) return json({ ...base(), error: saved?.code ?? 'invalid-schedule' }, 400)
          notify(onChange)
          return json({ ...base(), soundScheduleSaved: true })
        }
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
          // The interactive preview (pause/resume) now runs in the browser via
          // `view=cue`; this host action stays a one-shot fallback for platforms
          // without a previewable file (e.g. Windows system sounds). It never
          // SIGSTOPs afplay, which made audio stutter on macOS.
          const requested = body.source === 'builtin' || body.source === 'custom' ? body.source : null
          const options = requested === null ? { force: true } : { force: true, builtin: requested === 'builtin' }
          const played = sound?.play(kind, options) === true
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

function payload({ controller, activity, config, platform, version, backend, verify, autoResume, soundsAdmin, cost, costNoticeShown, costCurrencyExplicit, costCurrencyConfigured }) {
  return {
    ok: true,
    // 14 adds the per-session completion cue (`soundPerSession` +
    // `set-sound-per-session`); 13 added the indefinite manual hold (`manualForever` + `hold-forever`);
    // 12 adds the schedule country + holiday availability and the supported
    // country list; 11 added the zero-price state; 10 added the xdpool credit
    // display. The client compares this with its own PROTOCOL, so an
    // un-reloaded host is REPORTED rather than silently showing a stale UI.
    protocol: 14,
    version,
    platform,
    backend,
    verify,
    scope: config.scope,
    releaseDelayMs: config.releaseDelayMs,
    maxHoldHours: config.maxHoldHours,
    sound: config.sound,
    soundPerSession: config.soundPerSession === true,
    soundMinSeconds: config.soundMinSeconds,
    autoResume: config.autoResume === true,
    language: typeof config.language === 'string' ? config.language : null,
    support: config.supportChannels ?? [],
    sounds: soundsAdmin?.status?.() ?? null,
    resume: autoResume?.view?.() ?? null,
    counts: activity.counts(config),
    cost: {
      enabled: config.cost?.enabled !== false,
      currency: isCurrency(config.cost?.currency) ? config.cost.currency : 'CNY',
      currencyExplicit: typeof costCurrencyExplicit === 'function' ? costCurrencyExplicit() === true : costCurrencyExplicit === true,
      currencyConfigured: typeof costCurrencyConfigured === 'function' ? costCurrencyConfigured() === true : costCurrencyConfigured === true,
      decimals: Number.isFinite(config.cost?.decimals) ? config.cost.decimals : 4,
      animation: COST_ANIMATIONS.has(config.cost?.animation) ? config.cost.animation : DEFAULT_COST_ANIMATION,
      subagents: config.cost?.subagents === 'self-only' ? 'self-only' : 'aggregate',
      noticeShown: typeof costNoticeShown === 'function' ? costNoticeShown() === true : costNoticeShown === true,
      // The xdpool credit display preference must reach the client, or
      // `costSetting()` falls back to `both` no matter what the user picked.
      xdpool: {
        display: config.cost?.xdpool?.display === 'money' || config.cost?.xdpool?.display === 'points'
          ? config.cost.xdpool.display
          : 'both',
        plan: typeof config.cost?.xdpool?.plan === 'string' ? config.cost.xdpool.plan : 'standard',
        giftBadge: typeof config.cost?.xdpool?.giftBadge === 'string' ? config.cost.xdpool.giftBadge : 'auto',
      },
      status: cost?.status?.() ?? null,
    },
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
