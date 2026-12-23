import assert from 'node:assert/strict'
import test from 'node:test'

import { createActivity } from '../lib/activity.js'

const CONFIG = { includeBackgroundJobs: true, includeMaintenance: true }

test('counts only running sources', () => {
  const activity = createActivity()
  activity.setAgent('s1', true)
  activity.setAgent('s2', false)
  activity.openMaintenance('s1', 'c1')
  activity.setJob('j1', 'running')
  activity.setJob('j2', 'completed')
  activity.setJob('j3', 'stopping')

  assert.deepEqual(activity.counts(CONFIG), { agents: 1, maintenance: 1, jobs: 2 })
  assert.equal(activity.hasWork(CONFIG), true)
})

test('include flags drop sources', () => {
  const activity = createActivity()
  activity.openMaintenance('s1', 'c1')
  activity.setJob('j1', 'running')

  assert.deepEqual(activity.counts({ includeBackgroundJobs: false, includeMaintenance: false }), {
    agents: 0,
    maintenance: 0,
    jobs: 0,
  })
})

test('a stale compaction close does not drop a newer bracket', () => {
  const activity = createActivity()
  activity.openMaintenance('s1', 'c1')
  activity.closeMaintenance('s1', 'c0')
  assert.equal(activity.counts(CONFIG).maintenance, 1)
  activity.closeMaintenance('s1', 'c1')
  assert.equal(activity.counts(CONFIG).maintenance, 0)
})

test('pruning drops brackets older than the limit', () => {
  let now = 0
  const activity = createActivity({ now: () => now })
  activity.openMaintenance('s1', 'c1')
  now = 60 * 60_000 + 1
  activity.openMaintenance('s2', 'c2')
  activity.pruneMaintenance(60)
  assert.equal(activity.counts(CONFIG).maintenance, 1)
})

test('job settle removes work', () => {
  const activity = createActivity()
  activity.setJob('j1', 'running')
  assert.equal(activity.counts(CONFIG).jobs, 1)
  activity.removeJob('j1')
  assert.equal(activity.counts(CONFIG).jobs, 0)
})

test('reset clears every source', () => {
  const activity = createActivity()
  activity.setAgent('s1', true)
  activity.setJob('j1', 'running')
  activity.openMaintenance('s1', 'c1')
  activity.reset()
  assert.deepEqual(activity.counts(CONFIG), { agents: 0, maintenance: 0, jobs: 0 })
})

test('session work follows ownership to jobs and the subagent tree', () => {
  const activity = createActivity()
  activity.setAgent('parent', false)
  activity.setAgent('child', true, 'parent')
  activity.setJob('j1', 'running', 'child')
  activity.openMaintenance('parent', 'c1')

  assert.equal(activity.hasSessionWork('parent', CONFIG), true, 'a running child keeps the parent busy')
  assert.equal(activity.hasSessionWork('other', CONFIG), false, 'another session does not wait for this tree')

  activity.setAgent('child', false)
  assert.equal(activity.hasSessionWork('parent', CONFIG), true, 'an owned job keeps the parent busy after the child idles')
  activity.closeMaintenance('parent', 'c1')
  assert.equal(activity.hasSessionWork('parent', CONFIG), true, 'the owned job is still running')
  activity.removeJob('j1')
  assert.equal(activity.hasSessionWork('parent', CONFIG), false)
})

test('session work respects the maintenance and background-job switches', () => {
  const activity = createActivity()
  activity.openMaintenance('s1', 'c1')
  activity.setJob('j1', 'running', 's1')
  assert.equal(activity.hasSessionWork('s1', CONFIG), true)
  assert.equal(activity.hasSessionWork('s1', { includeMaintenance: false, includeBackgroundJobs: false }), false)
})

test('an unowned job never attaches itself to a session', () => {
  const activity = createActivity()
  activity.setJob('j1', 'running')
  assert.equal(activity.hasSessionWork('s1', CONFIG), false)
  assert.equal(activity.hasWork(CONFIG), true)
})
