import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const index = JSON.parse(readFileSync(new URL('../market/index.json', import.meta.url), 'utf8'))
const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

test('the index is format 1 and lists exactly this package', () => {
  assert.equal(index.format, 1)
  assert.equal(index.plugins.length, 1)
  assert.equal(index.plugins[0].name, manifest.name)
})

test('the listed version matches the manifest', () => {
  const versions = index.plugins[0].versions
  assert.equal(versions.length, 1)
  assert.equal(versions[0].version, manifest.version)
  assert.ok(Number.isInteger(versions[0].publishTimestamp))
})

test('the entry can be installed from npm and declares the DSH range', () => {
  const version = index.plugins[0].versions[0]
  assert.equal(version.source.type, 'npm')
  assert.equal(version.engines.dsh, manifest.engines.dsh)
})

test('display metadata is complete and points at absolute URLs', () => {
  const plugin = index.plugins[0]
  assert.ok(plugin.title.en && plugin.title.zh)
  assert.ok(plugin.description.en && plugin.description.zh)
  assert.match(plugin.icon, /^https:\/\//)
  assert.match(plugin.repository.url, /^https:\/\//)
  assert.ok(index.metadata.categories[plugin.metadata.category])
})
