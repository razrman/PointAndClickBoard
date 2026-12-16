'use strict';
const test = require('node:test');
const assert = require('node:assert');
const T = require('../src/typedWord');

function type(str, st) { st = st || T.create(); for (const c of str) st = T.char(st, c); return st; }

test('tracks the current word and keeps the previous word for pairs', () => {
  let s = type('walked to t');
  assert.strictEqual(T.currentWord(s), 't');
  assert.strictEqual(s.text, 'walked to t');
  s = T.key(s, 'Space');
  assert.strictEqual(T.currentWord(s), '');
  assert.strictEqual(s.text, 'walked to t ');
});

test('Backspace edits the tracked word; punctuation and Enter end it', () => {
  let s = type('hellp');
  s = T.key(s, 'Backspace');
  assert.strictEqual(s.text, 'hell');
  s = T.char(s, 'o');
  s = T.char(s, ',');
  assert.strictEqual(T.currentWord(s), '');
  s = type('next', s);
  s = T.key(s, 'Enter');
  assert.strictEqual(s.text, 'hellp,'.replace('hellp', 'hello') + 'next\n');
});

test('caret-moving keys clear the tracked text; lock keys do not', () => {
  let s = type('abc');
  assert.strictEqual(T.key(s, 'CapsLock').text, 'abc');
  assert.strictEqual(T.key(s, 'Left').text, '');
  assert.strictEqual(T.key(s, 'Home').text, '');
});

test('completion types only the rest when the suggestion continues the typed letters', () => {
  let s = type('Th');
  assert.deepStrictEqual(T.completion(s, 'The'), { backspaces: 0, text: 'e ' });
  assert.strictEqual(T.applyCompletion(s, 'The').text, 'The ');
});

test('completion replaces a word that does not continue the typed letters (sound-alike)', () => {
  let s = type('saw fone');
  assert.deepStrictEqual(T.completion(s, 'phone'), { backspaces: 4, text: 'phone ' });
  assert.strictEqual(T.applyCompletion(s, 'phone').text, 'saw phone ');
});

test('after a space the next word is typed whole', () => {
  let s = type('Walked to ');
  assert.deepStrictEqual(T.completion(s, 'the'), { backspaces: 0, text: 'the ' });
});

test('physical keys follow Shift and Caps Lock; shortcuts clear the text', () => {
  let s = T.create();
  s = T.physical(s, 'char:h', { shift: true });
  s = T.physical(s, 'char:i', {});
  assert.strictEqual(s.text, 'Hi');
  s = T.physical(s, 'char:a', { shift: true, caps: true });
  assert.strictEqual(s.text, 'Hia');
  s = T.physical(s, 'key:Space', {});
  assert.strictEqual(s.text, 'Hia ');
  s = T.physical(s, 'char:1', { shift: true });
  assert.strictEqual(s.text, 'Hia !');
  s = T.physical(s, 'char:c', { meta: true });
  assert.strictEqual(s.text, '');
});
