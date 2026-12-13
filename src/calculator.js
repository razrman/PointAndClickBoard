'use strict';
// Calculator logic: safe expression evaluator (no eval/Function), scientific functions,
// programmer mode (BigInt, word sizes, two's complement) and Base64. CommonJS + browser global.
(function () {
  // ---------- expression evaluator ----------
  var FUNCS = {
    sin: 1, cos: 1, tan: 1, asin: 1, acos: 1, atan: 1, sqrt: 1, ln: 1, log: 1, exp: 1, exp10: 1,
    sqr: 1, inv: 1, fact: 1, abs: 1, neg: 1, root: 2, pow: 2,
  };

  function tokenize(src) {
    var s = String(src).replace(/\u00d7/g, '*').replace(/\u00f7/g, '/').replace(/\u2212/g, '-')
      .replace(/\u03c0/g, ' pi ').replace(/\u221a/g, ' sqrt ');
    var out = [], i = 0;
    while (i < s.length) {
      var c = s[i];
      if (c === ' ' || c === '\t') { i++; continue; }
      if (/[0-9.]/.test(c)) {
        var m = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(s.slice(i));
        if (!m) throw new Error('Bad number');
        out.push({ t: 'num', v: parseFloat(m[0]) });
        i += m[0].length;
        continue;
      }
      if (/[A-Za-z_]/.test(c)) {
        var id = /^[A-Za-z_][A-Za-z_0-9]*/.exec(s.slice(i))[0];
        out.push({ t: 'id', v: id.toLowerCase() });
        i += id.length;
        continue;
      }
      if ('+-*/^%!(),'.indexOf(c) >= 0) { out.push({ t: c }); i++; continue; }
      throw new Error('Unexpected character: ' + c);
    }
    return out;
  }

  function factorial(n) {
    if (n < 0 || Math.floor(n) !== n) throw new Error('n! needs a non-negative integer');
    if (n > 170) return Infinity;
    var r = 1;
    for (var k = 2; k <= n; k++) r *= k;
    return r;
  }

  // Recursive-descent parser/evaluator.
  // precedence: + -  <  * / implicit  <  unary -  <  ^ (right)  <  postfix ! %
  function evaluate(src, opts) {
    var deg = !opts || opts.angle !== 'rad';
    var toks = tokenize(src), pos = 0;
    function peek() { return toks[pos]; }
    function next() { return toks[pos++]; }
    function isOp(c) { var t = peek(); return t && t.t === c; }

    function startsPrimary(t) {
      return t && (t.t === 'num' || t.t === 'id' || t.t === '(');
    }

    function primary() {
      var t = next();
      if (!t) throw new Error('Unexpected end of expression');
      if (t.t === 'num') return t.v;
      if (t.t === '(') {
        var v = expr();
        if (!isOp(')')) throw new Error('Missing )');
        next();
        return v;
      }
      if (t.t === 'id') {
        if (t.v === 'pi') return Math.PI;
        if (t.v === 'e') return Math.E;
        if (FUNCS[t.v]) {
          if (!isOp('(')) throw new Error(t.v + ' needs (');
          next();
          var args = [expr()];
          while (isOp(',')) { next(); args.push(expr()); }
          if (!isOp(')')) throw new Error('Missing )');
          next();
          if (args.length !== FUNCS[t.v] && !(FUNCS[t.v] === 1 && args.length === 1)) throw new Error('Wrong argument count for ' + t.v);
          return callFn(t.v, args);
        }
        throw new Error('Unknown name: ' + t.v);
      }
      throw new Error('Unexpected token');
    }

    function callFn(name, a) {
      var x = a[0];
      var toRad = function (v) { return deg ? v * Math.PI / 180 : v; };
      var fromRad = function (v) { return deg ? v * 180 / Math.PI : v; };
      switch (name) {
        case 'sin': return Math.sin(toRad(x));
        case 'cos': return Math.cos(toRad(x));
        case 'tan': return Math.tan(toRad(x));
        case 'asin': return fromRad(Math.asin(x));
        case 'acos': return fromRad(Math.acos(x));
        case 'atan': return fromRad(Math.atan(x));
        case 'sqrt': return Math.sqrt(x);
        case 'ln': return Math.log(x);
        case 'log': return Math.log10(x);
        case 'exp': return Math.exp(x);
        case 'exp10': return Math.pow(10, x);
        case 'sqr': return x * x;
        case 'inv': return 1 / x;
        case 'fact': return factorial(x);
        case 'abs': return Math.abs(x);
        case 'neg': return -x;
        case 'root': { var n = a[0], y = a[1]; if (y < 0) { if (Math.abs(n % 2) === 1) return -Math.pow(-y, 1 / n); return NaN; } return Math.pow(y, 1 / n); }
        case 'pow': return Math.pow(a[0], a[1]);
      }
      throw new Error('Unknown function');
    }

    function postfix() {
      var v = primary();
      for (;;) {
        if (isOp('!')) { next(); v = factorial(v); }
        else if (isOp('%')) { next(); v = v / 100; }
        else break;
      }
      return v;
    }

    function power() {
      var base = postfix();
      if (isOp('^')) { next(); var ex = unary(); return Math.pow(base, ex); }
      return base;
    }

    function unary() {
      if (isOp('-')) { next(); return -unary(); }
      if (isOp('+')) { next(); return unary(); }
      return power();
    }

    function term() {
      var v = unary();
      for (;;) {
        if (isOp('*')) { next(); v *= unary(); }
        else if (isOp('/')) { next(); v /= unary(); }
        else if (startsPrimary(peek())) { v *= unary(); } // implicit multiplication: 2pi, 3(4)
        else break;
      }
      return v;
    }

    function expr() {
      var v = term();
      for (;;) {
        if (isOp('+')) { next(); v += term(); }
        else if (isOp('-')) { next(); v -= term(); }
        else break;
      }
      return v;
    }

    if (!toks.length) return 0;
    var result = expr();
    if (pos !== toks.length) throw new Error('Unexpected input');
    return result;
  }

  // Clean display of a floating result.
  function formatNumber(x) {
    if (typeof x !== 'number') x = Number(x);
    if (Number.isNaN(x)) return 'Error';
    if (!Number.isFinite(x)) return x > 0 ? '\u221e' : '-\u221e';
    if (Object.is(x, -0)) x = 0;
    var a = Math.abs(x);
    if (a !== 0 && (a >= 1e15 || a < 1e-9)) return x.toExponential(9).replace(/\.?0+e/, 'e');
    return String(parseFloat(x.toPrecision(12)));
  }

  // ---------- programmer mode ----------
  var BASES = { BIN: 2, OCT: 8, DEC: 10, HEX: 16 };

  function maskFor(bits) { return (1n << BigInt(bits)) - 1n; }

  // Wrap an arbitrary integer into the word, returned as unsigned bits.
  function toWord(value, bits) {
    return BigInt(value) & maskFor(bits);
  }

  // Interpret unsigned word bits as signed two's complement.
  function signedValue(word, bits) {
    var w = toWord(word, bits);
    var half = 1n << BigInt(bits - 1);
    return w >= half ? w - (1n << BigInt(bits)) : w;
  }

  function formatBase(word, bits, base) {
    var w = toWord(word, bits);
    if (base === 10) return signedValue(w, bits).toString(10);
    var s = w.toString(base).toUpperCase();
    if (base === 2) { while (s.length < bits) s = '0' + s; s = s.replace(/(.{4})(?=.)/g, '$1 '); }
    return s;
  }

  function parseInBase(str, baseName) {
    var base = BASES[baseName];
    var s = String(str).replace(/\s+/g, '').toUpperCase();
    var neg = false;
    if (s[0] === '-') { neg = true; s = s.slice(1); }
    if (!s) return 0n;
    var digits = '0123456789ABCDEF'.slice(0, base);
    var v = 0n;
    for (var i = 0; i < s.length; i++) {
      var d = digits.indexOf(s[i]);
      if (d < 0) throw new Error('Invalid digit for ' + baseName);
      v = v * BigInt(base) + BigInt(d);
    }
    return neg ? -v : v;
  }

  function digitValid(ch, baseName) {
    var base = BASES[baseName];
    var d = '0123456789ABCDEF'.indexOf(String(ch).toUpperCase());
    return d >= 0 && d < base;
  }

  function bitwise(op, a, b, bits) {
    var x = toWord(a, bits), y = b === undefined ? 0n : toWord(b, bits);
    var n = BigInt(bits);
    switch (op) {
      case 'AND': return x & y;
      case 'OR': return x | y;
      case 'XOR': return x ^ y;
      case 'NOT': return (~x) & maskFor(bits);
      case 'SHL': return (x << y) & maskFor(bits);
      case 'SHR': return x >> y; // logical on unsigned bits
      case 'SAR': return toWord(signedValue(x, bits) >> y, bits); // arithmetic
      case 'MOD': if (y === 0n) throw new Error('Division by zero'); return signedValue(x, bits) % signedValue(y, bits) & maskFor(bits);
      case 'ADD': return (x + y) & maskFor(bits);
      case 'SUB': return (x - y) & maskFor(bits);
      case 'MUL': return (x * y) & maskFor(bits);
      case 'DIV': {
        if (signedValue(y, bits) === 0n) throw new Error('Division by zero');
        var q = signedValue(x, bits) / signedValue(y, bits);
        return toWord(q, bits);
      }
    }
    throw new Error('Unknown op ' + op);
  }

  // ---------- Base64 (UTF-8 safe) ----------
  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

  function bytesToBase64(bytes) {
    var out = '';
    for (var i = 0; i < bytes.length; i += 3) {
      var b0 = bytes[i], b1 = i + 1 < bytes.length ? bytes[i + 1] : 0, b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
      out += B64[b0 >> 2] + B64[((b0 & 3) << 4) | (b1 >> 4)];
      out += i + 1 < bytes.length ? B64[((b1 & 15) << 2) | (b2 >> 6)] : '=';
      out += i + 2 < bytes.length ? B64[b2 & 63] : '=';
    }
    return out;
  }

  function base64ToBytes(str) {
    var s = String(str).replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new Error('Invalid Base64');
    var out = [];
    for (var i = 0; i < s.length; i += 4) {
      var c = [0, 1, 2, 3].map(function (k) { return s[i + k] === '=' ? -1 : B64.indexOf(s[i + k]); });
      out.push((c[0] << 2) | (c[1] >> 4));
      if (c[2] >= 0) out.push(((c[1] & 15) << 4) | (c[2] >> 2));
      if (c[3] >= 0) out.push(((c[2] & 3) << 6) | c[3]);
    }
    return out;
  }

  function utf8Encode(text) {
    if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(String(text)));
    return Array.from(unescape(encodeURIComponent(String(text)))).map(function (c) { return c.charCodeAt(0); });
  }

  function utf8Decode(bytes) {
    var u8 = Uint8Array.from(bytes);
    if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8', { fatal: true }).decode(u8);
    throw new Error('No TextDecoder');
  }

  function base64Encode(text) { return bytesToBase64(utf8Encode(text)); }
  function base64Decode(b64) { return utf8Decode(base64ToBytes(b64)); }

  // Bytes of the word, big-endian, as Base64.
  function wordToBase64(word, bits) {
    var w = toWord(word, bits), bytes = [];
    for (var i = bits / 8 - 1; i >= 0; i--) bytes.push(Number((w >> BigInt(i * 8)) & 0xffn));
    return bytesToBase64(bytes);
  }

  var api = {
    evaluate: evaluate, formatNumber: formatNumber, tokenize: tokenize, factorial: factorial,
    BASES: BASES, toWord: toWord, signedValue: signedValue, formatBase: formatBase, parseInBase: parseInBase,
    digitValid: digitValid, bitwise: bitwise, maskFor: maskFor,
    base64Encode: base64Encode, base64Decode: base64Decode, wordToBase64: wordToBase64,
    bytesToBase64: bytesToBase64, base64ToBytes: base64ToBytes,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.OSK_CALC = api;
})();
