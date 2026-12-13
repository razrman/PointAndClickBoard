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

test('tray menu has Show Keyboard, Hide Keyboard and Quit, wired to the actions', () => {
  const calls = [];
  const actions = { show: () => calls.push('show'), hide: () => calls.push('hide'), quit: () => calls.push('quit') };
  const menu = P.trayMenuTemplate(actions, true);
  assert.deepStrictEqual(menu.filter((i) => i.type !== 'separator').map((i) => i.label), ['Show Keyboard', 'Hide Keyboard', 'Quit']);
  menu.forEach((i) => { if (i.click) i.click(); });
  assert.deepStrictEqual(calls, ['show', 'hide', 'quit']);
});

test('tray menu enables Show when hidden and Hide when visible', () => {
  const vis = P.trayMenuTemplate({}, true);
  assert.strictEqual(vis.find((i) => i.id === 'show').enabled, false);
  assert.strictEqual(vis.find((i) => i.id === 'hide').enabled, true);
  const hid = P.trayMenuTemplate({}, false);
  assert.strictEqual(hid.find((i) => i.id === 'show').enabled, true);
  assert.strictEqual(hid.find((i) => i.id === 'hide').enabled, false);
});

test('Dock menu has Show Keyboard, Hide Keyboard and Quit', () => {
  const calls = [];
  const menu = P.dockMenuTemplate({ show: () => calls.push('show'), hide: () => calls.push('hide'), quit: () => calls.push('quit') });
  assert.deepStrictEqual(menu.filter((i) => i.type !== 'separator').map((i) => i.label), ['Show Keyboard', 'Hide Keyboard', 'Quit']);
  menu.forEach((i) => { if (i.click) i.click(); });
  assert.deepStrictEqual(calls, ['show', 'hide', 'quit']);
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
