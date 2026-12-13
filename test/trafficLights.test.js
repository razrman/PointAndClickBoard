'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const TL = require('../src/trafficLights');
const S = require('../src/scale');
const P = require('../src/presence');
const L = require('../src/layouts');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

test('dots are shown only on the Mac layout', () => {
  assert.strictEqual(TL.showTrafficLights('mac'), true);
  assert.strictEqual(TL.showTrafficLights('pc'), false);
  assert.strictEqual(TL.showTrafficLights(L.styleFor('darwin')), true);
  assert.strictEqual(TL.showTrafficLights(L.styleFor('win32')), false);
  assert.strictEqual(TL.showTrafficLights(L.styleFor('linux')), false);
  assert.strictEqual(TL.showTrafficLights(L.styleFor('darwin', 'pc')), false);
});

test('zoom spans the full work-area width, docked at the bottom, height 1/3 of the work area (3440-wide display)', () => {
  const wa = { x: 0, y: 25, width: 3440, height: 1415 };
  const cur = { x: 1000, y: 800, width: 1153, height: 536 };
  const z = TL.zoomBounds(cur, {}, S.baseSize, wa);
  assert.strictEqual(z.bounds.width, 3440);
  assert.strictEqual(z.bounds.x, 0);
  assert.strictEqual(z.bounds.height, Math.round(1415 / 3));
  assert.strictEqual(z.bounds.y + z.bounds.height, wa.y + wa.height); // docked at the bottom
  const base = S.baseSize({});
  assert.ok(Math.abs(z.vscale - z.bounds.height / base.height) < 1e-9);
  // laid out at layoutWidth CSS px, then zoomed vertically: fills the full width
  assert.ok(Math.abs(z.layoutWidth * z.vscale - z.bounds.width) < 1e-6);
  assert.ok(z.layoutWidth > base.width); // keys stretch horizontally
});

test('zoom on a display with a non-zero origin stays inside that display', () => {
  const wa = { x: -1920, y: 0, width: 1920, height: 1080 };
  const z = TL.zoomBounds({ x: -1000, y: 300, width: 900, height: 420 }, {}, S.baseSize, wa);
  assert.strictEqual(z.bounds.x, -1920);
  assert.strictEqual(z.bounds.width, 1920);
  assert.strictEqual(z.bounds.height, 360);
  assert.strictEqual(z.bounds.y, 720);
});

test('zoom keeps the full width and bottom third when panels are open', () => {
  const wa = { x: 100, y: 0, width: 1920, height: 1080 };
  const mode = { calc: 'standard', tape: true };
  const z = TL.zoomBounds({ x: 200, y: 300, width: 1000, height: 500 }, mode, S.baseSize, wa);
  assert.strictEqual(z.bounds.x, 100);
  assert.strictEqual(z.bounds.width, 1920);
  assert.strictEqual(z.bounds.height, 360);
  assert.ok(Math.abs(z.layoutWidth * z.vscale - 1920) < 1e-6);
});

test('zoomed layout stretches the keyboard horizontally', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'style.css'), 'utf8');
  assert.match(css, /body\.zoomed #left \{[^}]*flex: 1 1 auto/);
  const r = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'renderer.js'), 'utf8');
  assert.match(r, /document\.body\.classList\.toggle\('zoomed', stretched\)/);
});

test('red hides, yellow minimizes, green zooms; no macOS full screen', () => {
  const main = read('main.js');
  assert.ok(/which === 'close'\) \{ hideKeyboard\(\)/.test(main));
  assert.ok(main.includes('win.minimize()'));
  assert.ok(main.includes('TL.zoomBounds'));
  assert.ok(!/setFullScreen\(/.test(main));
});

test('Dock menu offers only the Show/Hide toggle', () => {
  const menu = P.dockMenuTemplate({}, true);
  assert.deepStrictEqual(menu.map((i) => i.label), ['Hide Keyboard']);
});
