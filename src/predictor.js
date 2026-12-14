'use strict';
// Offline, grammar-aware word prediction for the built-in text editor.
// Works in the renderer (window.OSK_PREDICT) and in Node (require) for the unit tests. No network access.
//
// How a suggestion is ranked (all scores are log-scale and added together):
//   1. word frequency            how common the word is (corpus counts + SCOWL size tier)
//   2. word pairs (bigrams)      how often the word follows the previous word in the corpus. Since 1.2.2 the pair
//                                count takes precedence: a candidate seen after the previous word at least
//                                PAIR_MIN times is ranked above every candidate without real pair data, in
//                                order of pair count (counts within PAIR_RATIO of each other are a tie that
//                                the grammar score below decides). Grammar only breaks those ties and ranks
//                                the candidates that have no (or thin) pair data. A candidate that breaks a
//                                hard rule (a / an, am / are / is agreement) never gets the precedence.
//   3. part of speech            a small hidden-Markov tagger reads the sentence so far and predicts which
//                                part of speech comes next (noun, past-tense verb, adverb, ...); words that
//                                can be that part of speech score higher
//   4. collocations              hand-written verb -> adverb pairs ("barked" -> "ferociously", "fiercely")
//   5. agreement                 a plural subject prefers plural verb forms ("dogs bark"), a singular one
//                                prefers "-s" forms ("she runs"); "a" / "an" and "two" / "one" agree with the noun
//   6. sound-alikes              when the typed word is not in the dictionary, words with the same Soundex code
//                                (after a small phonetic clean-up: ph->f, silent gh, silent final e, ...) are
//                                mixed in, ranked by frequency and edit distance ("fone" -> "phone").
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.OSK_PREDICT = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var SOUNDEX_CODES = { B: 1, F: 1, P: 1, V: 1, C: 2, G: 2, J: 2, K: 2, Q: 2, S: 2, X: 2, Z: 2, D: 3, T: 3, L: 4, M: 5, N: 5, R: 6 };

  // Classic American Soundex (H and W do not separate letters with the same code; vowels do).
  function soundex(word) {
    var s = String(word || '').toUpperCase().replace(/[^A-Z]/g, '');
    if (!s) return '';
    var out = s[0], prev = SOUNDEX_CODES[s[0]] || 0;
    for (var i = 1; i < s.length && out.length < 4; i++) {
      var ch = s[i];
      if (ch === 'H' || ch === 'W') continue;
      var c = SOUNDEX_CODES[ch] || 0;
      if (c === 0) { prev = 0; continue; }
      if (c !== prev) out += c;
      prev = c;
    }
    return (out + '000').slice(0, 4);
  }

  // Spelling-to-sound clean-up applied before Soundex, so that the first letter and silent letters match:
  // phone -> fon, night -> nit, nite -> nit, knife -> nif, write -> rit.
  function phoneticNormalize(word) {
    var s = String(word || '').toLowerCase().replace(/[^a-z]/g, '');
    s = s.replace(/^kn/, 'n').replace(/^gn/, 'n').replace(/^pn/, 'n').replace(/^ps/, 's').replace(/^wr/, 'r').replace(/^wh/, 'w').replace(/^x/, 'z');
    s = s.replace(/ph/g, 'f').replace(/ght/g, 't').replace(/gh$/, '').replace(/tch/g, 'ch').replace(/ck/g, 'k').replace(/dge/g, 'j')
      .replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k').replace(/q/g, 'k').replace(/x/g, 'ks').replace(/z/g, 's');
    if (s.length > 3) s = s.replace(/([^aeiou])e$/, '$1');
    s = s.replace(/(.)\1+/g, '$1');
    return s;
  }

  function phoneticKey(word) { return soundex(phoneticNormalize(word)); }

  // Optimal-string-alignment edit distance (insert, delete, substitute, swap two neighbours).
  function editDistance(a, b) {
    a = String(a); b = String(b);
    var n = a.length, m = b.length;
    if (!n) return m;
    if (!m) return n;
    var d = [];
    for (var i = 0; i <= n; i++) { d[i] = [i]; }
    for (var j = 0; j <= m; j++) d[0][j] = j;
    for (i = 1; i <= n; i++) {
      for (j = 1; j <= m; j++) {
        var cost = a[i - 1] === b[j - 1] ? 0 : 1;
        var v = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, d[i - 2][j - 2] + 1);
        d[i][j] = v;
      }
    }
    return d[n][m];
  }

  // Possible dictionary forms of an inflected word, used to look up collocations (barked -> bark).
  function lemmaCandidates(w) {
    w = String(w || '').toLowerCase();
    var out = [w];
    if (/ied$/.test(w)) out.push(w.slice(0, -3) + 'y');
    if (/ies$/.test(w)) out.push(w.slice(0, -3) + 'y');
    if (/ed$/.test(w)) { out.push(w.slice(0, -2)); out.push(w.slice(0, -1)); if (/([b-df-hj-np-tv-z])\1ed$/.test(w)) out.push(w.slice(0, -3)); }
    if (/ing$/.test(w)) { out.push(w.slice(0, -3)); out.push(w.slice(0, -3) + 'e'); if (/([b-df-hj-np-tv-z])\1ing$/.test(w)) out.push(w.slice(0, -4)); }
    if (/es$/.test(w)) out.push(w.slice(0, -2));
    if (/s$/.test(w)) out.push(w.slice(0, -1));
    return out;
  }

  var VOWEL_SOUND_EXCEPT = /^(uni|use|usu|uti|ura|ure|eu|ewe|one|once)/;
  var SILENT_H = /^(hour|honest|honor|honour|heir)/;
  var PLURAL_PRON = { we: 1, they: 1, these: 1, those: 1 };
  var SING_PRON = { he: 1, she: 1, it: 1, this: 1, that: 1, everyone: 1, someone: 1, nobody: 1, everybody: 1, somebody: 1 };
  var SING_ONLY = { is: 1, was: 1, has: 1, does: 1, am: 1, "isn't": 1, "wasn't": 1, "hasn't": 1, "doesn't": 1 };
  var PLUR_ONLY = { are: 1, were: 1, have: 1, do: 1, "aren't": 1, "weren't": 1, "haven't": 1, "don't": 1 };
  var SING_DET = { a: 1, an: 1, one: 1, each: 1, every: 1, another: 1, this: 1, that: 1 };
  var PLUR_DET = { two: 1, three: 1, four: 1, five: 1, six: 1, seven: 1, eight: 1, nine: 1, ten: 1, many: 1, several: 1, these: 1, those: 1, both: 1, few: 1 };

  // Carousel trimming (1.2.1): at most 5 candidates, drop those scoring more than CUTOFF below the best,
  // drop the word exactly as typed, and at most 2 sound-alikes. Function words and articles are not banned:
  // every candidate ranks by the same score, led by how often it follows the previous word.
  var MAX_CANDIDATES = 5, CUTOFF = 2.0, MAX_SOUNDALIKE = 2;
  // After a space: follower must be at least 5% of the previous word's uses (and seen 3+ times),
  // at least half as likely as the best follower, and at most 3 are shown.
  var NEXT_MAX = 3, NEXT_MIN_PROB = 0.05, NEXT_MIN_COUNT = 3, NEXT_REL = 0.5;

  // Pair precedence (1.2.2): at least PAIR_MIN sightings after the previous word count as real pair data;
  // pair counts within a factor of PAIR_RATIO of each other are treated as equal.
  // A pair-ranked candidate is shown only if its count is within PAIR_SPAN of the best pair-ranked one.
  var PAIR_MIN = 3, PAIR_RATIO = 1.25, PAIR_SPAN = 25;
  function pairBucket(cnt) { return Math.floor(Math.log(cnt) / Math.log(PAIR_RATIO)); }

  var W = { uni: 0.55, bi: 0.9, tag: 1.6, colloc: 4.2, agree: 3.0, article: 5.0, sound: 3.2, soundNorm: 3.0, soundRaw: 0.6, soundSame: 1.5, lambda: 0.65 };

  function createPredictor(data, collocations) {
    var TAGS = data.tags, NT = TAGS.length, T = {};
    TAGS.forEach(function (t, i) { T[t] = i; });
    var words = data.words.split(' ');
    var nW = words.length;
    var freq = data.freq;
    var total = 0;
    for (var i = 0; i < nW; i++) total += freq[i];
    var index = new Map();
    for (i = 0; i < nW; i++) index.set(words[i], i);
    // P(tag | word)
    var wt = new Float32Array(nW * NT);
    data.wtags.split(' ').forEach(function (s, wi) {
      var sum = 0, parts = s.match(/[a-z]\d/g) || [];
      parts.forEach(function (p) { sum += +p[1]; });
      parts.forEach(function (p) { wt[wi * NT + (p.charCodeAt(0) - 97)] = (+p[1]) / sum; });
      if (!parts.length) wt[wi * NT + T.NN] = 1;
    });
    var tagN = 0;
    data.tagUni.forEach(function (c) { tagN += c; });
    var prior = data.tagUni.map(function (c) { return (c + 1) / (tagN + NT); });
    // Interpolated tag transitions P(t | a, b)
    var trans = new Float32Array(NT * NT * NT);
    for (var a = 0; a < NT; a++) {
      for (var b = 0; b < NT; b++) {
        var triSum = 0, biSum = 0;
        for (var t = 0; t < NT; t++) { triSum += data.tagTri[(a * NT + b) * NT + t]; biSum += data.tagBi[b * NT + t]; }
        for (t = 0; t < NT; t++) {
          var pt = triSum ? data.tagTri[(a * NT + b) * NT + t] / triSum : 0;
          var pb = biSum ? data.tagBi[b * NT + t] / biSum : 0;
          trans[(a * NT + b) * NT + t] = (triSum ? 0.6 : 0) * pt + (triSum ? 0.3 : 0.85) * pb + 0.1 * prior[t] + 1e-5;
        }
      }
    }
    var followCache = new Map();
    function followers(prev) {
      if (followCache.has(prev)) return followCache.get(prev);
      var arr = data.bigrams[prev], m = null;
      if (arr) { m = new Map(); for (var k = 0; k < arr.length; k += 2) m.set(arr[k], arr[k + 1]); }
      followCache.set(prev, m);
      return m;
    }
    var colloc = new Map();
    Object.keys(collocations || {}).forEach(function (k) {
      var v = collocations[k];
      colloc.set(k, typeof v === 'string' ? v.split(/\s+/) : v);
    });
    function collocList(w) {
      var c = lemmaCandidates(w);
      for (var k = 0; k < c.length; k++) {
        var l = colloc.get(c[k]);
        if (typeof l === 'string') l = colloc.get(l);
        if (l && l.length === 1 && colloc.has(l[0])) l = colloc.get(l[0]); // irregular form -> lemma
        if (l) return l;
      }
      return null;
    }
    var topWords = null;
    function commonWords() {
      if (!topWords) {
        var ids = [];
        for (var k = 0; k < nW; k++) ids.push(k);
        ids.sort(function (x, y) { return freq[y] - freq[x]; });
        topWords = ids.slice(0, 600);
      }
      return topWords;
    }
    var soundIdx = null, normCache = null;
    function soundBuckets() {
      if (!soundIdx) {
        soundIdx = new Map();
        normCache = new Array(nW);
        for (var k = 0; k < nW; k++) {
          var nrm = phoneticNormalize(words[k]);
          normCache[k] = nrm;
          var key = soundex(nrm);
          var l = soundIdx.get(key);
          if (!l) { l = []; soundIdx.set(key, l); }
          l.push(k);
        }
      }
      return soundIdx;
    }

    function lower(w) { return String(w).toLowerCase().replace(/\u2019/g, "'"); }
    function isWord(w) { return index.has(lower(w)); }

    // P(tag | word) as an array, with suffix guesses for words not in the dictionary.
    function emission(w) {
      var e = new Float32Array(NT), wi = index.get(w);
      if (wi !== undefined) { for (var k = 0; k < NT; k++) e[k] = wt[wi * NT + k]; return e; }
      if (/^\d/.test(w)) e[T.CD] = 1;
      else if (/ly$/.test(w)) e[T.RB] = 1;
      else if (/ing$/.test(w)) e[T.VBG] = 1;
      else if (/ed$/.test(w)) { e[T.VBD] = 0.6; e[T.VBN] = 0.4; }
      else if (/s$/.test(w)) { e[T.NNS] = 0.7; e[T.VBZ] = 0.3; }
      else { e[T.NN] = 0.7; e[T.JJ] = 0.3; }
      return e;
    }

    // Second-order forward pass over the sentence so far: returns the distribution of the next word's tag and
    // the most likely tag of each context word.
    function tagContext(ctxWords) {
      var alpha = new Float64Array(NT * NT);
      alpha[T.BOS * NT + T.BOS] = 1;
      var best = [];
      for (var p = 0; p < ctxWords.length; p++) {
        var e = emission(ctxWords[p]);
        var next = new Float64Array(NT * NT), sum = 0;
        for (var a = 0; a < NT; a++) {
          for (var b = 0; b < NT; b++) {
            var al = alpha[a * NT + b];
            if (!al) continue;
            for (var t = 0; t < NT; t++) {
              if (!e[t]) continue;
              var v = al * trans[(a * NT + b) * NT + t] * e[t] / prior[t];
              next[b * NT + t] += v;
              sum += v;
            }
          }
        }
        if (!sum) { next = new Float64Array(NT * NT); next[T.BOS * NT + T.NN] = 1; sum = 1; }
        var marg = new Float64Array(NT);
        for (var k = 0; k < NT * NT; k++) { next[k] /= sum; marg[k % NT] += next[k]; }
        var bt = 0;
        for (t = 1; t < NT; t++) if (marg[t] > marg[bt]) bt = t;
        best.push(TAGS[bt]);
        alpha = next;
      }
      var dist = new Float64Array(NT);
      for (a = 0; a < NT; a++) for (b = 0; b < NT; b++) {
        var al2 = alpha[a * NT + b];
        if (!al2) continue;
        for (t = 0; t < NT; t++) dist[t] += al2 * trans[(a * NT + b) * NT + t];
      }
      return { next: dist, tags: best };
    }

    function parse(textBefore) {
      var text = String(textBefore || '').replace(/\u2019/g, "'");
      var m = text.match(/[A-Za-z']*$/);
      var prefix = m ? m[0].replace(/^'+/, '') : '';
      var rest = text.slice(0, text.length - prefix.length);
      var cut = Math.max(rest.lastIndexOf('.'), rest.lastIndexOf('!'), rest.lastIndexOf('?'), rest.lastIndexOf('\n'));
      var sentence = rest.slice(cut + 1);
      var toks = (sentence.toLowerCase().match(/[a-z]+(?:'[a-z]+)?|\d+|[,;:()"]/g) || []);
      var lastIsPunct = toks.length && /^[,;:()"]$/.test(toks[toks.length - 1]);
      var ctx = toks.filter(function (x) { return !/^[,;:()"]$/.test(x); }).slice(-10);
      return { prefix: prefix, ctx: ctx, sentenceStart: ctx.length === 0, prev: lastIsPunct ? null : (ctx.length ? ctx[ctx.length - 1] : '<s>'), midWord: (/[A-Za-z']$/.test(text) && !prefix) || /[0-9_@\/]$/.test(rest) };
    }

    // Number of the subject when the next word fills a verb slot right after it (adverbs in between are skipped).
    function subjectNumber(ctx, tags) {
      var k = ctx.length - 1;
      while (k >= 0 && tags[k] === 'RB') k--;
      if (k < 0) return null;
      var w = ctx[k], tg = tags[k];
      if (w === 'i') return 'i';
      if (w === 'you') return 'you';
      if (PLURAL_PRON[w]) return 'p';
      if (SING_PRON[w]) return 's';
      if (tg === 'NNS') return 'p';
      if (tg === 'NN' && !(k > 0 && PLUR_DET[ctx[k - 1]])) return 's';
      return null;
    }

    function suggest(textBefore, opts) {
      opts = opts || {};
      var limit = opts.limit || MAX_CANDIDATES;
      var P = parse(textBefore);
      if (P.midWord) return [];
      var prefix = lower(P.prefix);
      var tc = tagContext(P.ctx);
      var next = tc.next;
      var fit = new Float64Array(NT);
      for (var t = 0; t < NT; t++) fit[t] = next[t] / prior[t];
      var prevMap = P.prev ? followers(P.prev) : null;
      var prevIdx = P.prev ? index.get(P.prev) : undefined;
      var prevFreq = P.prev === '<s>' ? Math.max(1, data.bigrams['<s>'] ? data.bigrams['<s>'].reduce(function (s2, v, k2) { return k2 % 2 ? s2 + v : s2; }, 0) : 1) : (prevIdx !== undefined ? freq[prevIdx] : 0);
      var subj = subjectNumber(P.ctx, tc.tags);
      var last = P.ctx.length ? P.ctx[P.ctx.length - 1] : null;
      var colls = [];
      for (var c = Math.max(0, P.ctx.length - 2); c < P.ctx.length; c++) {
        var tg = tc.tags[c];
        if (/^VB/.test(tg) || c === P.ctx.length - 1) { var l = collocList(P.ctx[c]); if (l) colls.push(l); }
      }

      var violation = false; // set by score(): the word breaks an explicit a/an or agreement rule
      function score(wi) {
        var w = words[wi];
        violation = false;
        var pu = freq[wi] / total;
        var s = W.uni * Math.log(pu);
        if (prevMap || (prevFreq && P.prev)) {
          var cnt = prevMap ? (prevMap.get(wi) || 0) : 0;
          var pb = prevFreq ? cnt / prevFreq : 0;
          s += W.bi * Math.log((W.lambda * pb + (1 - W.lambda) * pu) / pu);
        }
        var f = 0;
        for (var k = 0; k < NT; k++) { var e = wt[wi * NT + k]; if (e) f += e * fit[k]; }
        s += W.tag * Math.log(f + 1e-3);
        for (var q = 0; q < colls.length; q++) {
          var pos = colls[q].indexOf(w);
          if (pos >= 0) { s += W.colloc - 0.15 * pos; break; }
        }
        if (subj) {
          var pz = wt[wi * NT + T.VBZ], pv = wt[wi * NT + T.VB];
          if (subj === 'p' || subj === 'i' || subj === 'you') {
            s -= W.agree * pz;
            if (SING_ONLY[w] && !(subj === 'i' && (w === 'am' || w === 'was'))) { s -= W.agree + 1; violation = true; }
            if (subj === 'i' && (w === 'are' || w === 'were')) { s -= W.agree; violation = true; }
            if (subj === 'you' && w === 'am') { s -= W.agree; violation = true; }
          } else {
            s -= W.agree * pv * (1 - wt[wi * NT + T.NN] * 0.5);
            if (PLUR_ONLY[w]) { s -= W.agree + 1; violation = true; }
            s += 0.5 * pz;
          }
        }
        if (last === 'a') { if (/^[aeio]/.test(w) || (/^u/.test(w) && !VOWEL_SOUND_EXCEPT.test(w))) { s -= W.article; violation = true; } }
        else if (last === 'an') { if (!/^[aeiou]/.test(w) && !SILENT_H.test(w)) { s -= W.article; violation = true; } }
        if (last && SING_DET[last]) s -= 2 * wt[wi * NT + T.NNS];
        if (last && PLUR_DET[last]) s -= 2 * wt[wi * NT + T.NN] * (1 - wt[wi * NT + T.NNS]);
        return s;
      }

      var typo = prefix.length >= 2 && !index.has(prefix);
      var cand = new Map();
      function consider(wi, kind, extra) {
        var s = score(wi) + (extra || 0);
        var old = cand.get(wi);
        // Real pair data: seen after the previous word at least PAIR_MIN times, and not against a hard rule.
        // Not while correcting a misspelling (the typed word is not in the dictionary): there the sound and spelling
        // match decides, as before.
        var pc = prevMap && P.prev && !typo ? (prevMap.get(wi) || 0) : 0;
        if (!old || old.score < s) cand.set(wi, { i: wi, score: s, kind: kind, pair: (pc >= PAIR_MIN && !violation) ? pc : 0 });
      }
      if (prefix) {
        // completions: binary search for the first word with this prefix
        var lo = 0, hi = nW;
        while (lo < hi) { var mid = (lo + hi) >> 1; if (words[mid] < prefix) lo = mid + 1; else hi = mid; }
        for (var k = lo; k < nW && words[k].lastIndexOf(prefix, 0) === 0; k++) consider(k, k === lo && words[k] === prefix ? 'exact' : 'complete', 0);
        if (prefix.length >= 2 && !index.has(prefix)) {
          var nrm = phoneticNormalize(prefix);
          var b = soundBuckets().get(soundex(nrm)) || [];
          var seen = new Set();
          var addSound = function (wi) {
            if (seen.has(wi)) return;
            seen.add(wi);
            var dn = editDistance(nrm, normCache[wi]);
            var dr = editDistance(prefix, words[wi]);
            if (dn > 2 && dr > 2) return;
            if (dn > 1 && dr > 1 && prefix.length <= 3) return;
            consider(wi, 'soundalike', W.sound - W.soundNorm * dn - W.soundRaw * dr + (dn === 0 ? W.soundSame : 0));
          };
          b.forEach(addSound);
          // plain typos with a different sound code (teh -> the): same first letter, close length
          var lo2 = 0, hi2 = nW, first = prefix[0];
          while (lo2 < hi2) { var m2 = (lo2 + hi2) >> 1; if (words[m2] < first) lo2 = m2 + 1; else hi2 = m2; }
          for (var k2 = lo2; k2 < nW && words[k2][0] === first; k2++) {
            if (Math.abs(words[k2].length - prefix.length) <= 1 && editDistance(prefix, words[k2]) <= 1) addSound(k2);
          }
        }
      } else {
        commonWords().forEach(function (wi) { consider(wi, 'next', 0); });
        if (prevMap) prevMap.forEach(function (_c, wi) { consider(wi, 'next', 0); });
        colls.forEach(function (l) { l.forEach(function (w) { var wi = index.get(w); if (wi !== undefined) consider(wi, 'next', 0); }); });
      }
      if (!prefix) {
        // Next-word suggestions (after a space): only words that often follow the previous word, ranked by the
        // bigram probability count(prev, w) / freq(prev). Nothing at the start of a line or in an empty editor,
        // and nothing when no follower is strong enough. At most NEXT_MAX words, with a stricter relative cut-off.
        var out = [];
        var lineStart = /(^|\n)[ \t]*$/.test(String(textBefore || ''));
        if (!lineStart && /[ \t]$/.test(String(textBefore || '')) && P.prev && P.prev !== '<s>' && prevMap && prevFreq > 0) {
          var rows = [];
          prevMap.forEach(function (cnt, wi) {
            var pr = cnt / prevFreq;
            if (cnt >= NEXT_MIN_COUNT && pr >= NEXT_MIN_PROB) rows.push({ i: wi, prob: pr });
          });
          rows.sort(function (x, y) { return y.prob - x.prob; });
          for (var ri = 0; ri < rows.length && out.length < NEXT_MAX; ri++) {
            if (ri > 0 && rows[ri].prob < rows[0].prob * NEXT_REL) break;
            out.push(rows[ri]);
          }
        }
        var rawN = P.prefix;
        return out.map(function (x) {
          var w = words[x.i];
          if (w === 'i' || /^i'/.test(w)) w = 'I' + w.slice(1);
          else if (P.sentenceStart) w = w[0].toUpperCase() + w.slice(1);
          return { word: w, kind: 'next', score: Math.round(x.prob * 1000) / 1000 };
        });
      }
      // Pair precedence: candidates with real pair data first, by pair count (near-equal counts are ties that the
      // grammar score decides); then everything else by the grammar score.
      var sorted = Array.from(cand.values()).sort(function (x, y) {
        if ((x.pair > 0) !== (y.pair > 0)) return x.pair > 0 ? -1 : 1;
        if (x.pair > 0) {
          var bx = pairBucket(x.pair), by = pairBucket(y.pair);
          if (bx !== by) return by - bx;
        }
        return y.score - x.score;
      });
      var bestScore = -Infinity;
      sorted.forEach(function (x) { if (x.score > bestScore) bestScore = x.score; });
      var list = [], sounds = 0;
      for (var li = 0; li < sorted.length && list.length < Math.min(limit, MAX_CANDIDATES); li++) {
        var c = sorted[li], cw = words[c.i];
        if (cw === prefix) continue; // never suggest exactly what is already typed
        if (c.kind === 'soundalike') { if (sounds >= MAX_SOUNDALIKE) continue; }
        // The first candidate is always shown. Pair-ranked ones must be within PAIR_SPAN of the best pair count;
        // the others (no real pair data) must be within CUTOFF of the best grammar score.
        if (list.length && c.score < list[0].score - CUTOFF) continue; // far below the first one: not shown
        if (c.pair > 0) { if (list.length && list[0].pair > 0 && c.pair * PAIR_SPAN < list[0].pair) continue; }
        else if (list.length && c.score < bestScore - CUTOFF) continue;
        if (c.kind === 'soundalike') sounds++;
        list.push(c);
      }
      var raw = P.prefix;
      return list.map(function (x) {
        var w = words[x.i];
        if (w === 'i' || /^i'/.test(w)) w = 'I' + w.slice(1);
        else if (raw && raw.length > 1 && raw === raw.toUpperCase()) w = w.toUpperCase();
        else if ((raw && /^[A-Z]/.test(raw)) || (!raw && P.sentenceStart)) w = w[0].toUpperCase() + w.slice(1);
        return { word: w, kind: x.kind, score: Math.round(x.score * 100) / 100 };
      });
    }

    return { suggest: suggest, isWord: isWord, tagContext: function (text) { return tagContext(parse(text).ctx).tags; }, parse: parse, size: nW };
  }

  return { soundex: soundex, phoneticNormalize: phoneticNormalize, phoneticKey: phoneticKey, editDistance: editDistance,
    lemmaCandidates: lemmaCandidates, createPredictor: createPredictor, weights: W };
});
