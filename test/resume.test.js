import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'

import { createAutoResume } from '../lib/auto-resume.js'
import { probeTcp } from '../lib/probe.js'
import { AUTONOMOUS_CONTINUATION_TEXT, createResumeTracker } from '../lib/resume.js'

const log = { warn() {}, info() {} }

/** The event sequence of one turn that started from a user message and died. */
function failedTurn(code = 'TRANSPORT', message = 'connection lost') {
  return [
    { type: 'turn/start', seq: 1, data: { turn: 1 } },
    { type: 'user/message', seq: 2, surfaceOp: 'append', data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'run the tests' }] } },
    { type: 'step/start', seq: 3, data: { turn: 1, step: 1 } },
    { type: 'assistant/attempt', seq: 4, data: { turn: 1, step: 1, stream: [] } },
    { type: 'turn/end', seq: 5, data: { turn: 1, reason: { kind: 'error', error: { code, message } } } },
  ]
}

function feed(tracker, sessionId, events) {
  for (const event of events) tracker.observe(sessionId, event)
}

/** The event sequence of a turn woken by a schedule or background-job notice. */
function autonomousFailedTurn(sourceKind = 'tool-jobs') {
  return [
    { type: 'turn/start', seq: 1, data: { turn: 1 } },
    {
      type: 'user/message',
      seq: 2,
      surfaceOp: 'append',
      data: {
        source: sourceKind === 'tool-jobs'
          ? { kind: sourceKind, form: 'notice', summary: 'bash finished' }
          : { kind: sourceKind },
        content: [{ type: 'text', text: 'background job bash-1 finished' }],
      },
    },
    { type: 'assistant/attempt', seq: 3, data: { turn: 1, step: 1, stream: [] } },
    { type: 'turn/end', seq: 4, data: { turn: 1, reason: { kind: 'error', error: { code: 'TRANSPORT', message: 'connection lost' } } } },
  ]
}

test('a turn that lost the connection becomes retryable', () => {
  const tracker = createResumeTracker()
  feed(tracker, 's1', failedTurn())
  const pending = tracker.pending()
  assert.equal(pending.length, 1)
  assert.equal(pending[0].sessionId, 's1')
  assert.equal(pending[0].attempts, 0)
})

test('a completed turn is not retryable', () => {
  const tracker = createResumeTracker()
  feed(tracker, 's1', [
    { type: 'turn/start', seq: 1, data: { turn: 1 } },
    { type: 'user/message', seq: 2, surfaceOp: 'append', data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'hi' }] } },
    { type: 'assistant/message', seq: 3, data: { turn: 1, step: 1, message: {}, stream: [] } },
    { type: 'turn/end', seq: 4, data: { turn: 1, reason: { kind: 'completed' } } },
  ])
  assert.deepEqual(tracker.pending(), [])
})

test('a successful attempt clears the failed-attempt flag', () => {
  const tracker = createResumeTracker()
  feed(tracker, 's1', [
    { type: 'turn/start', seq: 1, data: { turn: 1 } },
    { type: 'user/message', seq: 2, surfaceOp: 'append', data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'hi' }] } },
    { type: 'assistant/attempt', seq: 3, data: { turn: 1, step: 1, stream: [] } },
    { type: 'assistant/message', seq: 4, data: { turn: 1, step: 1, message: {}, stream: [] } },
    { type: 'turn/end', seq: 5, data: { turn: 1, reason: { kind: 'error', error: { code: 'TRANSPORT' } } } },
  ])
  assert.deepEqual(tracker.pending(), [])
})

test('a DNS/proxy failure reported as SERVER is recoverable', () => {
  const tracker = createResumeTracker()
  feed(tracker, 's1', failedTurn(
    'SERVER',
    '502 "cannot resolve tunnel destination api.deepseek.com (ENOTFOUND): local name resolution failed and a fresh resolver thread also failed"',
  ))
  const pending = tracker.pending()
  assert.equal(pending.length, 1)
  assert.equal(pending[0].sessionId, 's1')
})

test('a genuine SERVER failure is still ignored', () => {
  const tracker = createResumeTracker()
  feed(tracker, 's1', failedTurn('SERVER', 'internal server error: upstream returned 500'))
  assert.deepEqual(tracker.pending(), [])
})

/**
 * The xdpool gateway reported a dropped socket as `502 ... "code": "server"`
 * with `http 0` because no provider ever answered. Before 0.16.3 this matched
 * no SERVER heuristic, so the failed turn never entered the retry queue and the
 * session stayed stopped after the network came back.
 */
const XDPOOL_TRANSPORT = '502: {"message":"workbuddy upstream server (http 0) after 1 account(s) [张#f9c1dd4e]: transport error: TypeError: fetch failed","type":"server","code":"server"}'

test('a gateway 502 caused by a dropped fetch is recoverable', () => {
  const tracker = createResumeTracker()
  feed(tracker, 's1', failedTurn('SERVER', XDPOOL_TRANSPORT))
  const pending = tracker.pending()
  assert.equal(pending.length, 1)
  assert.equal(pending[0].sessionId, 's1')
})

test('a numeric upstream 5xx is still not recoverable', () => {
  for (const message of [
    '502: {"message":"upstream returned (http 502)","code":"server"}',
    '502 Bad Gateway: upstream provider error',
    '500: internal server error',
  ]) {
    const tracker = createResumeTracker()
    feed(tracker, 's1', failedTurn('SERVER', message))
    assert.deepEqual(tracker.pending(), [], message)
  }
})

test('an llm/retry transport failure makes a later generic SERVER recoverable', () => {
  const tracker = createResumeTracker()
  feed(tracker, 's1', [
    { type: 'turn/start', seq: 1, data: { turn: 1 } },
    { type: 'user/message', seq: 2, surfaceOp: 'append', data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'go' }] } },
    { type: 'step/start', seq: 3, data: { turn: 1, step: 1 } },
    { type: 'assistant/attempt', seq: 4, data: { turn: 1, step: 1, stream: [] } },
    { type: 'llm/retry', seq: 5, data: { retry: 1, failure: { message: 'pi-ai stream idle timeout after 300000ms', code: 'TIMEOUT' } } },
    { type: 'assistant/attempt', seq: 6, data: { turn: 1, step: 1, stream: [] } },
    { type: 'llm/retry', seq: 7, data: { retry: 2, failure: { message: 'gateway exploded', code: 'SERVER' } } },
    { type: 'turn/end', seq: 8, data: { turn: 1, reason: { kind: 'error', error: { code: 'SERVER', message: 'gateway exploded' } } } },
  ])
  const pending = tracker.pending()
  assert.equal(pending.length, 1)
  assert.equal(pending[0].sessionId, 's1')
})

test('transport evidence does not survive a successful step', () => {
  const tracker = createResumeTracker()
  feed(tracker, 's1', [
    { type: 'turn/start', seq: 1, data: { turn: 1 } },
    { type: 'user/message', seq: 2, surfaceOp: 'append', data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'go' }] } },
    { type: 'assistant/attempt', seq: 3, data: { turn: 1, step: 1, stream: [] } },
    { type: 'llm/retry', seq: 4, data: { retry: 1, failure: { message: 'stream idle timeout', code: 'TIMEOUT' } } },
    // The retried attempt then succeeded, so the step closes normally.
    { type: 'assistant/message', seq: 5, data: { turn: 1, step: 1, message: {}, stream: [] } },
    { type: 'assistant/attempt', seq: 6, data: { turn: 1, step: 2, stream: [] } },
    { type: 'turn/end', seq: 7, data: { turn: 1, reason: { kind: 'error', error: { code: 'SERVER', message: 'genuine provider fault' } } } },
  ])
  assert.deepEqual(tracker.pending(), [])
})

test('non-network endings and non-network codes are ignored', () => {
  for (const reason of [
    { kind: 'aborted', reason: { kind: 'user' } },
    { kind: 'blocked' },
    { kind: 'interrupted' },
    { kind: 'max-tokens' },
    { kind: 'error', error: { code: 'RATE_LIMIT' } },
  ]) {
    const tracker = createResumeTracker()
    feed(tracker, 's1', [
      { type: 'turn/start', seq: 1, data: { turn: 1 } },
      { type: 'user/message', seq: 2, surfaceOp: 'append', data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'hi' }] } },
      { type: 'assistant/attempt', seq: 3, data: { turn: 1, step: 1, stream: [] } },
      { type: 'turn/end', seq: 4, data: { turn: 1, reason } },
    ])
    assert.deepEqual(tracker.pending(), [], JSON.stringify(reason))
  }
})

test('an agent-started turn without a human message is not retryable', () => {
  const tracker = createResumeTracker()
  feed(tracker, 's1', [
    { type: 'turn/start', seq: 1, data: { turn: 1 } },
    { type: 'assistant/attempt', seq: 2, data: { turn: 1, step: 1, stream: [] } },
    { type: 'turn/end', seq: 3, data: { turn: 1, reason: { kind: 'error', error: { code: 'TRANSPORT' } } } },
  ])
  assert.deepEqual(tracker.pending(), [])
})

test('a background-job notice turn that lost the connection is resumed as autonomous', () => {
  const tracker = createResumeTracker()
  feed(tracker, 's1', autonomousFailedTurn('tool-jobs'))
  const pending = tracker.pending()
  assert.equal(pending.length, 1)
  assert.equal(pending[0].kind, 'autonomous')
})

test('a scheduled reminder turn that lost the connection is resumed as autonomous', () => {
  const tracker = createResumeTracker()
  feed(tracker, 's1', autonomousFailedTurn('schedule'))
  const pending = tracker.pending()
  assert.equal(pending.length, 1)
  assert.equal(pending[0].kind, 'autonomous')
})

test('context messages alone do not admit a turn', () => {
  const tracker = createResumeTracker()
  feed(tracker, 's1', [
    { type: 'turn/start', seq: 1, data: { turn: 1 } },
    {
      type: 'user/message',
      seq: 2,
      surfaceOp: 'append',
      data: { source: { kind: 'time-context', form: 'snapshot', sections: [] }, content: [{ type: 'text', text: 'now' }] },
    },
    { type: 'assistant/attempt', seq: 3, data: { turn: 1, step: 1, stream: [] } },
    { type: 'turn/end', seq: 4, data: { turn: 1, reason: { kind: 'error', error: { code: 'TRANSPORT' } } } },
  ])
  assert.deepEqual(tracker.pending(), [])
})

test('the plugin continuation prompt keeps the attempt budget', () => {
  const tracker = createResumeTracker({ maxAttempts: 2 })
  feed(tracker, 's1', autonomousFailedTurn())
  tracker.recordSend('s1')
  assert.equal(tracker.pending().length, 0)
  tracker.expectOwnPrompt('s1', 'auto-1')
  feed(tracker, 's1', [
    { type: 'turn/start', seq: 10, data: { turn: 2 } },
    {
      type: 'user/message',
      seq: 11,
      surfaceOp: 'append',
      data: {
        source: { kind: 'user', rpcId: 'auto-1' },
        content: [{ type: 'text', text: AUTONOMOUS_CONTINUATION_TEXT }],
      },
    },
    { type: 'assistant/attempt', seq: 12, data: { turn: 2, step: 1, stream: [] } },
    { type: 'turn/end', seq: 13, data: { turn: 2, reason: { kind: 'error', error: { code: 'TIMEOUT' } } } },
  ])
  const pending = tracker.pending()
  assert.equal(pending.length, 1)
  assert.equal(pending[0].attempts, 1, 'our own prompt is not a human starting a new episode')
  assert.equal(pending[0].kind, 'turn', 'DSH now admits the retried turn, so use the normal empty retry')
  tracker.recordSend('s1')
  assert.deepEqual(tracker.pending(), [], 'the attempt cap still stops after the second send')
})

test('a goal round can be resumed after the network comes back', () => {
  const tracker = createResumeTracker()
  tracker.observe('s1', { type: 'turn/start', seq: 1, data: { turn: 1 } }, { goal: true })
  tracker.observe('s1', { type: 'assistant/attempt', seq: 2, data: { turn: 1, step: 1, stream: [] } })
  tracker.observe('s1', { type: 'turn/end', seq: 3, data: { turn: 1, reason: { kind: 'error', error: { code: 'TIMEOUT' } } } }, { goal: true })
  const pending = tracker.pending()
  assert.equal(pending.length, 1)
  assert.equal(pending[0].kind, 'goal', 'the runner must re-arm the goal, not just retry a prompt')
})

test('the runner hands the goal kind to its retry callback', async () => {
  const tracker = createResumeTracker()
  const kinds = []
  const { instance } = runner({
    tracker,
    retry: async (sessionId, kind) => { kinds.push([sessionId, kind]); return { ok: true } },
  })
  tracker.observe('s1', { type: 'turn/start', seq: 1, data: { turn: 1 } }, { goal: true })
  tracker.observe('s1', { type: 'assistant/attempt', seq: 2, data: { turn: 1, step: 1, stream: [] } })
  tracker.observe('s1', { type: 'turn/end', seq: 3, data: { turn: 1, reason: { kind: 'error', error: { code: 'TRANSPORT' } } } }, { goal: true })
  await instance.tick()
  assert.deepEqual(kinds, [['s1', 'goal']])
})

test('the runner hands the autonomous kind to its retry callback', async () => {
  const tracker = createResumeTracker()
  const calls = []
  const { instance } = runner({
    tracker,
    retry: async (sessionId, kind) => { calls.push([sessionId, kind]); return { ok: true } },
  })
  feed(tracker, 's1', autonomousFailedTurn())
  await instance.tick()
  assert.deepEqual(calls, [['s1', 'autonomous']])
})

test('the host retry message itself counts as admitted input, so a second loss can retry again', () => {
  const tracker = createResumeTracker({ maxAttempts: 3 })
  feed(tracker, 's1', failedTurn())
  tracker.recordSend('s1')
  assert.deepEqual(tracker.pending(), [], 'closed until the retried turn fails')
  feed(tracker, 's1', [
    { type: 'turn/start', seq: 6, data: { turn: 2 } },
    { type: 'user/message', seq: 7, surfaceOp: 'append', data: { source: { kind: 'retry' }, content: [] } },
    { type: 'assistant/attempt', seq: 8, data: { turn: 2, step: 1, stream: [] } },
    { type: 'turn/end', seq: 9, data: { turn: 2, reason: { kind: 'error', error: { code: 'TIMEOUT' } } } },
  ])
  const pending = tracker.pending()
  assert.equal(pending.length, 1)
  assert.equal(pending[0].attempts, 1)
})

test('the attempt cap stops an endless retry loop', () => {
  const tracker = createResumeTracker({ maxAttempts: 2 })
  let seq = 0
  for (let attempt = 0; attempt < 4; attempt += 1) {
    seq += 1
    feed(tracker, 's1', [
      { type: 'turn/start', seq: seq++, data: { turn: attempt } },
      { type: 'user/message', seq: seq++, surfaceOp: 'append', data: { source: { kind: attempt === 0 ? 'user' : 'retry' }, content: attempt === 0 ? [{ type: 'text', text: 'go' }] : [] } },
      { type: 'assistant/attempt', seq: seq++, data: { turn: attempt, step: 1, stream: [] } },
      { type: 'turn/end', seq: seq++, data: { turn: attempt, reason: { kind: 'error', error: { code: 'TRANSPORT' } } } },
    ])
    if (tracker.pending().length === 0) break
    tracker.recordSend('s1')
  }
  assert.equal(tracker.stats().sent, 2)
  assert.deepEqual(tracker.pending(), [])
})

test('a real user message starts a new episode and resets the attempt budget', () => {
  const tracker = createResumeTracker({ maxAttempts: 1 })
  feed(tracker, 's1', failedTurn())
  tracker.recordSend('s1')
  assert.equal(tracker.pending().length, 0)

  feed(tracker, 's1', [
    { type: 'turn/start', seq: 6, data: { turn: 2 } },
    { type: 'user/message', seq: 7, surfaceOp: 'append', data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'try again' }] } },
    { type: 'assistant/attempt', seq: 8, data: { turn: 2, step: 1, stream: [] } },
    { type: 'turn/end', seq: 9, data: { turn: 2, reason: { kind: 'error', error: { code: 'TRANSPORT' } } } },
  ])
  const pending = tracker.pending()
  assert.equal(pending.length, 1)
  assert.equal(pending[0].attempts, 0)
})

test('a stale failure falls out of the window', () => {
  let now = 1_000
  const tracker = createResumeTracker({ windowMs: 60_000, now: () => now })
  feed(tracker, 's1', failedTurn())
  assert.equal(tracker.pending().length, 1)
  now += 61_000
  assert.deepEqual(tracker.pending(), [])
})

test('a rejection forgets the pending retry', () => {
  const tracker = createResumeTracker()
  feed(tracker, 's1', failedTurn())
  tracker.recordRejected('s1', 'session/agent-busy')
  assert.deepEqual(tracker.pending(), [])
  assert.equal(tracker.stats().lastResult, 'failed')
})

test('probeTcp resolves true on connect and false on error or throw', async () => {
  const connect = () => {
    const socket = new EventEmitter()
    socket.setTimeout = () => {}
    socket.destroy = () => {}
    setImmediate(() => socket.emit('connect'))
    return socket
  }
  assert.equal(await probeTcp({ host: 'h', port: 1, createConnection: connect }), true)

  const failing = () => {
    const socket = new EventEmitter()
    socket.setTimeout = () => {}
    socket.destroy = () => {}
    setImmediate(() => socket.emit('error', new Error('ENETUNREACH')))
    return socket
  }
  assert.equal(await probeTcp({ host: 'h', port: 1, createConnection: failing }), false)

  assert.equal(await probeTcp({ host: 'h', port: 1, createConnection: () => { throw new Error('bad') } }), false)
})

function runner(overrides = {}) {
  const tracker = overrides.tracker ?? createResumeTracker({ maxAttempts: 3 })
  const config = {
    autoResume: true,
    autoResumeProbeHost: 'api.deepseek.com',
    autoResumeProbePort: 443,
    autoResumeProbeIntervalMs: 0,
    autoResumeWindowMinutes: 60,
    autoResumeMaxAttempts: 3,
    ...overrides.config,
  }
  const calls = []
  const instance = createAutoResume({
    tracker,
    config,
    log,
    probe: overrides.probe ?? (async () => true),
    retry: overrides.retry ?? (async (sessionId) => {
      calls.push(sessionId)
      return { ok: true }
    }),
    now: overrides.now,
    pollMs: overrides.pollMs,
  })
  return { tracker, config, calls, instance }
}

test('the runner retries once the probe says the network is back', async () => {
  const { tracker, calls, instance } = runner()
  feed(tracker, 's1', failedTurn())
  await instance.tick()
  assert.deepEqual(calls, ['s1'])
  assert.equal(tracker.pending().length, 0)
  assert.equal(instance.view().state, 'idle')
  assert.equal(instance.view().retries, 1)
})

test('the runner does not retry while the network is still down', async () => {
  const { tracker, calls, instance } = runner({ probe: async () => false })
  feed(tracker, 's1', failedTurn())
  await instance.tick()
  assert.deepEqual(calls, [])
  assert.equal(instance.view().state, 'waiting')
})

test('the runner reports a rejection without leaking the pending retry', async () => {
  const { tracker, instance } = runner({ retry: async () => ({ ok: false, reason: 'session/agent-busy' }) })
  feed(tracker, 's1', failedTurn())
  await instance.tick()
  assert.equal(instance.view().state, 'failed')
  assert.equal(instance.view().failure, 'session/agent-busy')
  assert.deepEqual(tracker.pending(), [])
})

test('a disabled runner never probes', async () => {
  let probed = 0
  const { tracker, instance } = runner({
    config: { autoResume: false },
    probe: async () => {
      probed += 1
      return true
    },
  })
  feed(tracker, 's1', failedTurn())
  await instance.tick()
  assert.equal(probed, 0)
  assert.equal(instance.view().state, 'idle')
  assert.equal(instance.view().enabled, false)
})

test('disabling the runner clears the pending retry', () => {
  const { tracker, instance } = runner()
  feed(tracker, 's1', failedTurn())
  instance.setEnabled(false)
  assert.deepEqual(tracker.pending(), [])
})

test('a host sleep does not consume the retry window', async () => {
  let now = 1_000_000
  const tracker = createResumeTracker({ windowMs: 60_000, now: () => now })
  const { instance, calls } = runner({
    tracker,
    now: () => now,
    probe: async () => true,
  })
  await instance.tick()
  feed(tracker, 's1', failedTurn())
  // A closed lid longer than the 60-minute window: every timer was frozen.
  now += 61 * 60_000
  await instance.tick()
  assert.deepEqual(calls, ['s1'], 'the failure survives suspend and retries after waking')
  assert.equal(instance.view().state, 'idle')
})

test('a failure still ages out while the host keeps ticking through the window', async () => {
  let now = 1_000_000
  const tracker = createResumeTracker({ windowMs: 60_000, now: () => now })
  const { instance, calls } = runner({
    tracker,
    now: () => now,
    pollMs: 5_000,
    config: { autoResumeProbeIntervalMs: 15_000 },
    probe: async () => false,
  })
  await instance.tick()
  feed(tracker, 's1', failedTurn())
  for (let elapsed = 0; elapsed <= 61 * 60_000; elapsed += 5_000) {
    now += 5_000
    await instance.tick()
  }
  assert.deepEqual(tracker.pending(), [], 'awake offline time still expires')
  assert.deepEqual(calls, [], 'no retry while the network is down')
  assert.equal(instance.view().state, 'idle')
})
