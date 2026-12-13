'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { LockMonitor } = require('../src/locks');
const macCaps = require('../src/macCaps');

function macMonitor(osCaps) {
  return new LockMonitor({ platform: 'darwin', macScript: 'x', run: async () => (osCaps.v ? '1' : '0') });
}

test('bug repro: optimistic toggle + injected Caps Lock (no OS change) + poll never follows the clicks', async () => {
  const osCaps = { v: false };
  const m = macMonitor(osCaps);
  await m.refresh();
  const seq = [];
  for (let i = 0; i < 4; i++) { m.toggle('caps'); await m.refresh(); seq.push(m.state().caps); }
  assert.deepStrictEqual(seq, [false, false, false, false]);
  osCaps.v = true; // OS Caps Lock on: every click ends with the LED on
  const seq2 = [];
  for (let i = 0; i < 3; i++) { m.toggle('caps'); await m.refresh(); seq2.push(m.state().caps); }
  assert.deepStrictEqual(seq2, [true, true, true]);
});

test('fixed macOS path: real toggle (IOKit) then refresh gives on/off/on/off', async () => {
  const osCaps = { v: false };
  const m = macMonitor(osCaps);
  await m.refresh();
  const seq = [];
  for (let i = 0; i < 4; i++) { osCaps.v = !osCaps.v; await m.refresh(); seq.push(m.state().caps); }
  assert.deepStrictEqual(seq, [true, false, true, false]);
});

test('macOS fallback: app-level caps toggles on/off/on/off and follows the physical key when the OS changes', async () => {
  const osCaps = { v: false };
  const m = macMonitor(osCaps);
  m.setCapsFallback(true);
  await m.refresh();
  const seq = [];
  for (let i = 0; i < 4; i++) { m.toggle('caps'); await m.refresh(); seq.push(m.state().caps); }
  assert.deepStrictEqual(seq, [true, false, true, false]);
  osCaps.v = true;
  await m.refresh();
  assert.strictEqual(m.state().caps, true);
  osCaps.v = false;
  await m.refresh();
  assert.strictEqual(m.state().caps, false);
  m.toggle('caps');
  assert.strictEqual(m.state().caps, true);
});

test('Windows/Linux: optimistic toggle agrees with the OS once the injected key has toggled it', async () => {
  for (const platform of ['win32', 'linux']) {
    const os = { caps: false };
    const out = () => platform === 'win32' ? '1,' + (os.caps ? 1 : 0) + ',0' : 'LED mask:  ' + (os.caps ? '00000001' : '00000000');
    const m = new LockMonitor({ platform, run: async () => out() });
    await m.refresh();
    const seq = [];
    for (let i = 0; i < 4; i++) {
      m.toggle('caps');
      os.caps = !os.caps;
      await m.refresh();
      seq.push(m.state().caps);
    }
    assert.deepStrictEqual(seq, [true, false, true, false], platform);
  }
});

test('macOS Num Lock / Scroll Lock are internal and toggle on/off/on reliably', async () => {
  const m = macMonitor({ v: false });
  await m.refresh();
  const n = [], s = [];
  for (let i = 0; i < 3; i++) { m.toggle('num'); await m.refresh(); n.push(m.state().num); }
  for (let i = 0; i < 3; i++) { m.toggle('scroll'); await m.refresh(); s.push(m.state().scroll); }
  assert.deepStrictEqual(n, [false, true, false]);
  assert.deepStrictEqual(s, [true, false, true]);
});

test('caps helper reports null when missing and parses 0/1', async () => {
  assert.strictEqual(await macCaps.runHelper('get', { bin: '/nonexistent/capshelper' }), null);
  assert.strictEqual(await macCaps.runHelper('get', { bin: 'x', run: async () => '1\n' }), true);
  assert.strictEqual(await macCaps.runHelper('get', { bin: 'x', run: async () => '0\n' }), false);
  assert.strictEqual(await macCaps.runHelper('get', { bin: 'x', run: async () => 'error' }), null);
});
