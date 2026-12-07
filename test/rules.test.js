import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(fileURLToPath(import.meta.url)) + '/..'
const read = (path) => readFileSync(join(ROOT, path), 'utf8')

test('the project rules document records the release procedure', () => {
  const rules = read('AGENTS.md')
  for (const command of ['npm test', 'node scripts/build-index.mjs', 'scripts/npm-login.py', 'scripts/publish-npm.py', 'git push github main']) {
    assert.ok(rules.includes(command), `AGENTS.md must mention ${command}`)
  }
  assert.ok(rules.includes('不要声称官方推荐'), 'the honesty rule must stay in AGENTS.md')
})

test('the release checklist matches the current tooling', () => {
  const checklist = read('docs/RELEASING.md')
  assert.ok(checklist.includes('scripts/publish-npm.py'), 'checklist must document the PTY publisher')
  assert.ok(checklist.includes('scripts/npm-login.py'), 'checklist must document re-login')
  assert.ok(checklist.includes('build-index.mjs --purge-only'), 'checklist must purge the jsDelivr cache')
  assert.ok(checklist.includes('⌘Q 重启 DSH'), 'checklist must tell users to restart the host')
  assert.ok(!checklist.includes('81 项'), 'stale test counts must not survive')
})

test('the release helper scripts are present and executable', () => {
  for (const path of ['scripts/npm-login.py', 'scripts/publish-npm.py']) {
    assert.ok(existsSync(join(ROOT, path)), `${path} must exist`)
    assert.ok(read(path).startsWith('#!/usr/bin/env python3'), `${path} needs a shebang`)
  }
})
