import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const client = readFileSync(join(ROOT, 'client.js'), 'utf8')

test('cost cards reuse the host statistics-dialog anchoring numbers', () => {
  // Host rules measured in the shipped bundle:
  //   top: max(12px, calc(anchor(bottom) + 4px))   (opened below)
  //   opposite/above flip: calc(anchor(top) + 8px) with 12px viewport margin
  assert.match(client, /\.dsc-anchored\{[^}]*position-anchor:--dsh-dsc-anchor/u)
  assert.match(client, /\.dsc-anchored\{[^}]*anchor\(bottom\) \+ 4px/u)
  assert.match(client, /@position-try --dsh-dsc-above\{[^}]*anchor\(top\) \+ 8px/u)
  assert.match(client, /@position-try --dsh-dsc-wide\{[^}]*right:12px/u)
})

test('anchoring falls back to host-calibrated JS geometry', () => {
  assert.match(client, /function costAnchorSupported\(\)/u)
  assert.match(client, /function markCostAnchor\(element\)/u)
  // fallback panel: margin 12, below gap 4, above gap 8
  const fallback = client.slice(client.indexOf('function costPanelStyle'))
  assert.match(fallback, /const margin = 12/u)
  assert.match(fallback, /rect\.bottom \+ 4/u)
  assert.match(fallback, /rect\.top - 4/u)
  // tips use the same 4/8 convention
  const tip = client.slice(client.indexOf('function costTipRect'), client.indexOf('function costPanelStyle'))
  assert.match(tip, /rect\.top - 4/u)
  assert.match(tip, /rect\.bottom \+ 4/u)
  // every opener marks its trigger as the anchor and both panels opt into it
  assert.ok(client.includes("markCostAnchor(event.currentTarget)"))
  assert.ok(client.includes("'dsc-panel dsc-anchored'"))
})


test('dialogs are positioned from the raw trigger rect, not the tooltip rect', () => {
  assert.match(client, /function costTriggerRect\(event\)/u)
  const dialogOpens = client.match(/onClick: \(event\) => .*set(?:Dialog|Open)\([^)]*\)/gu) ?? []
  assert.ok(dialogOpens.length >= 3, `expected the three cost dialog triggers, got ${dialogOpens.length}`)
  for (const line of dialogOpens) {
    assert.match(line, /set(?:Dialog|Open)\(costTriggerRect\(event\)\)/u, `dialog opener must use costTriggerRect: ${line}`)
  }
  assert.ok(!client.includes('setDialog(costTipRect(event))'), 'tooltip rect must not position a dialog')
})
