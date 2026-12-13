'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { getPlatformInfo, shortcutFor, allShortcuts } = require('../src/platform');

test('macOS uses Cmd with the command symbol', () => {
  const i = getPlatformInfo('darwin');
  assert.strictEqual(i.id, 'mac');
  assert.strictEqual(i.modifier, 'Cmd');
  assert.strictEqual(i.modKeyName, 'LeftSuper');
  assert.strictEqual(shortcutFor('copy', 'darwin').label, '\u2318C');
});

test('Windows and Linux use Ctrl', () => {
  for (const p of ['win32', 'linux', 'freebsd']) {
    const i = getPlatformInfo(p);
    assert.strictEqual(i.modifier, 'Ctrl');
    assert.strictEqual(i.modKeyName, 'LeftControl');
    assert.strictEqual(shortcutFor('paste', p).label, 'Ctrl+V');
  }
  assert.strictEqual(getPlatformInfo('win32').id, 'win');
  assert.strictEqual(getPlatformInfo('linux').id, 'linux');
});

test('all five actions map to the right letters', () => {
  const want = { undo: 'Z', cut: 'X', copy: 'C', paste: 'V', selectAll: 'A' };
  for (const [a, k] of Object.entries(want)) {
    assert.strictEqual(shortcutFor(a, 'linux').keyName, k);
    assert.strictEqual(shortcutFor(a, 'darwin').keyName, k);
  }
});

test('unknown action throws', () => {
  assert.throws(() => shortcutFor('bogus', 'linux'));
});

test('allShortcuts lists five labelled buttons in order', () => {
  const l = allShortcuts('darwin');
  assert.deepStrictEqual(l.map((s) => s.action), ['undo', 'cut', 'copy', 'paste', 'selectAll']);
  assert.deepStrictEqual(l.map((s) => s.label), ['\u2318Z', '\u2318X', '\u2318C', '\u2318V', '\u2318A']);
  assert.strictEqual(allShortcuts('win32')[4].label, 'Ctrl+A');
});

