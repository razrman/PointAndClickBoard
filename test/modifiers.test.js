'use strict';
const test = require('node:test');
const assert = require('node:assert');
const M = require('../src/modifiers');
const L = require('../src/layouts');

const flat = (rows) => [].concat(...rows).filter(Boolean);

test('tap arms a modifier one-shot, a later single tap turns it off', () => {
  const s = M.createState();
  assert.strictEqual(M.tap(s, 'ctrl', 1000), 'once');
  assert.deepStrictEqual(M.active(s), ['ctrl']);
  assert.strictEqual(M.tap(s, 'ctrl', 2000), 'off'); // second tap after the double-tap window
  assert.deepStrictEqual(M.active(s), []);
});

test('double-tap locks the modifier until it is tapped again', () => {
  const s = M.createState();
  M.tap(s, 'meta', 1000);
  assert.strictEqual(M.tap(s, 'meta', 1000 + M.DOUBLE_MS), 'lock');
  assert.strictEqual(M.tap(s, 'meta', 5000), 'off');
  // a double-tap that is too slow is just two single taps: on, then off
  M.tap(s, 'alt', 10000);
  assert.strictEqual(M.tap(s, 'alt', 10000 + M.DOUBLE_MS + 1), 'off');
});

test('modifiers combine and one-shot ones are released after a key, locked ones stay', () => {
  const s = M.createState();
  M.tap(s, 'ctrl', 100);
  M.tap(s, 'meta', 200);
  M.tap(s, 'meta', 300); // lock meta
  M.tap(s, 'alt', 400);
  assert.deepStrictEqual(M.active(s), ['ctrl', 'alt', 'meta']);
  assert.ok(M.anyActive(s));
  M.consume(s);
  assert.deepStrictEqual(M.active(s), ['meta']);
  assert.strictEqual(s.meta, 'lock');
  M.consume(s);
  assert.deepStrictEqual(M.active(s), ['meta']);
  M.clear(s);
  assert.ok(!M.anyActive(s));
});

test('unknown modifier is rejected', () => {
  assert.throws(() => M.tap(M.createState(), 'shift', 1));
});

test('labels are OS aware', () => {
  const mac = M.labels('darwin');
  assert.deepStrictEqual([mac.ctrl.sym + ' ' + mac.ctrl.name, mac.alt.sym + ' ' + mac.alt.name, mac.meta.sym + ' ' + mac.meta.name], ['\u2303 control', '\u2325 option', '\u2318 command']);
  const win = M.labels('win32');
  assert.deepStrictEqual([win.ctrl.name, win.alt.name, win.meta.sym + ' ' + win.meta.name], ['Ctrl', 'Alt', '\u229E Win']);
  const lin = M.labels('linux');
  assert.deepStrictEqual([lin.ctrl.name, lin.alt.name, lin.meta.name], ['Ctrl', 'Alt', 'Super']);
});

test('nut-js key names: Cmd/Win/Super is LeftSuper, Shift is added when asked', () => {
  assert.deepStrictEqual(M.nutNames(['ctrl']), ['LeftControl']);
  assert.deepStrictEqual(M.nutNames(['alt', 'meta']), ['LeftAlt', 'LeftSuper']);
  assert.deepStrictEqual(M.nutNames(['ctrl', 'ctrl'], true), ['LeftShift', 'LeftControl']);
  assert.deepStrictEqual(M.nutNames([], false), []);
  assert.deepStrictEqual(M.nutNames(['bogus']), []);
});

test('characters map to physical keys, shifted symbols add Shift', () => {
  assert.deepStrictEqual(M.charToKey('t'), { key: 'T', shift: false });
  assert.deepStrictEqual(M.charToKey('T'), { key: 'T', shift: true });
  assert.deepStrictEqual(M.charToKey('1'), { key: 'Num1', shift: false });
  assert.deepStrictEqual(M.charToKey('!'), { key: 'Num1', shift: true });
  assert.deepStrictEqual(M.charToKey('?'), { key: 'Slash', shift: true });
  assert.deepStrictEqual(M.charToKey(' '), { key: 'Space', shift: false });
  assert.strictEqual(M.charToKey('\u20AC'), null);
});

test('both layouts have a function row: Esc, F1-F12 grouped in fours', () => {
  for (const layout of [L.qwerty, L.symbols]) {
    const row = layout[0];
    assert.deepStrictEqual(row.filter((k) => k.t !== 'gap').map((k) => k.name), ['Escape', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12', 'Print', 'ScrollLock', 'Pause']);
    assert.deepStrictEqual(row.map((k, i) => (k.t === 'gap' ? i : -1)).filter((i) => i >= 0), [5, 10, 15]);
    // Esc only appears once (moved from the bottom row)
    assert.strictEqual(flat(layout).filter((k) => k.name === 'Escape').length, 1);
  }
});

test('injector knows F1-F12 and presses/releases modifiers around the key', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../src/injector.js'), 'utf8');
  for (let i = 1; i <= 12; i++) assert.ok(src.includes('F' + i + ": 'F" + i + "'"), 'missing F' + i);
  assert.ok(src.includes('pressKey(...keys)') && src.includes('releaseKey(...keys'));
});
