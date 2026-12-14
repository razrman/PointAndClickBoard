'use strict';
// Plain-text editor model for the built-in editor (bottom panel). Pure functions over { text, anchor, focus },
// so the on-screen keys, the suggestion carousel and the unit tests all share one implementation.
// anchor/focus are character offsets; the selection is [min, max). focus is where the caret is drawn.
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.OSK_EDITOR_MODEL = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var WORD = /[A-Za-z0-9'\u2019]/;

  function create(text, caret) {
    text = String(text == null ? '' : text);
    var c = caret == null ? text.length : Math.max(0, Math.min(text.length, caret | 0));
    return { text: text, anchor: c, focus: c };
  }
  function selStart(s) { return Math.min(s.anchor, s.focus); }
  function selEnd(s) { return Math.max(s.anchor, s.focus); }
  function hasSelection(s) { return s.anchor !== s.focus; }
  function selectedText(s) { return s.text.slice(selStart(s), selEnd(s)); }
  function at(s, c) { return { text: s.text, anchor: c, focus: c }; }
  function clamp(s, c) { return Math.max(0, Math.min(s.text.length, c)); }

  function insert(s, str) {
    str = String(str == null ? '' : str);
    var a = selStart(s), b = selEnd(s);
    var t = s.text.slice(0, a) + str + s.text.slice(b);
    return { text: t, anchor: a + str.length, focus: a + str.length };
  }
  function backspace(s) {
    if (hasSelection(s)) return insert(s, '');
    if (s.focus === 0) return s;
    var c = s.focus;
    var t = s.text.slice(0, c - 1) + s.text.slice(c);
    return { text: t, anchor: c - 1, focus: c - 1 };
  }
  function del(s) {
    if (hasSelection(s)) return insert(s, '');
    if (s.focus >= s.text.length) return s;
    return { text: s.text.slice(0, s.focus) + s.text.slice(s.focus + 1), anchor: s.focus, focus: s.focus };
  }
  function moveTo(s, c, extend) {
    c = clamp(s, c);
    return extend ? { text: s.text, anchor: s.anchor, focus: c } : at(s, c);
  }
  function left(s, extend) {
    if (!extend && hasSelection(s)) return at(s, selStart(s));
    return moveTo(s, s.focus - 1, extend);
  }
  function right(s, extend) {
    if (!extend && hasSelection(s)) return at(s, selEnd(s));
    return moveTo(s, s.focus + 1, extend);
  }
  function lineStart(s, c) { var i = s.text.lastIndexOf('\n', c - 1); return i + 1; }
  function lineEnd(s, c) { var i = s.text.indexOf('\n', c); return i < 0 ? s.text.length : i; }
  function home(s, extend) { return moveTo(s, lineStart(s, s.focus), extend); }
  function end(s, extend) { return moveTo(s, lineEnd(s, s.focus), extend); }
  function vertical(s, dir, extend) {
    var ls = lineStart(s, s.focus), col = s.focus - ls;
    if (dir < 0) {
      if (ls === 0) return moveTo(s, 0, extend);
      var ps = lineStart(s, ls - 1);
      return moveTo(s, Math.min(ps + col, ls - 1), extend);
    }
    var le = lineEnd(s, s.focus);
    if (le >= s.text.length) return moveTo(s, s.text.length, extend);
    var ns = le + 1;
    return moveTo(s, Math.min(ns + col, lineEnd(s, ns)), extend);
  }
  function up(s, extend) { return vertical(s, -1, extend); }
  function down(s, extend) { return vertical(s, 1, extend); }
  function selectAll(s) { return { text: s.text, anchor: 0, focus: s.text.length }; }
  function clear() { return create(''); }

  // The word being typed: word characters right before the caret (and any directly after it).
  function currentWord(s) {
    var c = s.focus, a = c, b = c;
    while (a > 0 && WORD.test(s.text[a - 1])) a--;
    while (b < s.text.length && WORD.test(s.text[b])) b++;
    return { start: a, end: b, word: s.text.slice(a, c) };
  }
  // True when at least one letter of the current word is right before the caret, i.e. a word is being typed.
  // The suggestion carousel only shows candidates then (not after a space or in an empty editor).
  function isTypingWord(s) {
    var before = textBefore(s);
    if (!/[A-Za-z'\u2019]$/.test(before)) return false;
    return /[A-Za-z]/.test(currentWord(s).word);
  }

  // True when the caret is right after a space that follows a word on the same line, where strong
  // next-word suggestions may be shown. False in an empty editor and at the start of a line.
  function isAfterSpace(s) {
    var before = textBefore(s);
    return /[A-Za-z0-9.,;:!?'")”][ \t]+$/.test(before) && !/(^|\n)[ \t]*$/.test(before);
  }

  // Text the predictor reads: everything before the caret.
  function textBefore(s) { return s.text.slice(0, selStart(s)); }

  // Tap on a suggestion: replace the word being typed (or the selection) with it and add one space.
  function applySuggestion(s, word) {
    word = String(word || '');
    if (!word) return s;
    if (hasSelection(s)) s = insert(s, '');
    var w = currentWord(s);
    var before = s.text.slice(0, w.start);
    var after = s.text.slice(w.end);
    var lead = '';
    if (w.start === w.end && before && !/[\s(\["\u201c]$/.test(before)) lead = ' ';
    var tail = /^\s/.test(after) ? '' : ' ';
    var t = before + lead + word + tail + after;
    var c = before.length + lead.length + word.length + (tail ? 1 : 1);
    return { text: t, anchor: c, focus: c };
  }

  // Undo stack helper: keeps the last few states.
  function History(limit) { this.limit = limit || 100; this.stack = []; }
  History.prototype.push = function (s) { this.stack.push(s); if (this.stack.length > this.limit) this.stack.shift(); };
  History.prototype.pop = function () { return this.stack.pop() || null; };

  return { create: create, insert: insert, backspace: backspace, del: del, left: left, right: right, home: home, end: end,
    up: up, down: down, selectAll: selectAll, clear: clear, currentWord: currentWord, textBefore: textBefore, isTypingWord: isTypingWord, isAfterSpace: isAfterSpace,
    applySuggestion: applySuggestion, selStart: selStart, selEnd: selEnd, hasSelection: hasSelection,
    selectedText: selectedText, moveTo: moveTo, History: History };
});
