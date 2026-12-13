'use strict';
const test = require('node:test');
const assert = require('node:assert');
const L = require('../src/layouts');

const flat = (rows) => [].concat(...rows);

test('qwerty layout has number row, letters, Shift, Caps, Backspace, Enter, Space, Tab', () => {
  const keys = flat(L.qwerty);
  const chars = keys.filter((k) => k.t === 'char').map((k) => k.k);
  for (const c of '1234567890abcdefghijklmnopqrstuvwxyz') assert.ok(chars.includes(c), 'missing ' + c);
  assert.ok(keys.some((k) => k.t === 'shift'));
  assert.ok(keys.some((k) => k.t === 'caps'));
  const names = keys.filter((k) => k.t === 'key').map((k) => k.name);
  for (const n of ['Backspace', 'Enter', 'Tab']) assert.ok(names.includes(n), 'missing ' + n);
  assert.ok(keys.some((k) => k.t === 'space'));
});

test('letters shift to upper case and number row shifts to symbols', () => {
  const keys = flat(L.qwerty).filter((k) => k.t === 'char');
  assert.strictEqual(keys.find((k) => k.k === 'a').s, 'A');
  assert.strictEqual(keys.find((k) => k.k === '1').s, '!');
  assert.strictEqual(keys.find((k) => k.k === '2').s, '@');
  assert.strictEqual(keys.find((k) => k.k === 'a').alpha, true);
  assert.strictEqual(keys.find((k) => k.k === '1').alpha, false);
});

test('symbols layout has common symbols and a way back to qwerty', () => {
  const keys = flat(L.symbols);
  const chars = keys.filter((k) => k.t === 'char').map((k) => k.k);
  for (const c of '!@#$%^&*()~-_=+[]{}\\|;:,.<>/?') assert.ok(chars.includes(c), 'missing ' + c);
  assert.ok(chars.includes('\u20AC') && chars.includes('\u00A3'));
  assert.ok(chars.includes('`'));
  assert.ok(keys.some((k) => k.t === 'layout' && k.to === 'qwerty'));
  assert.ok(flat(L.qwerty).some((k) => k.t === 'layout' && k.to === 'symbols'));
});

test('every special key name is supported by the injector', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../src/injector.js'), 'utf8');
  for (const k of [].concat(flat(L.qwerty), flat(L.symbols)).filter((k) => k.t === 'key')) {
    assert.ok(src.includes(k.name + ':'), 'injector missing ' + k.name);
  }
});

