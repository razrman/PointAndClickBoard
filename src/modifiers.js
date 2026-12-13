'use strict';
// Sticky modifier keys (Ctrl, Alt/Option, Cmd/Win/Super) and their per-OS labels and nut-js key names.
// Works as a CommonJS module (main process, tests) and as a plain <script> (renderer).
//
// State per modifier: 'off' | 'once' (one-shot: applies to the next key, then releases) | 'lock' (stays until tapped again).
//   tap while off               -> once
//   tap again within DOUBLE_MS  -> lock   (double-tap)
//   tap while once (later)      -> off
//   tap while lock              -> off
// After a key is sent, one-shot modifiers are released; locked ones stay.
(function () {
  var MODS = ['ctrl', 'alt', 'meta'];
  var DOUBLE_MS = 400;

  function createState() { return { ctrl: 'off', alt: 'off', meta: 'off', lastTap: { ctrl: 0, alt: 0, meta: 0 } }; }

  function tap(state, mod, now) {
    if (MODS.indexOf(mod) < 0) throw new Error('Unknown modifier: ' + mod);
    var t = typeof now === 'number' ? now : Date.now();
    var cur = state[mod];
    if (cur === 'off') state[mod] = 'once';
    else if (cur === 'once') state[mod] = (t - state.lastTap[mod] <= DOUBLE_MS) ? 'lock' : 'off';
    else state[mod] = 'off';
    state.lastTap[mod] = t;
    return state[mod];
  }

  // Modifiers that apply to the next key, in a stable order.
  function active(state) { return MODS.filter(function (m) { return state[m] !== 'off'; }); }
  function anyActive(state) { return active(state).length > 0; }

  // Call after a key press (or a typed character) was sent.
  function consume(state) {
    MODS.forEach(function (m) { if (state[m] === 'once') state[m] = 'off'; });
    return state;
  }

  function clear(state) { MODS.forEach(function (m) { state[m] = 'off'; }); return state; }

  // Labels shown on the keys.
  function labels(platform) {
    if (platform === 'darwin') {
      return { ctrl: { sym: '\u2303', name: 'control' }, alt: { sym: '\u2325', name: 'option' }, meta: { sym: '\u2318', name: 'command' } };
    }
    if (platform === 'win32') {
      return { ctrl: { sym: '', name: 'Ctrl' }, alt: { sym: '', name: 'Alt' }, meta: { sym: '\u229E', name: 'Win' } };
    }
    return { ctrl: { sym: '', name: 'Ctrl' }, alt: { sym: '', name: 'Alt' }, meta: { sym: '', name: 'Super', icon: 'penguin' } };
  }

  // nut-js Key names for the modifiers (LeftSuper is Cmd on macOS and the Windows/Super key elsewhere).
  function nutNames(mods, shift) {
    var map = { ctrl: 'LeftControl', alt: 'LeftAlt', meta: 'LeftSuper' };
    var out = [];
    if (shift) out.push('LeftShift');
    (mods || []).forEach(function (m) { if (map[m] && out.indexOf(map[m]) < 0) out.push(map[m]); });
    return out;
  }

  // US-layout character -> [nut-js key name, needs Shift]. Used when modifiers are held, because a shortcut needs the
  // physical key, not typed text.
  var CHAR_KEYS = (function () {
    var t = {};
    'abcdefghijklmnopqrstuvwxyz'.split('').forEach(function (c) { t[c] = [c.toUpperCase(), false]; t[c.toUpperCase()] = [c.toUpperCase(), true]; });
    var digits = [['1', '!'], ['2', '@'], ['3', '#'], ['4', '$'], ['5', '%'], ['6', '^'], ['7', '&'], ['8', '*'], ['9', '('], ['0', ')']];
    digits.forEach(function (p) { t[p[0]] = ['Num' + p[0], false]; t[p[1]] = ['Num' + p[0], true]; });
    [['\u0060', '~', 'Grave'], ['-', '_', 'Minus'], ['=', '+', 'Equal'], ['[', '{', 'LeftBracket'], [']', '}', 'RightBracket'],
      ['\\', '|', 'Backslash'], [';', ':', 'Semicolon'], ["'", '"', 'Quote'], [',', '<', 'Comma'], ['.', '>', 'Period'], ['/', '?', 'Slash'],
    ].forEach(function (p) { t[p[0]] = [p[2], false]; t[p[1]] = [p[2], true]; });
    t[' '] = ['Space', false];
    t['\n'] = ['Return', false];
    t['\t'] = ['Tab', false];
    return t;
  })();

  function charToKey(ch) {
    var m = CHAR_KEYS[ch];
    return m ? { key: m[0], shift: m[1] } : null;
  }

  var api = { MODS: MODS, DOUBLE_MS: DOUBLE_MS, createState: createState, tap: tap, active: active, anyActive: anyActive,
    consume: consume, clear: clear, labels: labels, nutNames: nutNames, charToKey: charToKey };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.OSK_MODS = api;
})();

