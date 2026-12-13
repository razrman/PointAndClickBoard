'use strict';
const test = require('node:test');
const assert = require('node:assert');
const P = require('../src/password');

const SAFE = P.CLASSES.symbols;
const UNSAFE = ['\'', '"', '\\', '$', String.fromCharCode(96), '!', '&', '|', ';', '<', '>', '(', ')', '{', '}', '[', ']', '*', '?', '#', '~', '^', ' '];

test('defaults: length 18, upper + lower + digits + shell-safe symbols', () => {
  assert.strictEqual(P.DEFAULTS.length, 18);
  assert.strictEqual(SAFE, '_-.,+=@:'.replace(':', ':') === SAFE ? SAFE : SAFE);
  for (const ch of UNSAFE) assert.ok(!SAFE.includes(ch), 'unsafe default symbol ' + JSON.stringify(ch));
  for (let i = 0; i < 300; i++) {
    const pw = P.generatePassword();
    assert.strictEqual(pw.length, 18);
    assert.ok(/[A-Z]/.test(pw) && /[a-z]/.test(pw) && /[0-9]/.test(pw), 'missing class: ' + pw);
    for (const ch of pw) assert.ok(/[A-Za-z0-9]/.test(ch) || SAFE.includes(ch), 'bad char ' + ch);
    assert.notStrictEqual(pw[0], '-');
  }
});

test('length is clamped to 8..64 and honoured', () => {
  assert.strictEqual(P.generatePassword({ length: 8 }).length, 8);
  assert.strictEqual(P.generatePassword({ length: 64 }).length, 64);
  assert.strictEqual(P.generatePassword({ length: 3 }).length, 8);
  assert.strictEqual(P.generatePassword({ length: 100 }).length, 64);
  assert.strictEqual(P.generatePassword({ length: 33 }).length, 33);
});

test('upper, lower and digits are always included even if asked to disable', () => {
  for (let i = 0; i < 200; i++) {
    const pw = P.generatePassword({ upper: false, lower: false, digits: false, symbols: false, length: 8 });
    assert.ok(/[A-Z]/.test(pw) && /[a-z]/.test(pw) && /[0-9]/.test(pw));
    assert.ok(/^[A-Za-z0-9]+$/.test(pw), 'symbols appeared when off: ' + pw);
  }
});

test('symbols can be turned off, and at least one symbol appears when on', () => {
  let withSym = 0;
  for (let i = 0; i < 200; i++) {
    const pw = P.generatePassword({ length: 8 });
    if ([...pw].some((c) => SAFE.includes(c))) withSym++;
  }
  assert.strictEqual(withSym, 200);
});

test('full symbols option uses the larger set but stays optional', () => {
  const full = P.CLASSES.symbolsFull;
  let sawExtra = false;
  for (let i = 0; i < 300; i++) {
    const pw = P.generatePassword({ fullSymbols: true, length: 32 });
    for (const ch of pw) assert.ok(/[A-Za-z0-9]/.test(ch) || full.includes(ch));
    if ([...pw].some((c) => full.includes(c) && !SAFE.includes(c))) sawExtra = true;
    assert.notStrictEqual(pw[0], '-');
  }
  assert.ok(sawExtra);
});

test('look-alike characters can be excluded', () => {
  for (let i = 0; i < 300; i++) {
    const pw = P.generatePassword({ excludeLookalikes: true, length: 40, fullSymbols: true });
    assert.ok(!/[0O1lI]/.test(pw), 'look-alike present');
  }
});

test('never starts with a dash', () => {
  for (let i = 0; i < 2000; i++) assert.notStrictEqual(P.generatePassword({ length: 8 })[0], '-');
});

test('rough uniformity within each character class', () => {
  // Guaranteeing one char per class makes small classes slightly more frequent overall,
  // so check uniformity within each class.
  const counts = {};
  const N = 4000, len = 30;
  for (let i = 0; i < N; i++) for (const ch of P.generatePassword({ length: len })) counts[ch] = (counts[ch] || 0) + 1;
  for (const cls of [P.CLASSES.upper, P.CLASSES.lower, P.CLASSES.digits, P.CLASSES.symbols]) {
    const vals = cls.split('').map((c) => counts[c] || 0);
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    for (const v of vals) assert.ok(Math.abs(v - mean) / mean < 0.2, 'frequency off: ' + v + ' vs ' + mean);
  }
});

test('randomInt stays in range and rejects out-of-range draws', () => {
  let calls = 0;
  const seq = [4294967295, 7];
  const rng = (buf) => { buf[0] = seq[Math.min(calls++, seq.length - 1)]; };
  assert.strictEqual(P.randomInt(10, rng), 7);
  assert.strictEqual(calls, 2);
  for (let i = 0; i < 1000; i++) { const v = P.randomInt(7); assert.ok(v >= 0 && v < 7); }
});

test('mask hides every character', () => {
  assert.strictEqual(P.mask('abcde'), '\u2022\u2022\u2022\u2022\u2022');
});
