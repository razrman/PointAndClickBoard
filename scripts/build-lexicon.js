'use strict';
// Dev-time script: builds src/lexiconData.js, the offline word-prediction data used by src/predictor.js.
// Inputs (not shipped, not committed):
//   - SCOWL word lists by size from the wordlist-english package (dictionary + coarse frequency tiers)
//   - public-domain Project Gutenberg books in ~/Projects/osk-corpus (word, word-pair and part-of-speech counts)
//   - compromise (MIT) to tag the corpus with parts of speech
// Usage: node scripts/build-lexicon.js   (OSK_CORPUS=/path/to/txt/folder to override)
const fs = require('fs');
const path = require('path');
const os = require('os');
const nlp = require('compromise');
const WL = require('wordlist-english');

const CORPUS = process.env.OSK_CORPUS || path.join(os.homedir(), 'Projects', 'osk-corpus');
const OUT = path.join(__dirname, '..', 'src', 'lexiconData.js');
const TAGS = ['BOS', 'DT', 'PRP', 'NN', 'NNS', 'VB', 'VBZ', 'VBD', 'VBG', 'VBN', 'MD', 'JJ', 'RB', 'IN', 'TO', 'CC', 'CD', 'WH', 'UH'];
const TI = {}; TAGS.forEach((t, i) => { TI[t] = i; });
const NT = TAGS.length;
// Pseudo-counts for SCOWL size tiers (smaller size = more common word).
const TIER_PRIOR = { 10: 40, 20: 12, 35: 3, 40: 1.5, 50: 0.6 };
const CONTRACTIONS = ("don't can't won't isn't aren't wasn't weren't i'm i've i'll i'd you're you've you'll you'd they're they've they'll " +
  "we're we've we'll it's that's there's let's doesn't didn't couldn't wouldn't shouldn't haven't hasn't hadn't he's she's " +
  "he'll she'll what's who's here's where's").split(' ');
const FORMS = { be: 'VB', am: 'VB', are: 'VB', is: 'VBZ', was: 'VBD', were: 'VBD', been: 'VBN', being: 'VBG',
  has: 'VBZ', have: 'VB', had: 'VBD', does: 'VBZ', do: 'VB', did: 'VBD', to: 'TO',
  there: 'RB', "there's": 'RB', ago: 'RB', yesterday: 'RB', today: 'RB', tomorrow: 'RB', someday: 'RB', unless: 'CC', lest: 'CC' };

const FALLBACK = new Map(); // words tagged NN only because compromise gave no usable tag
function mapTag(tags, w) {
  if (FORMS[w]) return FORMS[w];
  const h = (t) => tags.has(t);
  if (h('Negative')) return 'RB';
  if (h('Modal')) return 'MD';
  if (h('QuestionWord')) return 'WH';
  if (h('Determiner')) return 'DT';
  if (h('Pronoun')) return h('Possessive') ? 'DT' : 'PRP';
  if (h('Preposition')) return 'IN';
  if (h('Conjunction')) return 'CC';
  if (h('Value') || h('Cardinal')) return 'CD';
  if (h('Gerund')) return 'VBG';
  if (h('PastTense')) return 'VBD';
  if (h('Participle')) return 'VBN';
  if (h('PresentTense')) return /[^s]s$/.test(w) || /ies$|ches$|shes$|sses$/.test(w) ? 'VBZ' : 'VB';
  if (h('Infinitive') || h('Verb')) return 'VB';
  if (h('Adverb')) return 'RB';
  if (h('Adjective')) return 'JJ';
  if (h('Plural')) return 'NNS';
  if (h('Expression')) return 'UH';
  if (!h('Noun')) FALLBACK.set(w, (FALLBACK.get(w) || 0) + 1);
  return 'NN';
}

// ---- dictionary ----
const tierOf = new Map();
for (const t of [10, 20, 35, 40, 50]) {
  for (const list of [WL['english/' + t], WL['english/american/' + t]]) {
    for (let w of list || []) {
      w = w.toLowerCase();
      if (!/^[a-z]+$/.test(w) && CONTRACTIONS.indexOf(w) < 0) continue;
      if (w.length === 1 && w !== 'a' && w !== 'i') continue;
      if (!tierOf.has(w)) tierOf.set(w, t);
    }
  }
}
for (const c of CONTRACTIONS) if (!tierOf.has(c)) tierOf.set(c, 10);
console.log('dictionary words', tierOf.size);

// ---- corpus ----
const uni = new Map();
const wtag = new Map(); // word -> Float64Array(NT)
const bi = new Map(); // "prev next" -> count
const tagUni = new Float64Array(NT), tagBi = new Float64Array(NT * NT), tagTri = new Float64Array(NT * NT * NT);
let tokens = 0;
function addTag(w, ti, n) { let a = wtag.get(w); if (!a) { a = new Float64Array(NT); wtag.set(w, a); } a[ti] += n; }

const files = fs.existsSync(CORPUS) ? fs.readdirSync(CORPUS).filter((f) => /\.txt$/.test(f)).sort() : [];
const t0 = Date.now();
for (const f of files) {
  let txt = fs.readFileSync(path.join(CORPUS, f), 'utf8').replace(/\r/g, '');
  const s = txt.search(/\*\*\* ?START OF/i), e = txt.search(/\*\*\* ?END OF/i);
  if (s >= 0) txt = txt.slice(txt.indexOf('\n', s) + 1, e > s ? e : undefined);
  txt = txt.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/_/g, '');
  const paras = txt.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, ' ').trim()).filter((p) => p.length > 1 && !/^(chapter|book|part)\b/i.test(p));
  for (let i = 0; i < paras.length; i += 40) {
    const doc = nlp(paras.slice(i, i + 40).join('\n\n'));
    for (const sent of doc.document) {
      let p2 = TI.BOS, p1 = TI.BOS, prevW = '<s>';
      for (const term of sent) {
        const raw = String(term.text || '').toLowerCase().replace(/[^a-z']/g, '').replace(/^'+|'+$/g, '');
        if (!raw) continue;
        const ti = TI[mapTag(term.tags || new Set(), raw)];
        tokens++;
        tagUni[ti]++; tagBi[p1 * NT + ti]++; tagTri[(p2 * NT + p1) * NT + ti]++;
        p2 = p1; p1 = ti;
        if (tierOf.has(raw)) {
          uni.set(raw, (uni.get(raw) || 0) + 1);
          addTag(raw, ti, 1);
          if (prevW) { const k = prevW + ' ' + raw; bi.set(k, (bi.get(k) || 0) + 1); }
          prevW = raw;
        } else prevW = null;
      }
    }
  }
  process.stdout.write(f + ' ' + tokens + ' tokens ' + Math.round((Date.now() - t0) / 1000) + 's\n');
}

// ---- isolated-word tags from compromise for every dictionary word (fills in rare words) ----
for (const w of tierOf.keys()) {
  const d = nlp(w).document;
  const term = d[0] && d[0][0];
  if (term) addTag(w, TI[mapTag(term.tags || new Set(), w)], (uni.get(w) || 0) < 20 ? 1.5 : 0.5);
}

// ---- output ----
const words = Array.from(tierOf.keys()).sort();
const index = new Map(words.map((w, i) => [w, i]));
const freq = words.map((w) => Math.max(1, Math.round((uni.get(w) || 0) + TIER_PRIOR[tierOf.get(w)])));
const tagStr = words.map((w) => {
  const a = wtag.get(w) || new Float64Array(NT);
  let sum = 0; for (let i = 0; i < NT; i++) sum += a[i];
  const top = [];
  for (let i = 0; i < NT; i++) if (a[i] > 0) top.push([i, a[i] / sum]);
  top.sort((x, y) => y[1] - x[1]);
  return top.slice(0, 3).filter((x, k) => k === 0 || x[1] >= 0.04).map((x) => String.fromCharCode(97 + x[0]) + Math.max(1, Math.min(9, Math.round(x[1] * 9)))).join('');
});
// word pairs: followers of each word (count >= 2), most frequent first
const foll = new Map();
for (const [k, c] of bi) {
  if (c < 2) continue;
  const sp = k.indexOf(' ');
  const a = k.slice(0, sp), b = k.slice(sp + 1);
  let l = foll.get(a); if (!l) { l = []; foll.set(a, l); } l.push([index.get(b), c]);
}
const prevRank = Array.from(foll.keys()).sort((x, y) => (uni.get(y) || 1e9 * (y === '<s>')) - (uni.get(x) || 1e9 * (x === '<s>')));
const bigrams = {};
let pairs = 0;
prevRank.forEach((a, r) => {
  const l = foll.get(a).sort((x, y) => y[1] - x[1]);
  const k = a === '<s>' ? 120 : (r < 600 ? 60 : (r < 4000 ? 25 : 10));
  const kept = l.slice(0, k).filter((x) => x[1] >= (r < 4000 ? 2 : 3));
  if (!kept.length) return;
  bigrams[a] = [].concat(...kept);
  pairs += kept.length;
});
const data = {
  version: 1,
  tags: TAGS,
  tokens: tokens,
  words: words.join(' '),
  freq: freq,
  wtags: tagStr.join(' '),
  tagUni: Array.from(tagUni),
  tagBi: Array.from(tagBi),
  tagTri: Array.from(tagTri),
  bigrams: bigrams,
};
const js = '/* Generated by scripts/build-lexicon.js - do not edit. Sources: SCOWL word lists (wordlist-english), ' +
  'public-domain Project Gutenberg books, parts of speech tagged with compromise (MIT). See README credits. */\n' +
  '(function (d) { if (typeof module !== "undefined" && module.exports) module.exports = d; else window.OSK_LEXICON = d; })(' + JSON.stringify(data) + ');\n';
fs.writeFileSync(OUT, js);
console.log('untagged (top):', Array.from(FALLBACK).sort((a, b) => b[1] - a[1]).slice(0, 40).map((x) => x[0] + ':' + x[1]).join(' '));
console.log('books', files.length, 'tokens', tokens, 'words', words.length, 'with corpus counts', uni.size, 'pairs', pairs, 'prev words', Object.keys(bigrams).length, 'bytes', js.length);
