'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const L = require('../src/layouts');
const M = require('../src/modifiers');

const flat = (rows) => [].concat(...rows).filter(Boolean);
const ids = (row) => row.map((k) => k.mod || (k.t === 'key' ? k.name : k.t));

test('layout style: macOS gets the Mac layout, Windows and Linux the PC layout, OSK_LAYOUT overrides', () => {
  assert.strictEqual(L.styleFor('darwin'), 'mac');
  assert.strictEqual(L.styleFor('win32'), 'pc');
  assert.strictEqual(L.styleFor('linux'), 'pc');
  assert.strictEqual(L.styleFor('darwin', 'pc'), 'pc');
  assert.strictEqual(L.styleFor('darwin', 'linux'), 'pc');
  assert.strictEqual(L.styleFor('darwin', 'win'), 'pc');
  assert.strictEqual(L.styleFor('win32', 'mac'), 'mac');
  assert.strictEqual(L.styleFor('darwin', 'nonsense'), 'mac');
  assert.strictEqual(L.layoutsFor('mac').style, 'mac');
  assert.strictEqual(L.layoutsFor('pc').style, 'pc');
});

test('label platform follows the OS, and can be forced for screenshots', () => {
  assert.strictEqual(L.labelPlatformFor('darwin'), 'darwin');
  assert.strictEqual(L.labelPlatformFor('win32'), 'win32');
  assert.strictEqual(L.labelPlatformFor('linux'), 'linux');
  assert.strictEqual(L.labelPlatformFor('darwin', 'linux'), 'linux');
  assert.strictEqual(L.labelPlatformFor('darwin', 'win'), 'win32');
  assert.strictEqual(L.labelPlatformFor('darwin', 'pc'), 'win32');
});

test('Mac bottom row: fn, control, option, command, space, command, option', () => {
  const m = L.layoutsFor('mac');
  assert.deepStrictEqual(ids(m.qwerty[m.qwerty.length - 1]), ['layout', 'fn', 'ctrl', 'alt', 'meta', 'space', 'meta', 'alt']);
  assert.deepStrictEqual(ids(m.symbols[m.symbols.length - 1]), ['layout', 'Tab', 'fn', 'ctrl', 'alt', 'meta', 'space', 'meta', 'alt', 'pwgen']);
});

test('PC bottom row: Ctrl, Win/Super, Alt, space, Alt, Win/Super, Menu, Ctrl', () => {
  const p = L.layoutsFor('pc');
  assert.deepStrictEqual(ids(p.qwerty[p.qwerty.length - 1]), ['layout', 'ctrl', 'meta', 'alt', 'space', 'alt', 'meta', 'Menu', 'ctrl']);
  assert.deepStrictEqual(ids(p.symbols[p.symbols.length - 1]), ['layout', 'Tab', 'ctrl', 'meta', 'alt', 'space', 'alt', 'meta', 'Menu', 'ctrl', 'pwgen']);
});

test('Mac labels are Mac-style and lowercase; PC labels are PC-style', () => {
  const labels = (layout) => flat(layout).map((k) => k.label).filter(Boolean);
  const mac = labels(L.layoutsFor('mac').qwerty);
  for (const l of ['delete', 'return', 'tab', 'caps lock', 'shift', 'esc', 'space']) assert.ok(mac.some((x) => x.endsWith(l)), 'mac missing ' + l);
  assert.ok(!mac.includes('PrtSc'));
  const pc = labels(L.layoutsFor('pc').qwerty);
  for (const l of ['Backspace', 'Enter', 'Tab', 'Caps Lock', 'Shift', 'Esc', 'PrtSc', 'ScrLk', 'Pause']) assert.ok(pc.some((x) => x.endsWith(l)), 'pc missing ' + l);
});

test('Mac function row has esc and F1-F15; PC has Esc, F1-F12 and PrtSc/ScrLk/Pause', () => {
  const names = (l) => l.qwerty[0].filter((k) => k.t !== 'gap').map((k) => k.name);
  assert.deepStrictEqual(names(L.layoutsFor('mac')), ['Escape', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12', 'F13', 'F14', 'F15']);
  assert.deepStrictEqual(names(L.layoutsFor('pc')), ['Escape', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12', 'Print', 'ScrollLock', 'Pause']);
});

test('Mac side panel: fn / forward delete, home, end, page up/down, no Insert; numpad with clear and = and no Num Lock', () => {
  const p = L.layoutsFor('mac').cursorPanel;
  assert.deepStrictEqual(p.nav.map((r) => r.map((k) => k.name || k.t)), [['fn', 'Home', 'PageUp'], ['Delete', 'End', 'PageDown']]);
  const n = flat(p.numpad).map((k) => k.name);
  assert.ok(n.includes('Clear') && n.includes('NumPadEqual'));
  assert.ok(!n.includes('NumLock'));
  const pc = L.layoutsFor('pc').cursorPanel;
  assert.deepStrictEqual(flat(pc.nav).map((k) => k.name), ['Insert', 'Home', 'PageUp', 'Delete', 'End', 'PageDown']);
  assert.ok(flat(pc.numpad).some((k) => k.name === 'NumLock'));
});

test('every named key of both styles is supported by the injector', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/injector.js'), 'utf8');
  for (const style of ['mac', 'pc']) {
    const l = L.layoutsFor(style);
    const keys = [].concat(flat(l.qwerty), flat(l.symbols), flat(l.cursorPanel.nav), flat(l.cursorPanel.arrows), flat(l.cursorPanel.numpad));
    for (const k of keys.filter((k) => k.t === 'key')) assert.ok(new RegExp('\\b' + k.name + ": '").test(src), style + ' injector missing ' + k.name);
  }
});

test('Linux Super key uses the Tux image, other platforms do not', () => {
  assert.strictEqual(M.labels('linux').meta.icon, 'penguin');
  assert.strictEqual(M.labels('linux').meta.name, 'Super');
  assert.strictEqual(M.labels('darwin').meta.icon, undefined);
  assert.strictEqual(M.labels('win32').meta.icon, undefined);
  const r = fs.readFileSync(path.join(__dirname, '../renderer/renderer.js'), 'utf8');
  assert.ok(r.includes("img.src = 'assets/tux.svg'"));
  assert.ok(!r.includes('PENGUIN_SVG'), 'hand-drawn penguin should be gone');
  const svg = fs.readFileSync(path.join(__dirname, '../renderer/assets/tux.svg'), 'utf8');
  assert.ok(svg.includes('<svg') && /Tux/.test(svg));
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '../package.json'), 'utf8'));
  assert.ok(pkg.build.files.includes('renderer/**'), 'assets are packaged');
});
