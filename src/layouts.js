'use strict';
// Keyboard layouts. Works as a CommonJS module (tests) and as a plain <script> (renderer).
// Key types:
//   char   {k, s, alpha}  -> types k, or s when shifted
//   key    {name}         -> taps a named special key
//   shift / caps          -> modifier state
//   layout {to}           -> switch layout
//   space                 -> space bar
(function () {
  function chars(str, alpha) {
    return str.split('').map(function (c) { return { t: 'char', k: c, s: c.toUpperCase(), alpha: !!alpha }; });
  }
  function pairs(list) {
    return list.map(function (p) { return { t: 'char', k: p[0], s: p[1], alpha: false }; });
  }
  function plain(str) {
    return str.split('').map(function (c) { return { t: 'char', k: c, s: c, alpha: false }; });
  }
  function special(name, label, w) { return { t: 'key', name: name, label: label, w: w || 1, cls: 'special' }; }

  var qwerty = [
    pairs([['`', '~'], ['1', '!'], ['2', '@'], ['3', '#'], ['4', '$'], ['5', '%'], ['6', '^'], ['7', '&'], ['8', '*'], ['9', '('], ['0', ')'], ['-', '_'], ['=', '+']])
      .concat([special('Backspace', '\u232B', 1.7)]),
    [special('Tab', 'Tab', 1.5)].concat(chars('qwertyuiop', true)).concat(pairs([['[', '{'], [']', '}'], ['\\', '|']])),
    [{ t: 'caps', label: 'Caps', w: 1.8, cls: 'special' }].concat(chars('asdfghjkl', true)).concat(pairs([[';', ':'], ["'", '"']])).concat([special('Enter', 'Enter', 1.9)]),
    [{ t: 'shift', label: 'Shift', w: 2.3, cls: 'special' }].concat(chars('zxcvbnm', true)).concat(pairs([[',', '<'], ['.', '>'], ['/', '?']])).concat([{ t: 'shift', label: 'Shift', w: 2.3, cls: 'special' }]),
    [
      { t: 'layout', to: 'symbols', label: '#+=', w: 2, cls: 'special toggle' },
      special('Escape', 'Esc', 1.2),
      { t: 'space', label: 'Space', w: 6 },
      special('Left', '\u2190', 1), special('Right', '\u2192', 1),
      special('Up', '\u2191', 1), special('Down', '\u2193', 1),
    ],
  ];

  var symbols = [
    plain('!@#$%^&*()').concat([special('Backspace', '\u232B', 1.7)]),
    plain('~`-_=+[]{}\\|'),
    plain(';:\'",.<>/?').concat([special('Enter', 'Enter', 1.9)]),
    plain('\u20AC\u00A3\u00A5\u00A2\u00A9\u00AE\u2122\u00B0\u00B1\u00D7\u00F7\u2022\u2026\u2014'),
    [
      { t: 'layout', to: 'qwerty', label: 'ABC 123', w: 1.8, cls: 'special toggle' },
      special('Tab', 'Tab', 1.2),
      { t: 'space', label: 'Space', w: 4 },
      special('Delete', 'Del', 1.1), special('Home', 'Home', 1.1), special('End', 'End', 1.1),
      special('Left', '\u2190', 1), special('Right', '\u2192', 1), special('Up', '\u2191', 1), special('Down', '\u2193', 1),
    ],
  ];

  var LAYOUTS = { qwerty: qwerty, symbols: symbols };
  if (typeof module !== 'undefined' && module.exports) module.exports = LAYOUTS;
  else window.OSK_LAYOUTS = LAYOUTS;
})();

