'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const P = require('../src/presence');

test('taskbar entry is not skipped (Windows/Linux can pin it)', () => {
  assert.strictEqual(P.skipTaskbar(), false);
});

test('macOS tray uses the template image, Windows/Linux the colour icon', () => {
  assert.strictEqual(P.trayIconName('darwin'), 'trayTemplate.png');
  assert.strictEqual(P.trayIconName('win32'), 'tray.png');
  assert.strictEqual(P.trayIconName('linux'), 'tray.png');
});

test('tray menu has one Show/Hide toggle, Active/Typing mode and Quit', () => {
  const calls = [];
  const actions = { show: () => calls.push('show'), hide: () => calls.push('hide'), quit: () => calls.push('quit'), toggleMode: () => calls.push('mode') };
  const vis = P.trayMenuTemplate(actions, true, false);
  assert.deepStrictEqual(vis.filter((i) => i.type !== 'separator').map((i) => i.label), ['Hide Keyboard', 'Switch to Active Mode', 'Quit']);
  const hid = P.trayMenuTemplate(actions, false, true);
  assert.deepStrictEqual(hid.filter((i) => i.type !== 'separator').map((i) => i.label), ['Show Keyboard', 'Switch to Typing Mode', 'Quit']);
  vis.forEach((i) => { if (i.click) i.click(); });
  hid[0].click();
  assert.deepStrictEqual(calls, ['hide', 'mode', 'quit', 'show']);
});

test('Dock menu has only one Show/Hide toggle (macOS adds Quit)', () => {
  const calls = [];
  const a = { show: () => calls.push('show'), hide: () => calls.push('hide'), quit: () => calls.push('quit') };
  const vis = P.dockMenuTemplate(a, true);
  const hid = P.dockMenuTemplate(a, false);
  assert.deepStrictEqual(vis.map((i) => i.label), ['Hide Keyboard']);
  assert.deepStrictEqual(hid.map((i) => i.label), ['Show Keyboard']);
  vis[0].click(); hid[0].click();
  assert.deepStrictEqual(calls, ['hide', 'show']);
});

test('gear menu is grouped: Hide, Layout, Panels, Tools, Zoom, Help, About, Quit', () => {
  const tpl = P.gearMenuTemplate({}, { visible: true, calc: null });
  const shape = tpl.map((i) => (i.type === 'separator' ? '---' : i.label));
  assert.deepStrictEqual(shape, ['Hide Keyboard', '---', 'Layout', 'Panels', 'Tools', '---', 'Zoom (Full Width, Bottom Third)', '---', 'Help', 'About', '---', 'Quit']);
  const panels = tpl.find((i) => i.label === 'Panels').submenu.map((i) => i.label);
  assert.deepStrictEqual(panels, ['Window Switcher (Left)', 'Cursor Keys and Keypad (Right)', 'Text Editor (Bottom)']);
  const tools = tpl.find((i) => i.label === 'Tools').submenu;
  assert.deepStrictEqual(tools.map((i) => i.label).filter(Boolean), ['Keyboard (Calculator Off)', 'Calculator: Standard', 'Calculator: Scientific', 'Calculator: Programmer', 'Paper Tape']);
  assert.strictEqual(tools[0].checked, true);
  assert.strictEqual(P.gearMenuTemplate({}, { visible: false })[0].label, 'Show Keyboard');
});

test('gear menu leaves out items that a title-bar button already does', () => {
  const all = [];
  const walk = (items) => items.forEach((i) => { if (i.label) all.push(i.label); if (i.submenu) walk(i.submenu); });
  walk(P.gearMenuTemplate({}, {}));
  for (const dup of ['Active Mode', 'Clipboard History', 'Bigger', 'Smaller', 'Reset Size']) {
    assert.ok(!all.some((l) => l.startsWith(dup)), dup);
  }
  // one level of submenus only
  for (const i of P.gearMenuTemplate({}, {})) for (const c of i.submenu || []) assert.ok(!c.submenu, 'no deep nesting');
});

test('macOS app menu bar has only the app, Edit and Help menus', () => {
  const m = P.appMenuTemplate({}, 'On-Screen Keyboard');
  assert.deepStrictEqual(m.map((i) => i.label), ['On-Screen Keyboard', 'Edit', 'Help']);
  assert.deepStrictEqual(m[0].submenu.filter((i) => i.type !== 'separator').map((i) => i.label || i.role), ['About On-Screen Keyboard', 'hide', 'hideOthers', 'unhide', 'Quit On-Screen Keyboard']);
  assert.deepStrictEqual(m[2].submenu.map((i) => i.label), ['On-Screen Keyboard Help', 'On-Screen Keyboard on GitHub']);
});

test('tray icon files exist', () => {
  for (const f of ['trayTemplate.png', 'trayTemplate@2x.png', 'tray.png', 'tray@2x.png']) {
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'renderer', 'assets', f)), f);
  }
});

test('main.js keeps the Dock icon, uses a tray and does not skip the taskbar', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.ok(!/dock\.hide\(/.test(main), 'app.dock.hide() must not be called');
  assert.ok(/skipTaskbar:\s*presence\.skipTaskbar\(\)/.test(main));
  assert.ok(/new Tray\(/.test(main));
  assert.ok(/app\.on\('activate'/.test(main));
  assert.ok(/focusable: false/.test(main), 'window stays non-focusable');
  assert.ok(/opts\.type = 'panel'/.test(main), 'window stays a panel on macOS');
});
