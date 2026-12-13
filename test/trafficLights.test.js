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

test('zoom stretches to the full work-area width, keeping the aspect ratio, beyond the normal max scale', () => {
  const wa = { x: 0, y: 25, width: 2560, height: 1400 };
  const cur = { x: 1000, y: 800, width: 1153, height: 536 };
  const z = TL.zoomBounds(cur, {}, S.baseSize, wa);
  assert.strictEqual(z.bounds.width, 2560);
  assert.strictEqual(z.bounds.x, 0);
  const b = S.baseSize({});
  assert.ok(Math.abs(z.bounds.height - Math.round(b.height * 2560 / b.width)) <= 1);
  assert.ok(z.scale > S.MAX_SCALE);
  assert.strictEqual(z.bounds.y + z.bounds.height, cur.y + cur.height); // bottom edge kept
  assert.ok(z.bounds.y >= wa.y);
});

test('zoom fits the height when full width would be too tall, and stays inside the work area', () => {
  const wa = { x: 0, y: 0, width: 3000, height: 600 };
  const z = TL.zoomBounds({ x: 10, y: 10, width: 900, height: 420 }, {}, S.baseSize, wa);
  assert.ok(z.bounds.height <= 600);
  assert.ok(z.bounds.width < 3000);
  assert.ok(z.bounds.y >= 0 && z.bounds.y + z.bounds.height <= 600);
});

test('zoom accounts for open panels (calculator with tape)', () => {
  const wa = { x: 100, y: 0, width: 1920, height: 1080 };
  const mode = { calc: 'standard', tape: true };
  const z = TL.zoomBounds({ x: 200, y: 300, width: 1000, height: 500 }, mode, S.baseSize, wa);
  const b = S.baseSize(mode);
  assert.strictEqual(z.bounds.x, 100);
  assert.ok(z.bounds.width <= 1920 && z.bounds.height <= 1080);
  assert.ok(Math.abs(z.bounds.width / z.bounds.height - b.width / b.height) < 0.01);
});

test('renderer has the three dots in macOS colours, upper left, hidden until the Mac layout is known', () => {
  const html = read('renderer/index.html');
  const css = read('renderer/style.css');
  const tl = html.indexOf('id="traffic-lights"');
  assert.ok(tl > 0 && tl < html.indexOf('id="title"'), 'dots come before the title (upper left)');
  assert.ok(/id="traffic-lights" hidden/.test(html));
  for (const k of ['close', 'minimize', 'zoom']) assert.ok(html.includes('data-tl="' + k + '"'), k);
  for (const c of ['#FF5F57', '#FEBC2E', '#28C840']) assert.ok(css.includes(c), c);
  assert.ok(html.indexOf('id="close-btn"') > html.indexOf('id="history-btn"'), 'close button stays at the upper right');
});

test('renderer shows the dots and hides the close button only on the Mac layout', () => {
  const js = read('renderer/renderer.js');
  assert.ok(js.includes("if (!box || style !== 'mac') return;"));
  assert.ok(js.includes("document.getElementById('close-btn').hidden = true;"));
  assert.ok(read('renderer/renderer.js').includes("document.getElementById('close-btn').addEventListener('click', function () { window.osk.quit(); });"));
});

test('red hides, yellow minimizes, green zooms; no macOS full screen', () => {
  const main = read('main.js');
  assert.ok(/which === 'close'\) \{ hideKeyboard\(\)/.test(main));
  assert.ok(main.includes('win.minimize()'));
  assert.ok(main.includes('TL.zoomBounds'));
  assert.ok(!/setFullScreen\(/.test(main));
});

test('Dock menu offers Show Keyboard, Hide Keyboard and Quit', () => {
  const calls = [];
  const menu = P.dockMenuTemplate({ show: () => calls.push('show'), hide: () => calls.push('hide'), quit: () => calls.push('quit') });
  assert.deepStrictEqual(menu.filter((i) => i.type !== 'separator').map((i) => i.label), ['Show Keyboard', 'Hide Keyboard', 'Quit']);
  menu.forEach((i) => { if (i.click) i.click(); });
  assert.deepStrictEqual(calls, ['show', 'hide', 'quit']);
});
