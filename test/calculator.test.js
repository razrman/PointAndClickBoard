'use strict';
const test = require('node:test');
const assert = require('node:assert');
const C = require('../src/calculator');
const ev = (s, o) => C.evaluate(s, o);
const close = (a, b, eps) => assert.ok(Math.abs(a - b) < (eps || 1e-10), a + ' != ' + b);

test('arithmetic precedence and associativity', () => {
  assert.strictEqual(ev('2+3*4'), 14);
  assert.strictEqual(ev('(2+3)*4'), 20);
  assert.strictEqual(ev('2^3^2'), 512); // right associative
  assert.strictEqual(ev('-2^2'), -4);
  assert.strictEqual(ev('10-2-3'), 5);
  assert.strictEqual(ev('20/4/5'), 1);
  assert.strictEqual(ev('2\u00d73+\u22121'), 5); // unicode operators
  close(ev('50%*200'), 100);
  assert.strictEqual(ev('2(3+4)'), 14); // implicit multiplication
  assert.strictEqual(ev('2\u03c0') > 6.28 && ev('2\u03c0') < 6.29, true);
});

test('errors are reported, not executed', () => {
  assert.throws(() => ev('2+'));
  assert.throws(() => ev('(2+3'));
  assert.throws(() => ev('process.exit(1)'));
  assert.throws(() => ev('constructor'));
  assert.strictEqual(ev('1/0'), Infinity);
});

test('scientific functions in degrees and radians', () => {
  close(ev('sin(30)'), 0.5);
  close(ev('cos(60)'), 0.5);
  close(ev('tan(45)'), 1);
  close(ev('sin(pi/2)', { angle: 'rad' }), 1);
  close(ev('asin(1)'), 90);
  close(ev('acos(0)'), 90);
  close(ev('atan(1)'), 45);
  close(ev('asin(1)', { angle: 'rad' }), Math.PI / 2);
});

test('powers, roots, logs, factorial, constants', () => {
  assert.strictEqual(ev('sqr(7)'), 49);
  assert.strictEqual(ev('2^10'), 1024);
  assert.strictEqual(ev('sqrt(81)'), 9);
  close(ev('root(3,27)'), 3);
  close(ev('root(3,-8)'), -2);
  close(ev('inv(4)'), 0.25);
  close(ev('log(1000)'), 3);
  close(ev('ln(e)'), 1);
  close(ev('exp(1)'), Math.E);
  assert.strictEqual(ev('exp10(3)'), 1000);
  assert.strictEqual(ev('5!'), 120);
  assert.strictEqual(ev('0!'), 1);
  assert.throws(() => ev('(-1)!'));
  assert.throws(() => ev('2.5!'));
  close(ev('e'), Math.E);
  assert.strictEqual(ev('2.5E3'), 2500);
  close(ev('sin(30) + sqrt(2) ^ 2 + 5!'), 122.5);
});

test('formatNumber', () => {
  assert.strictEqual(C.formatNumber(0.1 + 0.2), '0.3');
  assert.strictEqual(C.formatNumber(1 / 0), '\u221e');
  assert.strictEqual(C.formatNumber(NaN), 'Error');
});

test('base conversions and live display in all bases', () => {
  assert.strictEqual(C.parseInBase('DEADBEEF', 'HEX'), 0xdeadbeefn);
  assert.strictEqual(C.parseInBase('755', 'OCT'), 493n);
  assert.strictEqual(C.parseInBase('1010', 'BIN'), 10n);
  assert.strictEqual(C.formatBase(0xdeadbeefn, 32, 16), 'DEADBEEF');
  assert.strictEqual(C.formatBase(0xdeadbeefn, 32, 10), '-559038737');
  assert.strictEqual(C.formatBase(0xdeadbeefn, 32, 8), '33653337357');
  assert.strictEqual(C.formatBase(10n, 8, 2), '0000 1010');
  assert.throws(() => C.parseInBase('2', 'BIN'));
  assert.throws(() => C.parseInBase('9', 'OCT'));
  assert.throws(() => C.parseInBase('G', 'HEX'));
});

test('digit validity per base', () => {
  assert.strictEqual(C.digitValid('1', 'BIN'), true);
  assert.strictEqual(C.digitValid('2', 'BIN'), false);
  assert.strictEqual(C.digitValid('7', 'OCT'), true);
  assert.strictEqual(C.digitValid('8', 'OCT'), false);
  assert.strictEqual(C.digitValid('9', 'DEC'), true);
  assert.strictEqual(C.digitValid('A', 'DEC'), false);
  assert.strictEqual(C.digitValid('F', 'HEX'), true);
  assert.strictEqual(C.digitValid('f', 'HEX'), true);
});

test('word sizes, overflow wrap and two\'s complement', () => {
  assert.strictEqual(C.toWord(256n, 8), 0n);
  assert.strictEqual(C.toWord(255n, 8), 255n);
  assert.strictEqual(C.signedValue(255n, 8), -1n);
  assert.strictEqual(C.signedValue(127n, 8), 127n);
  assert.strictEqual(C.signedValue(128n, 8), -128n);
  assert.strictEqual(C.toWord(-1n, 16), 0xffffn);
  assert.strictEqual(C.signedValue(0x80000000n, 32), -2147483648n);
  assert.strictEqual(C.toWord(1n << 64n, 64), 0n);
  assert.strictEqual(C.signedValue((1n << 64n) - 1n, 64), -1n);
  assert.strictEqual(C.bitwise('ADD', 250n, 10n, 8), 4n); // overflow wraps
  assert.strictEqual(C.bitwise('SUB', 0n, 1n, 8), 255n);
  assert.strictEqual(C.signedValue(C.bitwise('SUB', 0n, 1n, 8), 8), -1n);
  assert.strictEqual(C.bitwise('MUL', 32n, 8n, 8), 0n);
  assert.strictEqual(C.signedValue(C.bitwise('DIV', C.toWord(-7n, 8), 2n, 8), 8), -3n);
  assert.throws(() => C.bitwise('DIV', 1n, 0n, 8));
});

test('bitwise operations and shifts', () => {
  assert.strictEqual(C.bitwise('AND', 0b1100n, 0b1010n, 8), 0b1000n);
  assert.strictEqual(C.bitwise('OR', 0b1100n, 0b1010n, 8), 0b1110n);
  assert.strictEqual(C.bitwise('XOR', 0b1100n, 0b1010n, 8), 0b0110n);
  assert.strictEqual(C.bitwise('NOT', 0n, undefined, 8), 255n);
  assert.strictEqual(C.bitwise('NOT', 0xf0n, undefined, 8), 0x0fn);
  assert.strictEqual(C.bitwise('SHL', 1n, 7n, 8), 128n);
  assert.strictEqual(C.bitwise('SHL', 1n, 8n, 8), 0n); // shifted out of the word
  assert.strictEqual(C.bitwise('SHR', 128n, 7n, 8), 1n);
  assert.strictEqual(C.bitwise('MOD', 17n, 5n, 8), 2n);
  assert.throws(() => C.bitwise('MOD', 1n, 0n, 8));
});

test('Base64 round trips including non-ASCII', () => {
  assert.strictEqual(C.base64Encode('Hello, world!'), 'SGVsbG8sIHdvcmxkIQ==');
  assert.strictEqual(C.base64Encode('Hello, caf\u00e9 \u2713'), 'SGVsbG8sIGNhZsOpIOKckw==');
  for (const s of ['', 'a', 'ab', 'abc', 'Hello, caf\u00e9 \u2713', '\u{1F512} lock \u65e5\u672c\u8a9e', 'line1\nline2\ttab']) {
    assert.strictEqual(C.base64Decode(C.base64Encode(s)), s);
  }
  assert.throws(() => C.base64Decode('!!!!'));
  assert.strictEqual(C.wordToBase64(0x41424344n, 32), 'QUJDRA==');
  assert.strictEqual(C.wordToBase64(0xffn, 8), '/w==');
  assert.strictEqual(C.bytesToBase64([0xde, 0xad, 0xbe, 0xef]), '3q2+7w==');
});
