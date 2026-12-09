import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

const panel = readFileSync(new URL('../client/src/50-panel.js', import.meta.url), 'utf8')
const sounds = readFileSync(new URL('../client/src/51-sounds.js', import.meta.url), 'utf8')

test('the sound-management back button can return to the main panel', () => {
  // Regression: SoundsView was extracted from Panel but the view-state setter
  // was not passed along, so clicking the back icon threw a ReferenceError and
  // the secondary view stayed on screen.
  assert.ok(sounds.includes('t, rtl, viewDir, setViewDir, panelRef, store'), 'SoundsView must destructure setViewDir')
  assert.ok(sounds.includes("setViewDir('back')"), 'the back icon must change the slide direction')
  assert.ok(sounds.includes('store.set({ sounds: false })'), 'the back icon must leave the sounds view')
  assert.match(panel, /h\(SoundsView, \{\s*t, rtl, viewDir, setViewDir, panelRef/u, 'Panel must pass setViewDir into SoundsView')
})
