import assert from 'node:assert/strict'
import test from 'node:test'

import { createStatusHandler } from '../lib/server.js'

function createFakeController() {
  const calls = []
  const status = { enabled: true, state: 'idle', holding: false, scope: 'system', sources: {} }
  return {
    calls,
    status: () => ({ ...status }),
    hold(minutes) {
      calls.push(['hold', minutes])
    },
    holdForever() {
      calls.push(['hold-forever'])
    },
    cancelHold() {
      calls.push(['cancel-hold'])
    },
    configure(patch) {
      calls.push(['configure', patch])
    },
  }
}

function createHandler(overrides = {}) {
  const controller = overrides.controller ?? createFakeController()
  const changes = []
  const played = []
  const handler = createStatusHandler({
    controller,
    activity: { counts: () => ({ agents: 0, maintenance: 0, jobs: 0 }) },
    sound: { play: (kind) => { played.push(kind); return true } },
    config: { scope: 'system', releaseDelayMs: 30_000, maxHoldHours: 8, sound: true, soundMinSeconds: 20, autoResume: true, language: null, supportChannels: [] },
    platform: 'darwin',
    version: '0.1.0',
    backend: 'caffeinate',
    verify: 'pmset -g assertions',
    onChange: () => changes.push('changed'),
    ...(overrides.soundsAdmin === undefined ? {} : { soundsAdmin: overrides.soundsAdmin }),
    ...overrides.handler,
  })
  return { handler, controller, changes, played }
}

function post(handler, body) {
  return handler(new Request('http://127.0.0.1/api/stay-awake', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }))
}

test('GET returns the status payload', async () => {
  const { handler } = createHandler()
  const response = await handler(new Request('http://127.0.0.1/api/stay-awake'))
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.ok, true)
  assert.equal(body.protocol, 14)
  assert.equal(body.cost.enabled, true)
  assert.equal(body.cost.currency, 'CNY')
  assert.equal(body.cost.subagents, 'aggregate')
  assert.equal(body.sounds, null)
  assert.equal(body.backend, 'caffeinate')
  assert.equal(body.version, '0.1.0')
})

test('set-enabled toggles and persists', async () => {
  const { handler, controller, changes } = createHandler()
  const response = await post(handler, { action: 'set-enabled', enabled: false })
  assert.equal(response.status, 200)
  assert.deepEqual(controller.calls, [['configure', { enabled: false }]])
  assert.deepEqual(changes, ['changed'])
})

test('set-scope validates the value', async () => {
  const { handler, controller, changes } = createHandler()
  const bad = await post(handler, { action: 'set-scope', scope: 'everything' })
  assert.equal(bad.status, 400)
  assert.deepEqual(controller.calls, [])

  const good = await post(handler, { action: 'set-scope', scope: 'display' })
  assert.equal(good.status, 200)
  assert.deepEqual(controller.calls, [['configure', { scope: 'display' }]])
  assert.equal(changes.length, 1)
})

test('hold and cancel-hold do not persist', async () => {
  const { handler, controller, changes } = createHandler()
  await post(handler, { action: 'hold', minutes: 30 })
  await post(handler, { action: 'hold', minutes: 240 })
  await post(handler, { action: 'hold', minutes: 480 })
  await post(handler, { action: 'hold-forever' })
  await post(handler, { action: 'cancel-hold' })
  assert.deepEqual(controller.calls, [
    ['hold', 30],
    ['hold', 240],
    ['hold', 480],
    ['hold-forever'],
    ['cancel-hold'],
  ])
  assert.deepEqual(changes, [])
})

test('unknown actions and bad payloads are rejected', async () => {
  const { handler, controller } = createHandler()
  assert.equal((await post(handler, { action: 'nope' })).status, 400)
  assert.equal((await post(handler, { action: 'set-enabled' })).status, 400)
  assert.equal((await post(handler, null)).status, 400)
  assert.deepEqual(controller.calls, [])
})

test('the payload exposes the configured donation channels', async () => {
  const { handler } = createHandler({
    handler: {
      config: { supportChannels: [{ id: 'alipay', image: 'https://example.com/a.jpg' }] },
    },
  })
  const body = await (await handler(new Request('http://127.0.0.1/api/stay-awake'))).json()
  assert.deepEqual(body.support, [{ id: 'alipay', image: 'https://example.com/a.jpg' }])

  const mirrored = createHandler({
    handler: {
      config: {
        supportChannels: [{
          id: 'wechat',
          image: 'https://example.com/w.jpg',
          fallbackImages: ['https://mirror.example.com/w.jpg'],
        }],
      },
    },
  })
  const payload = await (await mirrored.handler(new Request('http://127.0.0.1/api/stay-awake'))).json()
  assert.deepEqual(payload.support[0].fallbackImages, ['https://mirror.example.com/w.jpg'])
})

test('the payload reports the language override, defaulting to follow', async () => {
  const { handler } = createHandler()
  const body = await (await handler(new Request('http://127.0.0.1/api/stay-awake'))).json()
  assert.equal(body.language, null)
})

test('set-language accepts a tag or null and persists', async () => {
  const { handler, changes } = createHandler()
  const set = await post(handler, { action: 'set-language', language: 'th' })
  assert.equal(set.status, 200)
  assert.equal((await set.json()).language, 'th')
  assert.deepEqual(changes, ['changed'])

  const follow = await post(handler, { action: 'set-language', language: null })
  assert.equal(follow.status, 200)
  assert.equal((await follow.json()).language, null)
  assert.deepEqual(changes, ['changed', 'changed'])
})

test('set-language rejects malformed values', async () => {
  const { handler, changes } = createHandler()
  for (const language of ['not a tag!', 42, true]) {
    assert.equal((await post(handler, { action: 'set-language', language })).status, 400)
  }
  assert.deepEqual(changes, [])
})

test('set-auto-resume toggles the preference and reaches the runner', async () => {
  const setEnabled = []
  const { handler, changes } = createHandler({
    handler: { autoResume: { view: () => ({ state: 'idle' }), setEnabled: (enabled) => setEnabled.push(enabled) } },
  })
  const before = await (await handler(new Request('http://127.0.0.1/api/stay-awake'))).json()
  assert.equal(before.autoResume, true)
  assert.equal(before.resume.state, 'idle')
  const response = await post(handler, { action: 'set-auto-resume', enabled: false })
  assert.equal(response.status, 200)
  assert.equal((await response.json()).autoResume, false)
  assert.deepEqual(setEnabled, [false])
  assert.deepEqual(changes, ['changed'])
})

test('set-auto-resume rejects a non-boolean payload', async () => {
  const { handler, changes } = createHandler()
  assert.equal((await post(handler, { action: 'set-auto-resume', enabled: 'yes' })).status, 400)
  assert.deepEqual(changes, [])
})

test('set-sound toggles the preference and persists', async () => {
  const { handler, changes } = createHandler()
  const response = await post(handler, { action: 'set-sound', enabled: false })
  assert.equal(response.status, 200)
  assert.equal((await response.json()).sound, false)
  assert.deepEqual(changes, ['changed'])
})

test('set-sound rejects a non-boolean payload', async () => {
  const { handler, changes } = createHandler()
  assert.equal((await post(handler, { action: 'set-sound', enabled: 'yes' })).status, 400)
  assert.deepEqual(changes, [])
})

test('set-sound-per-session toggles the per-session cue and persists', async () => {
  const { handler, changes } = createHandler()
  const initial = await (await handler(new Request('http://127.0.0.1/api/stay-awake'))).json()
  assert.equal(initial.soundPerSession, false, 'off by default when the config omits it')
  const response = await post(handler, { action: 'set-sound-per-session', enabled: true })
  assert.equal(response.status, 200)
  assert.equal((await response.json()).soundPerSession, true)
  assert.deepEqual(changes, ['changed'])
  const off = await post(handler, { action: 'set-sound-per-session', enabled: false })
  assert.equal(off.status, 200)
  assert.equal((await off.json()).soundPerSession, false)
  assert.deepEqual(changes, ['changed', 'changed'])
})

test('set-sound-per-session rejects a non-boolean payload', async () => {
  const { handler, changes } = createHandler()
  assert.equal((await post(handler, { action: 'set-sound-per-session', enabled: 'yes' })).status, 400)
  assert.equal((await post(handler, { action: 'set-sound-per-session' })).status, 400)
  assert.deepEqual(changes, [])
})

test('test-sound plays without persisting or changing state', async () => {
  const { handler, played, changes } = createHandler()
  const response = await post(handler, { action: 'test-sound' })
  assert.equal(response.status, 200)
  assert.deepEqual(played, ['success'])
  assert.deepEqual(changes, [])
  assert.equal((await response.json()).testSound, 'played')
})

test('the cue route streams a browser-playable preview file', async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const dir = mkdtempSync(join(tmpdir(), 'dsh-cue-preview-'))
  const file = join(dir, 'Glass.wav')
  const bytes = Buffer.from('RIFFmockwave')
  writeFileSync(file, bytes)
  try {
    const admin = {
      status: () => null,
      cue: (kind) => (kind === 'success' ? { path: file, mime: 'audio/wav' } : null),
    }
    const { handler } = createHandler({ soundsAdmin: admin })
    const ok = await handler(new Request('http://127.0.0.1/api/stay-awake?view=cue&kind=success'))
    assert.equal(ok.status, 200)
    assert.equal(ok.headers.get('content-type'), 'audio/wav')
    assert.equal((await ok.arrayBuffer()).byteLength, bytes.length)
    const missing = await handler(new Request('http://127.0.0.1/api/stay-awake?view=cue&kind=error'))
    assert.equal(missing.status, 404)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('test-sound can audition the error and question cues', async () => {
  const { handler, played } = createHandler()
  const error = await post(handler, { action: 'test-sound', kind: 'error' })
  assert.equal((await error.json()).testSound, 'played')
  const question = await post(handler, { action: 'test-sound', kind: 'question' })
  assert.equal((await question.json()).testSound, 'played')
  assert.deepEqual(played, ['error', 'question'])
})

test('test-sound rejects an unknown cue', async () => {
  const { handler, played } = createHandler()
  assert.equal((await post(handler, { action: 'test-sound', kind: 'explosion' })).status, 400)
  assert.deepEqual(played, [])
})

test('test-sound reports when no player could be spawned', async () => {
  const played = []
  const { handler } = createHandler({ handler: { sound: { play: (kind) => { played.push(kind); return false } } } })
  const response = await post(handler, { action: 'test-sound' })
  assert.equal(response.status, 200)
  assert.deepEqual(played, ['success'])
  assert.equal((await response.json()).testSound, 'unavailable')
})


test('custom cue management actions reach the injected admin', async () => {
  const calls = []
  const admin = {
    status: () => ({ playing: { kind: 'success', name: 'Glass', custom: false, startedAt: 1 }, maxPlayMs: 120_000, customAllowed: true, sources: { success: { custom: false, name: 'Glass' }, error: { custom: false, name: 'Basso' }, question: { custom: false, name: 'Ping' } } }),
    stop: () => { calls.push('stop'); return true },
    save: ({ kind, name, data }) => { calls.push(`save:${kind}:${name}:${data.length}`); return { ok: true, path: `/data/sounds/${kind}.wav` } },
    reset: (kind) => { calls.push(`reset:${kind}`); return true },
    restore: (kind) => { calls.push(`restore:${kind}`); return { ok: true, path: `/data/sounds/${kind}.wav` } },
  }
  const { handler } = createHandler({ soundsAdmin: admin })
  const body = await (await handler(new Request('http://127.0.0.1/api/stay-awake'))).json()
  assert.equal(body.sounds.customAllowed, true)
  assert.equal(body.sounds.playing.kind, 'success')

  const upload = await post(handler, { action: 'upload-sound', kind: 'success', name: 'a.wav', data: Buffer.from('abcd').toString('base64') })
  assert.equal(upload.status, 200)
  assert.equal((await upload.json()).soundUploaded, true)
  assert.deepEqual(calls, ['save:success:a.wav:4'])

  assert.equal((await post(handler, { action: 'upload-sound', kind: 'bogus', name: 'a.wav', data: '' })).status, 400)
  const restored = await post(handler, { action: 'restore-sound', kind: 'question' })
  assert.equal(restored.status, 200)
  assert.equal((await restored.json()).soundRestored, true)
  assert.equal((await post(handler, { action: 'reset-sound', kind: 'question' })).status, 200)
  assert.equal((await post(handler, { action: 'stop-sound' })).status, 200)
  assert.deepEqual(calls.slice(1), ['restore:question', 'reset:question', 'stop'])
})

test('upload rejects an oversized or malformed payload', async () => {
  const { handler } = createHandler({
    soundsAdmin: { status: () => null, stop: () => false, save: () => ({ ok: false, code: 'size' }), reset: () => true },
  })
  const failed = await post(handler, { action: 'upload-sound', kind: 'success', name: 'a.wav', data: 'AAAA' })
  assert.equal(failed.status, 400)
  assert.equal((await failed.json()).soundError, 'size')
})


test('test-sound returns the playing snapshot from the same request', async () => {
  let playing = null
  const { handler } = createHandler({
    handler: {
      sound: { play: (kind) => { playing = { kind, name: 'Glass', custom: false, startedAt: 1 }; return true } },
    },
    soundsAdmin: { status: () => ({ playing, maxPlayMs: 0, customAllowed: true, sources: {} }) },
  })
  const response = await post(handler, { action: 'test-sound', kind: 'success' })
  const body = await response.json()
  // The spawn must happen before the payload is built, otherwise the stop
  // control only appears on the next poll (the bug reported in 0.9.x).
  assert.equal(body.testSound, 'played')
  assert.equal(body.sounds.playing.kind, 'success')
})
