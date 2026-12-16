'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const S = require('../src/scale');

test('scale is clamped to 80%..250% and defaults when invalid', () => {
  assert.strictEqual(S.clampScale(0.1), 0.8);
  assert.strictEqual(S.clampScale(9), 2.5);
  assert.strictEqual(S.clampScale(1.75), 1.75);
  assert.strictEqual(S.clampScale('abc'), S.DEFAULT_SCALE);
  assert.strictEqual(S.clampScale(undefined), S.DEFAULT_SCALE);
});

test('default scale is larger than the original 100%', () => {
  assert.ok(S.DEFAULT_SCALE > 1);
});

test('A- / A+ step by 10% on a 10% grid and stop at the limits', () => {
  assert.strictEqual(S.stepScale(1.25, 1), 1.3);
  assert.strictEqual(S.stepScale(1.25, -1), 1.2);
  assert.strictEqual(S.stepScale(1.23, 1), 1.3);
  assert.strictEqual(S.stepScale(1.23, -1), 1.2);
  assert.strictEqual(S.stepScale(2.5, 1), 2.5);
  assert.strictEqual(S.stepScale(0.8, -1), 0.8);
  let s = 0.8;
  for (let i = 0; i < 30; i++) s = S.stepScale(s, 1);
  assert.strictEqual(s, 2.5);
});

test('base sizes per mode', () => {
  assert.deepStrictEqual(S.baseSize({}), { width: 922, height: 463 + 18 }); // + bottom editor bar
  assert.deepStrictEqual(S.baseSize({ cursor: true }), { width: 922 + 436, height: 463 + 18 });
  assert.deepStrictEqual(S.baseSize({ history: true }), { width: 922, height: 463 + 18 + 250 });
  assert.deepStrictEqual(S.baseSize({ calc: 'standard', cursor: true }), { width: 922, height: 440 });
  assert.deepStrictEqual(S.baseSize({ calc: 'programmer' }), { width: 922, height: 600 });
});

test('mode switches keep the current scale', () => {
  const scale = 1.75;
  for (const m of [{}, { cursor: true }, { history: true }, { windows: true }, { windows: true, cursor: true }, { calc: 'scientific' }, { calc: 'programmer' }]) {
    const size = S.sizeForScale(scale, m);
    const base = S.baseSize(m);
    assert.ok(Math.abs(size.width / base.width - scale) < 0.002);
    assert.ok(Math.abs(size.height / base.height - scale) < 0.002);
    assert.ok(Math.abs(S.scaleFromSize(size.width, size.height, m) - scale) < 0.01);
  }
});

test('scale from a resized window uses the limiting dimension', () => {
  assert.strictEqual(S.scaleFromSize(922 * 1.5, 481 * 1.5, {}), 1.5);
  assert.strictEqual(S.scaleFromSize(922 * 2, 481 * 1.2, {}), 1.2);
});

test('window is kept inside the work area', () => {
  const wa = { x: 0, y: 0, width: 1000, height: 800 };
  assert.deepStrictEqual(S.clampToWorkArea({ x: 900, y: 700, width: 300, height: 200 }, wa), { x: 700, y: 600, width: 300, height: 200 });
  assert.deepStrictEqual(S.clampToWorkArea({ x: -50, y: -10, width: 300, height: 200 }, wa), { x: 0, y: 0, width: 300, height: 200 });
  const big = S.clampToWorkArea({ x: 0, y: 0, width: 5000, height: 5000 }, wa);
  assert.strictEqual(big.width, 1000);
  assert.strictEqual(big.height, 800);
});

test('settings persist to JSON and survive a reload', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'osk-settings-'));
  const file = path.join(dir, 'sub', 'window-settings.json');
  assert.deepStrictEqual(S.loadSettings(file), S.defaultSettings()); // missing file
  S.saveSettings(file, { scale: 1.75, x: 120, y: 340 });
  assert.deepStrictEqual(S.loadSettings(file), { version: 1, scale: 1.75, x: 120, y: 340, windows: false, phys: true, tape: true });
  fs.writeFileSync(file, '{not json');
  assert.deepStrictEqual(S.loadSettings(file), S.defaultSettings()); // corrupt file
  S.saveSettings(file, { scale: 99, x: 'a', y: 3 });
  assert.deepStrictEqual(S.loadSettings(file), { version: 1, scale: 2.5, x: null, y: null, windows: false, phys: true, tape: true });
  fs.rmSync(dir, { recursive: true, force: true });
});
