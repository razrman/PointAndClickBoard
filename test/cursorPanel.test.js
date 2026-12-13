'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const L = require('../src/layouts');

const flat = (rows) => [].concat(...rows).filter(Boolean);
const names = (rows) => flat(rows).map((k) => k.name);

test('main layouts no longer carry arrow keys (they live in the cursor panel)', () => {
  for (const layout of [L.qwerty, L.symbols]) {
    for (const k of flat(layout).filter((k) => k.t === 'key')) {
      assert.ok(!['Left', 'Right', 'Up', 'Down'].includes(k.name), 'arrow still in main layout: ' + k.name);
    }
  }
});

test('cursor panel has the navigation cluster', () => {
  assert.deepStrictEqual(names(L.cursorPanel.nav), ['Insert', 'Home', 'PageUp', 'Delete', 'End', 'PageDown']);
});

test('cursor panel has inverted-T arrows', () => {
  const a = L.cursorPanel.arrows;
  assert.strictEqual(a[0][0], null);
  assert.strictEqual(a[0][1].name, 'Up');
  assert.strictEqual(a[0][2], null);
  assert.deepStrictEqual(a[1].map((k) => k.name), ['Left', 'Down', 'Right']);
});

test('cursor panel has a full numeric keypad with spanning + and Enter and wide 0', () => {
  const n = L.cursorPanel.numpad;
  const all = names(n);
  for (const k of ['NumLock', 'Divide', 'Multiply', 'Subtract', 'Add', 'Decimal', 'NumEnter']) assert.ok(all.includes(k), 'missing ' + k);
  for (let d = 0; d <= 9; d++) assert.ok(all.includes('NumPad' + d), 'missing NumPad' + d);
  assert.strictEqual(flat(n).find((k) => k.name === 'Add').rs, 2);
  assert.strictEqual(flat(n).find((k) => k.name === 'NumEnter').rs, 2);
  assert.strictEqual(flat(n).find((k) => k.name === 'NumPad0').cs, 2);
  const occupiedNext = [0, 0, 0, 0, 0];
  n.forEach((row, i) => {
    let cols = occupiedNext[i];
    for (const k of row) {
      const cs = k.cs || 1;
      cols += cs;
      if (k.rs === 2) occupiedNext[i + 1] += cs;
    }
    assert.strictEqual(cols, 4, 'numpad row ' + i + ' has ' + cols + ' columns');
  });
});

test('every cursor panel key is supported by the injector', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/injector.js'), 'utf8');
  const all = [].concat(names(L.cursorPanel.nav), names(L.cursorPanel.arrows), names(L.cursorPanel.numpad));
  for (const n of all) assert.ok(new RegExp('\\b' + n + ": '").test(src), 'injector missing ' + n);
});

test('the expand toggle and panel exist in the page and the window resizes for them', () => {
  const html = fs.readFileSync(path.join(__dirname, '../renderer/index.html'), 'utf8');
  assert.ok(html.includes('id="cursor-toggle"'));
  assert.ok(html.includes('id="cursor-panel"'));
  const main = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  assert.ok(main.includes("'cursor:toggle'"));
  assert.ok(main.includes('sizeForScale') && require('fs').readFileSync(require('path').join(__dirname, '../src/scale.js'), 'utf8').includes('CURSOR_W'));
});
