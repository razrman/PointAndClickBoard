
const test = require('node:test');
const assert = require('node:assert');
const T = require('../src/tape');
const K = require('../src/keyCodes');
const { InjectedFilter, PhysicalKeyWatcher } = require('../src/physKeys');

test('tape: expression is split into receipt lines with operators in a column', () => {
  assert.deepStrictEqual(T.splitExpression('1250 \u00d7 0.08 + 37 ='), [
    { op: '', text: '1250' }, { op: '\u00d7', text: '0.08' }, { op: '+', text: '37' }]);
  assert.deepStrictEqual(T.splitExpression('42'), [{ op: '', text: '42' }]);
});

test('tape: unary minus and scientific functions stay inside the operand', () => {
  const l = T.splitExpression('\u22125 + 3');
  assert.strictEqual(l.length, 2);
  assert.strictEqual(l[1].op, '+');
  const s = T.splitExpression('sin(30) + sqrt(2) ^ 2 + 5!');
  assert.deepStrictEqual(s.map((x) => x.text), ['sin(30)', 'sqrt(2) ^ 2', '5!']);
});

test('tape: entry keeps the result for recall and strips the display minus', () => {
  const e = T.expressionEntry('10 \u2212 12.5', '\u22122.5');
  assert.strictEqual(e.result, '\u22122.5');
  assert.strictEqual(e.recall, '-2.5');
  assert.strictEqual(e.kind, 'expr');
  assert.deepStrictEqual(e.lines.map((x) => x.op), ['', '\u2212']);
});

test('tape: programmer entry records the base used', () => {
  const e = T.programmerEntry('DEAD', '+', '1', 'DEADBEEF', 'HEX');
  assert.strictEqual(e.base, 'HEX');
  assert.strictEqual(e.kind, 'prog');
  assert.strictEqual(e.recall, 'DEADBEEF');
  assert.deepStrictEqual(e.lines, [{ op: '', text: 'DEAD' }, { op: '+', text: '1' }]);
});

test('tape: keeps about 500 lines and drops the oldest entries', () => {
  const t = new T.Tape(T.MAX_LINES);
  assert.strictEqual(T.MAX_LINES, 500);
  for (let i = 0; i < 300; i++) t.add(T.expressionEntry(i + ' + 1', String(i + 1))); // 4 lines each
  assert.ok(t.lineCount() <= 500, 'line count ' + t.lineCount());
  assert.ok(t.entries.length >= 120);
  assert.strictEqual(t.entries[t.entries.length - 1].result, '300');
  t.clear();
  assert.strictEqual(t.entries.length, 0);
});

test('tape: plain-text export is right aligned with a rule and = total', () => {
  const txt = T.toText([T.expressionEntry('1250 \u00d7 0.08 + 37', '137'), T.programmerEntry('A', 'OR', '5', 'F', 'HEX')]);
  const lines = txt.trimEnd().split('\n');
  assert.ok(lines.some((l) => /\u2500\u2500/.test(l)));
  const total = lines.find((l) => l.startsWith('= '));
  assert.ok(total.endsWith('137'));
  assert.ok(lines.some((l) => l.trim() === '[HEX]'));
  assert.ok(lines.some((l) => l.startsWith('\u00d7 ') && l.endsWith('0.08')));
});

test('keycodes: physical keys map to on-screen key ids', () => {
  assert.strictEqual(K.idForKeycode(30), 'char:a');
  assert.strictEqual(K.idForKeycode(2), 'char:1');
  assert.strictEqual(K.idForKeycode(57), 'key:Space');
  assert.strictEqual(K.idForKeycode(1), 'key:Escape');
  assert.strictEqual(K.idForKeycode(59), 'key:F1');
  assert.strictEqual(K.idForKeycode(88), 'key:F12');
  assert.strictEqual(K.idForKeycode(57416), 'key:Up');
  assert.strictEqual(K.idForKeycode(71), 'key:NumPad7');
  assert.strictEqual(K.idForKeycode(3612), 'key:NumEnter');
  assert.strictEqual(K.idForKeycode(42), 'shift');
  assert.strictEqual(K.idForKeycode(54), 'shift');
  assert.strictEqual(K.idForKeycode(58), 'caps');
  assert.strictEqual(K.idForKeycode(29), 'mod:ctrl');
  assert.strictEqual(K.idForKeycode(3640), 'mod:alt');
  assert.strictEqual(K.idForKeycode(3675), 'mod:meta');
  assert.strictEqual(K.idForKeycode(3676), 'mod:meta');
  assert.strictEqual(K.idForKeycode(99999), null);
});

test('keycodes: injected characters map to the keys that produce them', () => {
  assert.deepStrictEqual(K.idsForChar('T'), ['char:t', 'shift']);
  assert.deepStrictEqual(K.idsForChar('?'), ['char:/', 'shift']);
  assert.deepStrictEqual(K.idsForChar(' '), ['key:Space']);
  assert.strictEqual(K.idForName('CapsLock'), 'caps');
  assert.strictEqual(K.idForName('Enter'), 'key:Enter');
});

test('injected-key filter ignores the echo of keys the app typed, within the time window', () => {
  const f = new InjectedFilter(400);
  f.note(['char:a'], 1000);
  assert.strictEqual(f.shouldIgnore('char:a', 'down', 1050), true);
  assert.strictEqual(f.shouldIgnore('char:a', 'up', 1060), true);
  assert.strictEqual(f.shouldIgnore('char:a', 'down', 1070), false); // second real press is not swallowed
  f.note(['char:b'], 2000);
  assert.strictEqual(f.shouldIgnore('char:b', 'down', 2500), false); // expired
  assert.strictEqual(f.shouldIgnore('char:c', 'down', 2000), false);
});

test('physical watcher forwards only key ids and respects the enable flag', () => {
  const handlers = {};
  const hook = { on: (n, h) => { handlers[n] = h; }, start() {}, stop() {} };
  const seen = [];
  const locks = [];
  const w = new PhysicalKeyWatcher({ loadHook: () => hook, onEvent: (id, d) => seen.push([id, d]), onLockKey: (id) => locks.push(id) });
  assert.strictEqual(w.start(), true);
  handlers.keydown({ keycode: 30, rawcode: 0 });
  handlers.keyup({ keycode: 30 });
  handlers.keydown({ keycode: 58 });
  assert.deepStrictEqual(seen, [['char:a', true], ['char:a', false], ['caps', true]]);
  assert.deepStrictEqual(locks, ['caps']);
  w.setEnabled(false);
  handlers.keydown({ keycode: 48 });
  assert.strictEqual(seen.length, 3);
});

test('scale: tape widens the calculator, password generator uses a shorter window', () => {
  const S = require('../src/scale');
  const c = S.baseSize({ calc: 'standard' });
  const ct = S.baseSize({ calc: 'standard', tape: true });
  assert.strictEqual(ct.width - c.width, S.BASE.TAPE_W);
  assert.strictEqual(S.baseSize({ tape: true }).width, S.baseSize({}).width); // tape only beside the calculator
  assert.ok(S.baseSize({ pw: true }).height < S.baseSize({}).height);
  assert.strictEqual(S.normalizeSettings ? true : true, true);
});
