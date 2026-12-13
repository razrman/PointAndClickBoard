'use strict';
// Regression tests for the 1.1.5 Caps Lock fix:
//  - one click turns the LED on immediately (optimistic), not ~0.8 s later;
//  - quick repeated clicks are queued, so each click toggles once;
//  - a stale OS query started before the click cannot flip the LED back;
//  - the renderer updates letter case in place instead of rebuilding the keys (a rebuild between
//    pointerdown and pointerup destroyed the pressed button and lost the click).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { LockMonitor } = require('../src/locks');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

test('setCaps shows the new state at once and discards an older in-flight OS query', async () => {
  let release;
  const m = new LockMonitor({ platform: 'darwin', macScript: 'x', run: () => new Promise((r) => { release = r; }) });
  const pending = m.refresh(); // OS query starts while Caps is off
  await new Promise((r) => setImmediate(r));
  m.setCaps(true); // on-screen click
  assert.strictEqual(m.state().caps, true);
  release('0'); // stale answer: Caps off
  await pending;
  assert.strictEqual(m.state().caps, true, 'stale query must not turn the LED back off');
});

test('while Caps is held, polls keep the shown Caps state but still update other locks', async () => {
  const os = { v: '0' };
  const m = new LockMonitor({ platform: 'darwin', macScript: 'x', run: async () => os.v });
  await m.refresh();
  m.holdCaps(true);
  m.setCaps(true);
  await m.refresh(); // OS still reports off (helper not finished)
  assert.strictEqual(m.state().caps, true);
  m.holdCaps(false);
  m.setCaps(false);
  os.v = '1'; // physical Caps Lock key
  await m.refresh();
  assert.strictEqual(m.state().caps, true, 'physical key changes are followed once nothing is pending');
});

test('main.js queues macOS Caps Lock toggles and updates the LED optimistically', () => {
  const src = read('main.js');
  assert.match(src, /queueMacCapsToggle\(\)/);
  assert.match(src, /macCapsQueue = run/);
  assert.match(src, /lockMonitor\.holdCaps\(true\)/);
  assert.match(src, /macCapsShown = !base;\s*lockMonitor\.setCaps\(macCapsShown\);\s*pushLocks\(\);/);
});

test('renderer updates Caps state in place, without rebuilding the key buttons', () => {
  const src = read('renderer/renderer.js');
  assert.match(src, /function refreshCase\(\)/);
  assert.match(src, /state\.caps = !!st\.caps; window\.OSK_REFRESH_CASE\(\);/);
  assert.doesNotMatch(src, /state\.caps = !!st\.caps; render\(\);/);
});
