'use strict';
// Strong password generator using crypto.getRandomValues with rejection sampling
// (no Math.random, no modulo bias). CommonJS + browser global.
(function () {
  var CLASSES = {
    upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    lower: 'abcdefghijklmnopqrstuvwxyz',
    digits: '0123456789',
    // Shell-safe: usable unquoted on a bash/zsh command line.
    symbols: '_-.,+=@%:',
    symbolsFull: '!@#$%^&*()-_=+[]{};:,.<>?/~',
  };
  var LOOKALIKE = '0O1lI';
  // Upper, lower and digits are always included; symbols (shell-safe) are on by default.
  var DEFAULTS = { length: 18, symbols: true, fullSymbols: false, excludeLookalikes: false };

  function randomInt(n, rng) {
    // Uniform integer in [0, n) by rejecting values in the incomplete last bucket.
    if (n <= 0) throw new Error('empty range');
    rng = rng || defaultRng;
    var limit = Math.floor(4294967296 / n) * n;
    var buf = new Uint32Array(1);
    for (;;) {
      rng(buf);
      if (buf[0] < limit) return buf[0] % n;
    }
  }

  function defaultRng(buf) {
    var c = typeof crypto !== 'undefined' ? crypto : require('crypto').webcrypto;
    c.getRandomValues(buf);
  }

  function normalize(opts) {
    var o = Object.assign({}, DEFAULTS, opts || {});
    o.length = Math.max(8, Math.min(64, Math.round(Number(o.length) || DEFAULTS.length)));
    return o;
  }

  function charsets(o) {
    var sets = [];
    ['upper', 'lower', 'digits'].forEach(function (k) {
      var s = CLASSES[k];
      if (o.excludeLookalikes) s = s.split('').filter(function (c) { return LOOKALIKE.indexOf(c) < 0; }).join('');
      sets.push(s);
    });
    if (o.symbols) {
      var s = o.fullSymbols ? CLASSES.symbolsFull : CLASSES.symbols;
      if (o.excludeLookalikes) s = s.split('').filter(function (c) { return LOOKALIKE.indexOf(c) < 0; }).join('');
      if (s) sets.push(s);
    }
    return sets;
  }

  function generatePassword(opts, rng) {
    var o = normalize(opts);
    rng = rng || defaultRng;
    var sets = charsets(o);
    if (!sets.length) throw new Error('Select at least one character type');
    var all = sets.join('');
    var chars = [];
    sets.forEach(function (s) { chars.push(s[randomInt(s.length, rng)]); });
    while (chars.length < o.length) chars.push(all[randomInt(all.length, rng)]);
    for (var i = chars.length - 1; i > 0; i--) {
      var j = randomInt(i + 1, rng);
      var t = chars[i]; chars[i] = chars[j]; chars[j] = t;
    }
    // Never start with '-' (would look like a command-line option).
    if (chars[0] === '-') {
      var swap = [];
      for (var k = 1; k < chars.length; k++) if (chars[k] !== '-') swap.push(k);
      if (swap.length) {
        var j2 = swap[randomInt(swap.length, rng)];
        var t2 = chars[0]; chars[0] = chars[j2]; chars[j2] = t2;
      }
    }
    return chars.join('');
  }

  function mask(pw) { return '\u2022'.repeat(Array.from(String(pw)).length); }

  var api = { generatePassword: generatePassword, randomInt: randomInt, CLASSES: CLASSES, LOOKALIKE: LOOKALIKE, DEFAULTS: DEFAULTS, mask: mask, charsets: charsets };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.OSK_PW = api;
})();
