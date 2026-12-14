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
  const pl = words('The dogs w');
  assert.ok(pl.indexOf('were') >= 0 && (pl.indexOf('was') < 0 || pl.indexOf('were') < pl.indexOf('was')), pl.join(', '));
  assert.ok(pl.indexOf('are') < 0 || pl.indexOf('is') < 0 || pl.indexOf('are') < pl.indexOf('is'));
  const they = words('They r');
  assert.ok(!they.includes('runs') || they.indexOf('run') < they.indexOf('runs'), they.join(', '));
  const dogs = words('The two dogs b');
  assert.ok(!dogs.includes('barks'), dogs.join(', '));
});

test('predictor: agreement - a singular subject prefers singular verb forms', () => {
  const sg = words('She w').concat(words('She i'));
  assert.ok(sg.includes('was') && sg.includes('is'));
  assert.ok(!sg.includes('were') || sg.indexOf('was') < sg.indexOf('were'));
  assert.ok(!sg.includes('are'), sg.join(', '));
  const q = words('She quickly r');
  assert.ok(q.some((w) => /ed$/.test(w) || w === 'ran'), q.join(', '));
  assert.ok(!q.includes('run'), q.join(', '));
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
  const he = words('He ', 8); // after a space only strong followers are offered
  assert.ok(Array.isArray(he));
  const start = words('', 8);
  assert.deepStrictEqual(start, [], 'empty editor shows nothing');
  assert.strictEqual(words('Th', 3)[0][0], 'T');
  assert.ok(words('i', 8).length > 0 && words('i', 8).every(function (w) { return w[0] === 'I' || w[0] === 'i'; }), words('i', 8).join(', '));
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


test('predictor: carousel shows at most 5 candidates and drops ones far below the best', () => {
  for (const s of ['th', 's', 'a', 'in', 'co', 'The two dogs barked f', 'phone', 'pro']) {
    const r = p.suggest(s);
    assert.ok(r.length <= 5, s + ': ' + r.map((x) => x.word).join(', '));
    if (r.length > 1) assert.ok(r[r.length - 1].score >= r[0].score - 2.0, s + ' cutoff');
  }
});

test('predictor: function words and articles rank by use, and the word as typed is never offered', () => {
  assert.ok(words('walked to t').includes('the'), words('walked to t').join(', '));
  assert.ok(words('The two dogs barked f').includes('ferociously'));
  assert.deepStrictEqual(words('dogs'), []);
  assert.ok(!words('phone').includes('phone'));
  assert.ok(!words('the').includes('the'));
  assert.strictEqual(words('I would like to b')[0], 'be');
});

test('predictor: after a space only strong next-word followers are offered', () => {
  const to = p.suggest('Walked to ');
  assert.strictEqual(to[0].word, 'the', to.map((x) => x.word).join(', '));
  assert.ok(to.length <= 3);
  assert.ok(to.every((x) => x.kind === 'next' && x.score >= 0.05));
  for (const s2 of ['', 'The ', '   ', 'First line.\n', 'First line.\n ', 'in the ', 'a ']) {
    // empty editor, start of a line, or nothing frequent enough: no next-word suggestions (or only strong ones)
    const r = p.suggest(s2);
    assert.ok(r.length <= 3, s2);
    if (/^\s*$|\n\s*$/.test(s2)) assert.deepStrictEqual(r, [], JSON.stringify(s2));
  }
  assert.deepStrictEqual(p.suggest('in the '), [], 'flat distribution after "the" shows nothing');
  for (const s2 of ['She said ', 'It was ', 'and ', 'of ', 'The two dogs barked ', 'I would like to ']) {
    const r = p.suggest(s2);
    assert.ok(r.length <= 3, s2 + ': ' + r.map((x) => x.word).join(', '));
    for (let i = 1; i < r.length; i++) assert.ok(r[i].score >= r[0].score * 0.5, s2 + ' relative cutoff');
  }
});

test('predictor: at most 2 sound-alikes, only for words not in the dictionary', () => {
  for (const s of ['fone', 'nite', 'teh', 'recieve', 'definately', 'wuz', 'becuase', 'peple']) {
    const r = p.suggest(s);
    assert.ok(r.filter((x) => x.kind === 'soundalike').length <= 2, s + ': ' + r.map((x) => x.word).join(', '));
  }
  for (const s of ['dog', 'house', 'qu']) {
    assert.ok(p.suggest(s).every((x) => x.kind !== 'soundalike'), s);
  }
  assert.ok(words('fone').includes('phone'));
});


// ---------- 1.2.2: the word-pair count takes precedence ----------
const LEX = require('../src/lexiconData');
const LEXW = LEX.words.split(' ');
function pairCount(prev, w) {
  const a = LEX.bigrams[prev], wi = LEXW.indexOf(w);
  if (!a || wi < 0) return 0;
  for (let k = 0; k < a.length; k += 2) if (a[k] === wi) return a[k + 1];
  return 0;
}
test('predictor 1.2.2: "walked to t" lists "the" first (the pair count beats the to + verb grammar rule)', () => {
  assert.strictEqual(words('walked to t')[0], 'the');
  assert.strictEqual(words('He went to t')[0], 'the');
  assert.strictEqual(words('We need to t')[0], 'the');
  assert.ok(words('walked to t').includes('take'), 'the verbs are still offered after it');
  assert.ok(pairCount('to', 'the') > 5 * pairCount('to', 'take'));
});
test('predictor 1.2.2: real pair data (seen 3+ times) is ranked by pair count, best first', () => {
  for (const s of ['walked to t', 'He said t', 'She likes to p', 'She walked into the r', 'I want to g']) {
    const prev = s.toLowerCase().split(' ').slice(-2)[0];
    const r = p.suggest(s).map((x) => x.word.toLowerCase());
    const counts = r.map((w) => pairCount(prev, w)).filter((c) => c >= 3);
    for (let i = 1; i < counts.length; i++) assert.ok(counts[i] <= counts[i - 1] * 1.25 + 1e-9, s + ': ' + r.join(', ') + ' -> ' + counts.join(', '));
    // no word without real pair data sits above one that has it
    const firstThin = r.findIndex((w) => pairCount(prev, w) < 3);
    if (firstThin >= 0) assert.ok(r.slice(firstThin).every((w) => pairCount(prev, w) < 3), s + ': ' + r.join(', '));
  }
});
test('predictor 1.2.2: grammar still decides when there is no pair data, and the sound-alike and adverb cases are unchanged', () => {
  assert.strictEqual(pairCount('barked', 'ferociously'), 0);
  assert.ok(words('The two dogs barked f').slice(0, 4).includes('ferociously'));
  assert.ok(['fiercely', 'furiously'].includes(words('The two dogs barked f')[0]));
  assert.strictEqual(words('My fone')[0], 'phone');
  assert.strictEqual(words('nite')[0], 'night');
});
test('predictor 1.2.2: a pair never beats a hard rule (a / an, agreement)', () => {
  assert.ok(!words('It was a g').some((w) => /^[aeio]/.test(w)), 'a + consonant words only');
  for (const w of words('The two dogs i')) assert.notStrictEqual(w, 'is');
});
