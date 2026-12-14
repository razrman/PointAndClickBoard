'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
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

test('editor: isTypingWord is true only while a word is being typed', () => {
  const at = (text) => ({ text, anchor: text.length, focus: text.length });
  assert.strictEqual(EM.isTypingWord(at('')), false);
  assert.strictEqual(EM.isTypingWord(at('The two dogs barked ')), false);
  assert.strictEqual(EM.isTypingWord(at('The two dogs barked f')), true);
  assert.strictEqual(EM.isTypingWord(at('fone')), true);
  assert.strictEqual(EM.isTypingWord(at("don'")), true);
  assert.strictEqual(EM.isTypingWord(at('abc12')), false);
  assert.strictEqual(EM.isTypingWord({ text: 'The dogs', anchor: 4, focus: 4 }), false);
  assert.strictEqual(EM.isTypingWord({ text: 'The dogs', anchor: 5, focus: 5 }), true);
});

test('carousel: no paging buttons, at most 5 suggestions, mid-word or strong next words', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'index.html'), 'utf8');
  const js = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'editor.js'), 'utf8');
  assert.ok(!/ed-prev|ed-next/.test(html + js), 'paging buttons removed');
  assert.ok(/isTypingWord/.test(js));
  assert.ok(/isAfterSpace/.test(js));
  assert.ok(/limit: 5/.test(js));
});

test('editor: isAfterSpace is true after a space following a word, not on an empty editor or line start', () => {
  const at = (text) => ({ text, anchor: text.length, focus: text.length });
  assert.strictEqual(EM.isAfterSpace(at('Walked to ')), true);
  assert.strictEqual(EM.isAfterSpace(at('walked to')), false);
  assert.strictEqual(EM.isAfterSpace(at('')), false);
  assert.strictEqual(EM.isAfterSpace(at('First.\n')), false);
  assert.strictEqual(EM.isAfterSpace(at('First.\n ')), false);
});

test('editor: Tab / Shift+Tab move the highlight, Enter accepts it; empty bar keeps normal Tab and Enter', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'editor.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'style.css'), 'utf8');
  const tab = js.slice(js.indexOf("case 'Tab': {"), js.indexOf("case 'Space'"));
  assert.ok(tab.includes('moveHighlight(shift ? -1 : 1)'), 'Tab moves forward, Shift+Tab back');
  assert.ok(tab.includes("insert(st, '" + String.fromCharCode(92) + "t')"), 'empty bar inserts a tab');
  assert.ok(!tab.includes('.click()'), 'Tab no longer accepts a word');
  const ent = js.slice(js.indexOf("case 'Enter': case 'NumEnter': {"), js.indexOf("case 'Escape'"));
  assert.ok(ent.includes('sugButtons()[sugIndex]') && ent.includes('pick.click()'), 'Enter accepts the highlighted word');
  assert.ok(ent.includes("insert(st, '" + String.fromCharCode(92) + "n')"), 'empty bar inserts a newline');
  assert.ok(js.includes('sugIndex = (sugIndex + dir + n) % n'), 'highlight cycles around');
  assert.ok(js.includes('sugIndex = 0; // a new list'), 'typing resets the highlight to the first word');
  assert.ok(js.includes(String.fromCharCode(92) + "u21b5"), 'highlighted word shows the Enter hint');
  assert.ok(!js.includes("hint.textContent = 'Tab'"), 'no Tab hint');
  assert.ok(css.includes('.ed-sug.first') && css.includes('.ed-tabhint'));
  const st = { text: 'The two dogs barked f', anchor: 21, focus: 21 };
  assert.strictEqual(EM.applySuggestion(st, 'ferociously').text, 'The two dogs barked ferociously ');
});

test('editor: Esc dismisses the suggestions so Tab inserts a tab; suggestions return on the next letter; Esc still cancels Send first', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'editor.js'), 'utf8');
  assert.ok(js.includes("case 'Escape': dismissSugs(); break;"), 'on-screen Esc dismisses');
  const kd = js.slice(js.indexOf("document.addEventListener('keydown'"));
  const stop = kd.indexOf("e.key === 'Escape' && sending");
  const dismiss = kd.indexOf("e.key === 'Escape' && wants()");
  assert.ok(stop >= 0 && dismiss > stop, 'Send cancel is checked before dismissing');
  assert.ok(js.includes('EM.isTypingWord(st) && !sugDismissed'));
  assert.ok(js.includes('!dismissedNow && EM.isAfterSpace(st)'));
  assert.ok(/sugDismissed = false;/.test(js.slice(js.indexOf('function char('))), 'a typed letter brings suggestions back');
});
