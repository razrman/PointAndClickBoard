'use strict';
// Calculator paper tape: formatting of entries, plain-text export and recall. Pure functions (unit-tested).
// An entry: { lines: [{ op, text }], result, recall, base? }
//   lines: the operands of one calculation, op is the operator printed in the left column ('' for the first)
//   result: text printed after '='
//   recall: value put back into the display when the entry is clicked
(function () {
  var MAX_LINES = 500;

  function Tape(maxLines) {
    this.maxLines = maxLines || MAX_LINES;
    this.entries = [];
  }
  Tape.prototype.lineCount = function () {
    return this.entries.reduce(function (n, e) { return n + e.lines.length + 2; }, 0);
  };
  Tape.prototype.add = function (entry) {
    this.entries.push(entry);
    while (this.entries.length > 1 && this.lineCount() > this.maxLines) this.entries.shift();
    return entry;
  };
  Tape.prototype.clear = function () { this.entries = []; };

  // Splits an expression such as "1250 × 0.08 + 37" into receipt lines. Operators at the start of a number
  // (unary minus) stay with the number. Function calls and parentheses stay inside the operand text.
  function splitExpression(expr) {
    var s = String(expr || '').replace(/\s*=\s*$/, '').trim();
    var lines = [];
    var cur = '';
    var op = '';
    var depth = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (c === '(') depth++;
      if (c === ')') depth--;
      var isOp = depth === 0 && (c === '+' || c === '\u2212' || c === '-' || c === '\u00d7' || c === '\u00f7' || c === '*' || c === '/');
      var prev = cur.replace(/\s+$/, '').slice(-1);
      var unary = isOp && (cur.trim() === '' || /[+\u2212\-\u00d7\u00f7*\/^(,]$/.test(prev) || /[eE]/.test(prev) && /[\u2212\-+]/.test(c));
      if (isOp && !unary && cur.trim() !== '') {
        lines.push({ op: op, text: cur.trim() });
        op = c === '-' ? '\u2212' : (c === '*' ? '\u00d7' : (c === '/' ? '\u00f7' : c));
        cur = '';
      } else {
        cur += c;
      }
    }
    if (cur.trim() !== '' || !lines.length) lines.push({ op: op, text: cur.trim() });
    return lines;
  }

  // Standard / scientific: entry from the evaluated expression and its result.
  function expressionEntry(expr, result) {
    var r = String(result);
    return { lines: splitExpression(expr), result: r, recall: r.replace(/\u2212/g, '-'), kind: 'expr' };
  }

  // Programmer: a op b = r, all shown in the base that was used.
  function programmerEntry(a, op, b, result, base) {
    var lines = [{ op: '', text: String(a) }];
    if (op !== null && op !== undefined && b !== null && b !== undefined) lines.push({ op: String(op), text: String(b) });
    return { lines: lines, result: String(result), recall: String(result), base: base || 'DEC', kind: 'prog' };
  }

  function pad(s, n) { s = String(s); while (s.length < n) s = ' ' + s; return s; }

  // Plain text of the whole tape (for Copy tape).
  function toText(entries, width) {
    var w = width || 24;
    var out = [];
    entries.forEach(function (e) {
      if (e.base) out.push(pad('[' + e.base + ']', w));
      e.lines.forEach(function (l) { out.push((l.op ? l.op : ' ') + ' ' + pad(l.text, w - 2)); });
      out.push('  ' + new Array(w - 1).join('\u2500'));
      out.push('= ' + pad(e.result, w - 2));
      out.push('');
    });
    return out.join('\n').replace(/\n+$/, '\n');
  }

  var api = { Tape: Tape, MAX_LINES: MAX_LINES, splitExpression: splitExpression, expressionEntry: expressionEntry, programmerEntry: programmerEntry, toText: toText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.OSK_TAPE = api;
})();

