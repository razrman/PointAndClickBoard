'use strict';
const test = require('node:test');
const assert = require('node:assert');
const EM = require('../src/editorModel');
const EDMODE = require('../src/editorMode');
const HT = require('../src/humanTyper');
const FA = require('../src/frontApp');
const S = require('../src/scale');
const presence = require('../src/presence');

test('editor model: typing, backspace, delete and caret moves', () => {
  let s = EM.create('');
  for (const ch of 'Helo') s = EM.insert(s, ch);
  s = EM.left(s); s = EM.insert(s, 'l');
  assert.strictEqual(s.text, 'Hello');
  assert.strictEqual(s.focus, 4);
  s = EM.end(s); s = EM.backspace(s);
  assert.strictEqual(s.text, 'Hell');
  s = EM.home(s); s = EM.del(s);
  assert.strictEqual(s.text, 'ell');
  s = EM.backspace(s); // at start: nothing
  assert.strictEqual(s.text, 'ell');
});

test('editor model: select all, selected text, typing replaces the selection', () => {
  let s = EM.create('one two');
  s = EM.selectAll(s);
  assert.strictEqual(EM.selectedText(s), 'one two');
  s = EM.insert(s, 'x');
  assert.strictEqual(s.text, 'x');
  s = EM.create('abcdef', 2);
  s = EM.right(s, true); s = EM.right(s, true);
  assert.strictEqual(EM.selectedText(s), 'cd');
  s = EM.backspace(s);
  assert.strictEqual(s.text, 'abef');
});

test('editor model: up / down keep the column across lines', () => {
  let s = EM.create('abcd\nxy\nlonger', 3);
  s = EM.down(s);
  assert.strictEqual(s.focus, 7); // end of "xy"
  s = EM.down(s);
  assert.strictEqual(s.focus, 10);
  s = EM.up(s); s = EM.up(s);
  assert.strictEqual(s.focus, 2);
});

test('editor model: a suggestion replaces the word being typed and adds one space', () => {
  let s = EM.create('The two dogs barked f');
  s = EM.applySuggestion(s, 'ferociously');
  assert.strictEqual(s.text, 'The two dogs barked ferociously ');
  assert.strictEqual(s.focus, s.text.length);
  s = EM.applySuggestion(s, 'at');
  assert.strictEqual(s.text, 'The two dogs barked ferociously at ');
  let m = EM.create('my fone is here', 6); // caret inside "fone"
  m = EM.applySuggestion(m, 'phone');
  assert.strictEqual(m.text, 'my phone is here');
  assert.strictEqual(m.focus, 9);
  let p = EM.create('Done.');
  p = EM.applySuggestion(p, 'Next');
  assert.strictEqual(p.text, 'Done. Next ');
  assert.strictEqual(EM.currentWord(EM.create('say hel')).word, 'hel');
  assert.strictEqual(EM.textBefore(EM.create('abc def', 3)), 'abc');
});

test('editor model: undo history', () => {
  const h = new EM.History(2);
  h.push(1); h.push(2); h.push(3);
  assert.strictEqual(h.pop(), 3);
  assert.strictEqual(h.pop(), 2);
  assert.strictEqual(h.pop(), null);
});

test('editor panel: opening switches to Active mode and closing restores Typing mode', () => {
  const o = EDMODE.onOpen(false);
  assert.deepStrictEqual(o, { setActive: true, before: false });
  assert.deepStrictEqual(EDMODE.onClose(true, o.before), { setActive: false, before: null });
  // already in Active mode: nothing to switch, and closing leaves Active mode on
  const a = EDMODE.onOpen(true);
  assert.deepStrictEqual(a, { setActive: null, before: null });
  assert.deepStrictEqual(EDMODE.onClose(true, a.before), { setActive: null, before: null });
  // Send already went back to Typing mode: closing changes nothing
  assert.deepStrictEqual(EDMODE.onClose(false, null), { setActive: null, before: null });
});

test('editor panel: key routing', () => {
  assert.strictEqual(EDMODE.keyTarget({ open: true, active: true }), 'editor');
  assert.strictEqual(EDMODE.keyTarget({ open: true, active: false }), 'app');
  assert.strictEqual(EDMODE.keyTarget({ open: false, active: true }), 'app');
  assert.strictEqual(EDMODE.keyTarget({ open: true, active: true, sending: true }), 'app');
  assert.strictEqual(EDMODE.keyTarget({ open: true, active: true, calc: true }), 'app');
});

test('window size: bottom editor bar and panel', () => {
  const base = S.baseSize({});
  assert.strictEqual(S.baseSize({ editor: true }).height, base.height + S.BASE.EDITOR_H);
  assert.strictEqual(S.baseSize({ editor: true }).width, base.width);
  assert.strictEqual(S.baseSize({ calc: 'standard', editor: true }).height, S.BASE.CALC_H); // hidden beside the calculator
});

test('gear menu: Panels has a Text Editor checkbox', () => {
  let toggled = 0;
  const tpl = presence.gearMenuTemplate({ toggleEditor: () => { toggled++; } }, { editor: true });
  const panels = tpl.find((i) => i.label === 'Panels').submenu;
  const ed = panels.find((i) => i.id === 'editor');
  assert.ok(ed && ed.type === 'checkbox' && ed.checked === true);
  ed.click();
  assert.strictEqual(toggled, 1);
});

test('Send: human-like delays (40-150 ms per key, longer after spaces and punctuation)', () => {
  const lo = () => 0, hi = () => 0.999999;
  assert.strictEqual(HT.delayAfter('a', lo), 40);
  assert.ok(HT.delayAfter('a', hi) <= 150);
  assert.ok(HT.delayAfter(' ', lo) > HT.delayAfter('a', lo));
  assert.ok(HT.delayAfter('.', lo) > HT.delayAfter(' ', lo));
  assert.ok(HT.delayAfter('\n', lo) > HT.delayAfter('a', hi));
  for (let i = 0; i < 200; i++) { const d = HT.delayAfter('x'); assert.ok(d >= 40 && d <= 150); }
});

test('Send: newlines become Enter, tabs Tab, everything else is typed exactly (capitals, symbols)', () => {
  const steps = HT.plan('Hi, Bob!\r\nA&b\t$5');
  const shape = steps.map((s) => (s.kind === 'tap' ? '<' + s.key + '>' : s.text)).join('');
  assert.strictEqual(shape, 'Hi, Bob!<Enter>A&b<Tab>$5');
});

test('Send: runs every step in order and can be cancelled mid-way', async () => {
  const typed = [];
  const deps = { typeText: async (c) => { typed.push(c); }, tapKey: async (k) => { typed.push('<' + k + '>'); }, sleep: async () => {}, cancelled: () => false };
  const r = await HT.run(HT.plan('ab\nc'), deps);
  assert.deepStrictEqual(typed, ['a', 'b', '<Enter>', 'c']);
  assert.deepStrictEqual(r, { done: 4, total: 4, cancelled: false });
  const typed2 = [];
  let n = 0;
  const r2 = await HT.run(HT.plan('hello'), { typeText: async (c) => { typed2.push(c); n++; }, tapKey: async () => {}, sleep: async () => {}, cancelled: () => n >= 2 });
  assert.deepStrictEqual(typed2, ['h', 'e']);
  assert.deepStrictEqual(r2, { done: 2, total: 5, cancelled: true });
});

test('Send: remembers the front app (and never the keyboard itself)', async () => {
  assert.deepStrictEqual(FA.parseCapture('darwin', '{"pid":42,"bundleId":"com.apple.TextEdit","name":"TextEdit"}', 7),
    { platform: 'darwin', pid: 42, app: 'TextEdit', bundleId: 'com.apple.TextEdit', title: '' });
  assert.strictEqual(FA.parseCapture('darwin', '{"pid":7}', 7), null);
  assert.deepStrictEqual(FA.parseCapture('win32', '  132456\r\n', 7), { platform: 'win32', nativeId: 132456, title: '' });
  assert.strictEqual(FA.parseCapture('linux', 'garbage', 7), null);
  const calls = [];
  const fa = FA.createFrontApp({ platform: 'darwin', ownPid: 1, run: async (cmd, args) => { calls.push(args); return '{"pid":99,"bundleId":"x","name":"X"}'; } });
  const e = await fa.capture();
  assert.strictEqual(e.pid, 99);
  assert.strictEqual(await fa.restore(e), true);
  assert.strictEqual(calls[1][calls[1].length - 1], '99');
  assert.strictEqual(await fa.restore(null), false);
});
