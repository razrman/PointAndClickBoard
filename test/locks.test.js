'use strict';
const test = require('node:test');
const assert = require('node:assert');
const K = require('../src/locks');

test('parse Windows GetKeyState output "num,caps,scroll"', () => {
  assert.deepStrictEqual(K.parseWindows('1,0,1\r\n'), { num: true, caps: false, scroll: true });
  assert.deepStrictEqual(K.parseWindows('0,1,0'), { num: false, caps: true, scroll: false });
  assert.strictEqual(K.parseWindows('garbage'), null);
  assert.strictEqual(K.parseWindows(''), null);
});

test('parse the LED mask from xset q (bit 0 Caps, bit 1 Num, bit 2 Scroll)', () => {
  const out = 'Keyboard Control:\n  auto repeat: on\n  LED mask:  00000003\n';
  assert.deepStrictEqual(K.parseXset(out), { caps: true, num: true, scroll: false });
  assert.deepStrictEqual(K.parseXset('LED mask:  00000004'), { caps: false, num: false, scroll: true });
  assert.deepStrictEqual(K.parseXset('LED mask:  00000000'), { caps: false, num: false, scroll: false });
  assert.strictEqual(K.parseXset('no mask here'), null);
});

test('parse macOS Caps Lock output; Num and Scroll are unknown there', () => {
  assert.deepStrictEqual(K.parseMacCaps('1\n'), { caps: true, num: null, scroll: null });
  assert.deepStrictEqual(K.parseMacCaps('0'), { caps: false, num: null, scroll: null });
  assert.strictEqual(K.parseMacCaps('x'), null);
});

test('OS state wins where known, internal state fills the rest', () => {
  const internal = { num: true, caps: false, scroll: true };
  assert.deepStrictEqual(K.mergeLocks(internal, null), { num: true, caps: false, scroll: true });
  assert.deepStrictEqual(K.mergeLocks(internal, { caps: true, num: null, scroll: null }), { num: true, caps: true, scroll: true });
  assert.deepStrictEqual(K.mergeLocks(internal, { caps: false, num: false, scroll: false }), { num: false, caps: false, scroll: false });
});

test('with Num Lock off the keypad sends navigation keys', () => {
  assert.strictEqual(K.keypadKey('NumPad7', true), 'NumPad7');
  assert.deepStrictEqual(['NumPad7', 'NumPad8', 'NumPad9', 'NumPad4', 'NumPad6', 'NumPad1', 'NumPad2', 'NumPad3', 'NumPad0', 'Decimal'].map((n) => K.keypadKey(n, false)),
    ['Home', 'Up', 'PageUp', 'Left', 'Right', 'End', 'Down', 'PageDown', 'Insert', 'Delete']);
  assert.strictEqual(K.keypadKey('NumPad5', false), 'NumPad5');
  assert.strictEqual(K.keypadKey('Add', false), 'Add');
});

test('monitor: starts with Num Lock on, toggles flip the state, failed queries fall back to internal state', async () => {
  const m = new K.LockMonitor({ platform: 'linux', run: async () => { throw new Error('no xset'); } });
  assert.deepStrictEqual(m.state(), { num: true, caps: false, scroll: false, source: 'internal' });
  m.toggle('num');
  m.toggle('scroll');
  await m.refresh(); await m.refresh(); await m.refresh();
  assert.deepStrictEqual(m.state(), { num: false, caps: false, scroll: true, source: 'internal' });
});

test('monitor: uses the OS state when the query works and toggles relative to it', async () => {
  let mask = '00000002';
  const m = new K.LockMonitor({ platform: 'linux', run: async () => 'LED mask:  ' + mask });
  await m.refresh();
  assert.deepStrictEqual(m.state(), { num: true, caps: false, scroll: false, source: 'os' });
  mask = '00000001';
  await m.refresh();
  assert.deepStrictEqual(m.state(), { num: false, caps: true, scroll: false, source: 'os' });
  m.toggle('caps');
  assert.strictEqual(m.state().caps, false);
});

test('monitor on macOS reads Caps Lock from the helper and keeps Num/Scroll internal', async () => {
  const calls = [];
  const m = new K.LockMonitor({ platform: 'darwin', macScript: '// jxa', run: async (cmd, args) => { calls.push([cmd, args[0], args[1]]); return '1\n'; } });
  await m.refresh();
  assert.deepStrictEqual(m.state(), { num: true, caps: true, scroll: false, source: 'os' });
  assert.deepStrictEqual(calls[0], ['/usr/bin/osascript', '-l', 'JavaScript']);
  m.toggle('num');
  assert.strictEqual(m.state().num, false);
});

test('function row ends with PrtSc, ScrLk, Pause and the injector supports them', () => {
  const L = require('../src/layouts');
  for (const layout of [L.qwerty, L.symbols]) {
    assert.deepStrictEqual(layout[0].filter((k) => k.t !== 'gap').slice(-3).map((k) => k.name), ['Print', 'ScrollLock', 'Pause']);
  }
  const src = require('fs').readFileSync(require('path').join(__dirname, '../src/injector.js'), 'utf8');
  for (const n of ['Print', 'ScrollLock', 'Pause', 'CapsLock', 'NumLock']) assert.ok(src.includes(n + ": '" + n + "'"), n);
});

test('markup has the three LED indicators', () => {
  const html = require('fs').readFileSync(require('path').join(__dirname, '../renderer/index.html'), 'utf8');
  for (const k of ['num', 'caps', 'scroll']) assert.ok(html.includes('data-led="' + k + '"'), k);
});
