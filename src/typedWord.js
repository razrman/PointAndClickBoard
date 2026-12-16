'use strict';
// Tracks the word being typed with the on-screen keyboard's keys into another app, so the suggestion strip above
// the keys can follow it while the built-in editor is closed. Pure logic, used in the renderer
// (window.OSK_TYPED) and in Node for the unit tests. Nothing is stored or logged.
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.OSK_TYPED = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var MAX = 300; // characters of recent typing kept as context for the predictor
  var WORD_CH = /[A-Za-z'\u2019]/;

  function create() { return { text: '' }; }
  function trim(t) { return t.length > MAX ? t.slice(-MAX) : t; }

  // The word right at the end of the tracked text (the one being typed), or ''.
  function currentWord(st) {
    var m = String(st.text || '').match(/[A-Za-z'\u2019]*$/);
    return m ? m[0] : '';
  }

  // A character typed by a key. Letters and apostrophes extend the word; anything else ends it but stays in the
  // text as context (the previous word, for word-pair ranking).
  function char(st, ch) {
    ch = String(ch == null ? '' : ch);
    if (!ch) return st;
    return { text: trim(st.text + ch) };
  }

  // A named key. Backspace removes the last tracked character; Space, Enter and Tab end the word; keys that move
  // the caret or edit elsewhere (arrows, Home/End, Delete, Esc, function keys, ...) make the tracked text
  // unreliable, so they clear it.
  function key(st, name) {
    name = String(name || '');
    if (name === 'Backspace') return { text: st.text.slice(0, -1) };
    if (name === 'Space') return { text: trim(st.text + ' ') };
    if (name === 'Enter' || name === 'NumEnter') return { text: trim(st.text + '\n') };
    if (name === 'Tab') return { text: trim(st.text + '\t') };
    if (/^NumPad[0-9]$/.test(name) || name === 'Decimal') return { text: trim(st.text + (name === 'Decimal' ? '.' : name.slice(6))) };
    if (name === 'CapsLock' || name === 'NumLock' || name === 'ScrollLock') return st;
    return create();
  }

  // What to type into the app to use suggestion "word": keep the letters already typed when the suggestion
  // continues them (case-insensitive), otherwise delete the typed letters first; then the rest and one space.
  function completion(st, word) {
    word = String(word || '');
    var typed = currentWord(st);
    var keeps = typed && word.length >= typed.length && word.slice(0, typed.length).toLowerCase() === typed.toLowerCase();
    return { backspaces: keeps || !typed ? 0 : typed.length, text: (keeps ? word.slice(typed.length) : word) + ' ' };
  }

  // The tracked text after a completion was typed.
  function applyCompletion(st, word) {
    var c = completion(st, word);
    var t = c.backspaces ? st.text.slice(0, -c.backspaces) : st.text;
    return { text: trim(t + c.text) };
  }

  // A physical-keyboard key (on-screen key id such as 'char:a' or 'key:Space'), with Shift / Caps Lock state.
  // Returns the same state changes as the on-screen keys. Letters follow Shift xor Caps Lock.
  var SHIFTED = { '\u0060': '~', '1': '!', '2': '@', '3': '#', '4': '$', '5': '%', '6': '^', '7': '&', '8': '*', '9': '(', '0': ')',
    '-': '_', '=': '+', '[': '{', ']': '}', '\\': '|', ';': ':', "'": '"', ',': '<', '.': '>', '/': '?' };
  function physical(st, id, mods) {
    mods = mods || {};
    id = String(id || '');
    if (mods.ctrl || mods.alt || mods.meta) {
      // Shortcuts (Cmd+C, Ctrl+V, ...) can change the text in ways we cannot see: forget it.
      if (id === 'shift' || id === 'caps' || id.indexOf('mod:') === 0) return st;
      return create();
    }
    if (id.indexOf('char:') === 0) {
      var c = id.slice(5);
      if (/^[a-z]$/.test(c)) return char(st, (!!mods.shift !== !!mods.caps) ? c.toUpperCase() : c);
      return char(st, mods.shift && SHIFTED[c] ? SHIFTED[c] : c);
    }
    if (id.indexOf('key:') === 0) return key(st, id.slice(4));
    return st; // Shift, Caps Lock, Ctrl, Alt, Cmd
  }

  return { create: create, char: char, key: key, currentWord: currentWord, completion: completion,
    applyCompletion: applyCompletion, physical: physical, WORD_CH: WORD_CH };
});
