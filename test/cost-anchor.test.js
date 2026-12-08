import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { readClientSource } from './helpers/client-source.js'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const client = readClientSource()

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
  // fallback panel: margin 12, gap 4 on both sides (matches the dock statistics dialogs)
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
  // Each opener toggles (second click closes), so the rect resolution sits
  // inside the functional setState updater.
  assert.ok(client.includes('const rect = costTriggerRect(event)'))
  assert.ok(client.includes('const rect = dialogRect(event)'))
  assert.ok(client.includes('const rect = costDockRect(costTriggerRect(event))'))
  assert.ok(client.includes('setDialog((current) => (current === null ? rect : null))'))
  assert.ok(client.includes('setOpen((current) => (current === null ? rect : null))'))
  assert.ok(client.includes('const dialogRect = (event) =>'))
  assert.ok(client.includes('const base = costTriggerRect(event)'))
  assert.ok(!client.includes('setDialog(costTipRect(event))'), 'a tooltip rect must not position a dialog')
  assert.ok(!client.includes('setOpen(costTipRect(event))'), 'a tooltip rect must not position a dialog')
})


test('the action-row card aligns to the host usage button, with spacing around the amount', () => {
  // The bare amount is shorter than the usage pill, so anchoring to its own rect
  // pushed the card off the host dialog's baseline.
  assert.ok(client.includes('const [rowAnchor, setRowAnchor] = React.useState(null)'))
  assert.ok(client.includes('setRowAnchor(usage)'))
  assert.ok(client.includes('const dialogRect = (event) =>'))
  assert.ok(client.includes('rowAnchor.getBoundingClientRect'))
  // spacing between the amount and the adjacent usage pill
  assert.match(client, /\.dsc-inline-slot\{[^}]*margin-inline-start:8px/u)
  assert.match(client, /\.dsc-pill\{[^}]*margin-inline-start:8px/u)
})


test('the dock cost card shares the host usage control baseline', () => {
  assert.ok(client.includes('data-composer-stat="usage"'), 'dock anchor must resolve the host usage control')
  assert.ok(client.includes('costDockRect(costTriggerRect(event))'), 'dock dialog must use the shared vertical anchor')
})
