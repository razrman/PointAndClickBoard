'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { applyCapsLock } = require('../src/injector');

test('Caps Lock off leaves the text alone', () => {
  assert.strictEqual(applyCapsLock('Hello, World 1!', false), 'Hello, World 1!');
});
test('Caps Lock on flips the case of ASCII letters so Shift+key lands on the wanted case', () => {
  assert.strictEqual(applyCapsLock('HELLO', true), 'hello');
  assert.strictEqual(applyCapsLock('hello', true), 'HELLO');
  assert.strictEqual(applyCapsLock('helloWoABc', true), 'HELLOwOabC');
});
test('Caps Lock on leaves digits, symbols and non-ASCII letters alone', () => {
  assert.strictEqual(applyCapsLock('a1-_ \u00e9\u20ac', true), 'A1-_ \u00e9\u20ac');
});
test('applying it twice gives the original text', () => {
  assert.strictEqual(applyCapsLock(applyCapsLock('Mixed Case 42', true), true), 'Mixed Case 42');
});
