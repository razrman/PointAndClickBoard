'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { ClipboardHistory, ClipboardWatcher, preview } = require('../src/clipboardHistory');

test('adds newest first and ignores empty/whitespace/non-strings', () => {
  const h = new ClipboardHistory(20);
  assert.strictEqual(h.add('a'), true);
  assert.strictEqual(h.add('b'), true);
  assert.strictEqual(h.add(''), false);
  assert.strictEqual(h.add('   \n'), false);
  assert.strictEqual(h.add(null), false);
  assert.deepStrictEqual(h.list().map((i) => i.preview), ['b', 'a']);
});

test('duplicates move to the top without growing the list or changing id', () => {
  const h = new ClipboardHistory(20);
  h.add('a'); h.add('b'); h.add('c');
  const idA = h.list().find((i) => i.preview === 'a').id;
  assert.strictEqual(h.add('c'), false);
  assert.strictEqual(h.add('a'), true);
  assert.deepStrictEqual(h.list().map((i) => i.preview), ['a', 'c', 'b']);
  assert.strictEqual(h.list()[0].id, idA);
  assert.strictEqual(h.size(), 3);
});

test('caps at max entries, dropping the oldest', () => {
  const h = new ClipboardHistory(20);
  for (let i = 0; i < 25; i++) h.add('item ' + i);
  assert.strictEqual(h.size(), 20);
  assert.strictEqual(h.list()[0].preview, 'item 24');
  assert.strictEqual(h.list()[19].preview, 'item 5');
});

test('get / remove / clear', () => {
  const h = new ClipboardHistory(5);
  h.add('x'); h.add('y');
  const id = h.list()[0].id;
  assert.strictEqual(h.get(id).text, 'y');
  assert.strictEqual(h.remove(id), true);
  assert.strictEqual(h.remove(id), false);
  assert.strictEqual(h.get(id), null);
  assert.strictEqual(h.clear(), true);
  assert.strictEqual(h.clear(), false);
  assert.strictEqual(h.size(), 0);
});

test('preview collapses whitespace and truncates with an ellipsis', () => {
  assert.strictEqual(preview('line one\nline   two'), 'line one line two');
  const long = 'x'.repeat(200);
  const p = preview(long, 60);
  assert.strictEqual(Array.from(p).length, 60);
  assert.ok(p.endsWith('\u2026'));
  assert.strictEqual(preview('short', 60), 'short');
  assert.strictEqual(Array.from(preview('\u{1F600}'.repeat(100), 10)).length, 10);
});

test('list reports the full length of truncated entries', () => {
  const h = new ClipboardHistory(5);
  h.add('y'.repeat(300));
  assert.strictEqual(h.list(40)[0].length, 300);
  assert.strictEqual(Array.from(h.list(40)[0].preview).length, 40);
});

test('watcher polls the clipboard and records only changes', () => {
  const h = new ClipboardHistory(20);
  let clip = 'first';
  let notified = 0;
  const w = new ClipboardWatcher(() => clip, h, () => { notified++; });
  assert.strictEqual(w.tick(), true);
  assert.strictEqual(w.tick(), false);
  clip = 'second';
  assert.strictEqual(w.tick(), true);
  clip = 'first';
  assert.strictEqual(w.tick(), true);
  assert.deepStrictEqual(h.list().map((i) => i.preview), ['first', 'second']);
  assert.strictEqual(notified, 3);
});

test('watcher survives read errors and noteWritten suppresses self-writes', () => {
  const h = new ClipboardHistory(20);
  let clip = 'a';
  let boom = false;
  const w = new ClipboardWatcher(() => { if (boom) throw new Error('x'); return clip; }, h);
  w.tick();
  boom = true;
  assert.strictEqual(w.tick(), false);
  boom = false;
  w.noteWritten('b'); clip = 'b';
  assert.strictEqual(w.tick(), false);
  assert.strictEqual(h.size(), 1);
});

