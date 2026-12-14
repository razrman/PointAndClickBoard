'use strict';
const test = require('node:test');
const assert = require('node:assert');
const P = require('../src/predictor');
const p = P.createPredictor(require('../src/lexiconData'), require('../src/collocations'));
const words = (s, n) => p.suggest(s, { limit: n || 24 }).map((x) => x.word);

test('Soundex: classic American Soundex codes', () => {
  assert.strictEqual(P.soundex('Robert'), 'R163');
  assert.strictEqual(P.soundex('Rupert'), 'R163');
  assert.strictEqual(P.soundex('Rubin'), 'R150');
  assert.strictEqual(P.soundex('Ashcraft'), 'A261');
  assert.strictEqual(P.soundex('Ashcroft'), 'A261');
  assert.strictEqual(P.soundex('Tymczak'), 'T522');
  assert.strictEqual(P.soundex('Pfister'), 'P236');
  assert.strictEqual(P.soundex('Honeyman'), 'H555');
  assert.strictEqual(P.soundex('A'), 'A000');
  assert.strictEqual(P.soundex(''), '');
  assert.strictEqual(P.soundex("o'brien"), P.soundex('OBrien'));
});

test('Soundex: phonetic clean-up makes common sound-alike spellings share a code', () => {
  assert.strictEqual(P.phoneticNormalize('phone'), 'fon');
  assert.strictEqual(P.phoneticNormalize('fone'), 'fon');
  assert.strictEqual(P.phoneticNormalize('night'), 'nit');
  assert.strictEqual(P.phoneticNormalize('nite'), 'nit');
  assert.strictEqual(P.phoneticKey('fone'), P.phoneticKey('phone'));
  assert.strictEqual(P.phoneticKey('nite'), P.phoneticKey('night'));
  assert.strictEqual(P.phoneticKey('rite'), P.phoneticKey('write'));
  assert.strictEqual(P.phoneticKey('nife'), P.phoneticKey('knife'));
  assert.notStrictEqual(P.soundex('fone'), P.soundex('phone')); // plain Soundex keeps the first letter
});

test('edit distance counts swaps as one edit', () => {
  assert.strictEqual(P.editDistance('teh', 'the'), 1);
  assert.strictEqual(P.editDistance('kitten', 'sitting'), 3);
  assert.strictEqual(P.editDistance('', 'abc'), 3);
  assert.strictEqual(P.editDistance('same', 'same'), 0);
});

test('lemma candidates find the base form of inflected verbs', () => {
  assert.ok(P.lemmaCandidates('barked').includes('bark'));
  assert.ok(P.lemmaCandidates('stopped').includes('stop'));
  assert.ok(P.lemmaCandidates('cried').includes('cry'));
  assert.ok(P.lemmaCandidates('running').includes('run'));
});

test('predictor: "The two dogs barked f" ranks adverbs like ferociously and fiercely first', () => {
  const list = words('The two dogs barked f');
  const top5 = list.slice(0, 5);
  assert.ok(top5.includes('ferociously'), top5.join(', '));
  assert.ok(top5.includes('fiercely'), top5.join(', '));
  assert.ok(/ly$/.test(list[0]), 'first suggestion is an adverb: ' + list[0]);
  assert.ok(list.every((w) => /^f/.test(w)));
});

test('predictor: the sentence is tagged determiner, number, plural noun, past-tense verb', () => {
  assert.deepStrictEqual(p.tagContext('The two dogs barked f'), ['DT', 'CD', 'NNS', 'VBD']);
});

test('predictor: "fone" suggests "phone" first (Soundex sound-alike)', () => {
  const r = p.suggest('fone', { limit: 10 });
  assert.strictEqual(r[0].word, 'phone');
  assert.strictEqual(r[0].kind, 'soundalike');
});

test('predictor: "nite" suggests "night" first, "teh" suggests "the"', () => {
  assert.strictEqual(words('nite', 5)[0], 'night');
  assert.strictEqual(words('teh', 5)[0], 'the');
  assert.ok(words('recieve', 5).includes('receive'));
  assert.ok(words('definately', 5).includes('definitely'));
});

test('predictor: known words get completions, not sound-alikes', () => {
  const r = p.suggest('I like the ph', { limit: 24 });
  assert.ok(r.length > 0);
  assert.ok(r.every((x) => x.kind !== 'soundalike' && /^ph/.test(x.word)));
});

test('predictor: agreement - a plural subject prefers plural verb forms', () => {
  const pl = words('The dogs ', 40);
  assert.ok(pl.indexOf('were') >= 0 && (pl.indexOf('was') < 0 || pl.indexOf('were') < pl.indexOf('was')), pl.join(', '));
  assert.ok(pl.indexOf('are') < 0 || pl.indexOf('is') < 0 || pl.indexOf('are') < pl.indexOf('is'));
  const they = words('They r', 24);
  assert.ok(!they.includes('runs') || they.indexOf('run') < they.indexOf('runs'), they.join(', '));
  const dogs = words('The two dogs b', 24);
  assert.ok(!dogs.includes('barks'), dogs.join(', '));
});

test('predictor: agreement - a singular subject prefers singular verb forms', () => {
  const sg = words('She ', 40);
  assert.ok(sg.includes('was') && sg.includes('is'));
  assert.ok(!sg.includes('were') || sg.indexOf('was') < sg.indexOf('were'));
  assert.ok(!sg.includes('are'), sg.join(', '));
  const q = words('She quickly r', 24);
  assert.ok(q.slice(0, 8).some((w) => /ed$/.test(w) || w === 'ran'), q.join(', '));
  assert.ok(!q.slice(0, 12).includes('run'), q.join(', '));
});

test('predictor: "a" and "an" pick nouns and adjectives with the right first sound', () => {
  const a = words('I would like to buy a n', 12);
  assert.strictEqual(a[0], 'new');
  assert.ok(!a.slice(0, 6).includes('not'));
  const an = words('I would like to buy an ', 12);
  assert.ok(an.slice(0, 8).every((w) => /^[aeiou]/.test(w) || /^hour|^hon|^heir/.test(w)), an.join(', '));
  const a2 = words('She saw a ', 12);
  assert.ok(a2.slice(0, 8).every((w) => !/^[aeio]/.test(w)), a2.join(', '));
});

test('predictor: next-word suggestions after a space, capitals at the start of a sentence', () => {
  const he = words('He ', 8);
  assert.ok(he.includes('was') && he.includes('had'));
  const start = words('', 8);
  assert.ok(start.length > 0 && start.every((w) => /^[A-Z]/.test(w)), start.join(', '));
  assert.strictEqual(words('Th', 3)[0][0], 'T');
  assert.ok(words('i', 8).includes('I'));
  assert.deepStrictEqual(words('The dog', 5).length > 0, true);
  assert.deepStrictEqual(p.suggest('abc12x'), []);
});

test('predictor: responds fast enough for every key press', () => {
  const t0 = Date.now();
  for (let i = 0; i < 20; i++) { p.suggest('The two dogs barked f'); p.suggest('s'); p.suggest('fone'); }
  assert.ok((Date.now() - t0) / 60 < 40, 'average ms per suggestion: ' + (Date.now() - t0) / 60);
});

test('lexicon data: dictionary, tags and pairs are present and the data file stays small', () => {
  const d = require('../src/lexiconData');
  const fs = require('fs');
  assert.ok(d.words.split(' ').length > 50000);
  assert.strictEqual(d.freq.length, d.words.split(' ').length);
  assert.ok(d.bigrams.the && d.bigrams.the.length > 20);
  assert.ok(fs.statSync(require.resolve('../src/lexiconData')).size < 3.5 * 1024 * 1024);
});
