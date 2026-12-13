'use strict';
// Keyboard layouts. Works as a CommonJS module (tests) and as a plain <script> (renderer).
// Two styles:
//   'mac' - like an Apple Magic Keyboard with numeric keypad (macOS)
//   'pc'  - like a PC 104-key keyboard (Windows and Linux)
// Key types:
//   char   {k, s, alpha}  -> types k, or s when shifted
//   key    {name}         -> taps a named special key
//   shift / caps          -> modifier state
//   layout {to}           -> switch layout
//   space                 -> space bar
//   mod    {mod: ctrl|alt|meta} -> sticky modifier (labels are per OS, see modifiers.js)
//   fn                    -> Mac fn key (shown for looks; sends nothing)
//   gap                   -> spacer (between key groups)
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
  function mod(m, w) { return { t: 'mod', mod: m, w: w || 1.4, cls: 'special mod' }; }
  function gap(w) { return { t: 'gap', w: w || 0.45 }; }

  // 'mac' on macOS, 'pc' elsewhere. override (env OSK_LAYOUT, or 'mac'/'pc') wins, for screenshots and testing.
  function styleFor(platform, override) {
    var o = String(override || '').toLowerCase();
    if (o === 'mac') return 'mac';
    if (o === 'pc' || o === 'win' || o === 'windows' || o === 'linux') return 'pc';
    return platform === 'darwin' ? 'mac' : 'pc';
  }

  // Which OS the key labels imitate: 'darwin' | 'win32' | 'linux'. OSK_LAYOUT=linux / win / mac forces it for screenshots.
  function labelPlatformFor(platform, override) {
    var o = String(override || '').toLowerCase();
    if (o === 'linux') return 'linux';
    if (o === 'win' || o === 'windows') return 'win32';
    if (o === 'mac') return 'darwin';
    if (o === 'pc') return platform === 'darwin' ? 'win32' : platform;
    return platform === 'darwin' || platform === 'win32' ? platform : 'linux';
  }

  function fnRow(style) {
    var row = [special('Escape', 'esc', 1.2)];
    var last = style === 'mac' ? 15 : 12;
    for (var i = 1; i <= last; i++) {
      if (i === 5 || i === 9 || i === 13) row.push(gap());
      row.push(special('F' + i, 'F' + i, 1));
    }
    if (style !== 'mac') {
      row[0].label = 'Esc';
      row.push(gap());
      row.push(special('Print', 'PrtSc', 1));
      row.push(special('ScrollLock', 'ScrLk', 1));
      row.push(special('Pause', 'Pause', 1));
    }
    return row;
  }

  function build(style) {
    var mac = style === 'mac';
    var L = mac
      ? { tab: 'tab', caps: 'caps lock', shift: 'shift', enter: 'return', back: '\u232B delete', space: 'space' }
      : { tab: 'Tab', caps: 'Caps Lock', shift: 'Shift', enter: 'Enter', back: '\u232B Backspace', space: 'Space' };

    var bottomMain = mac
      ? [
        { t: 'layout', to: 'symbols', label: '#+=', w: 1.5, cls: 'special toggle' },
        { t: 'fn', label: 'fn', w: 1.1, cls: 'special' },
        mod('ctrl'), mod('alt'), mod('meta', 1.6),
        { t: 'space', label: L.space, w: 5.2 },
        mod('meta', 1.6), mod('alt'),
      ]
      : [
        { t: 'layout', to: 'symbols', label: '#+=', w: 1.5, cls: 'special toggle' },
        mod('ctrl', 1.3), mod('meta', 1.3), mod('alt', 1.3),
        { t: 'space', label: L.space, w: 4.6 },
        mod('alt', 1.3), mod('meta', 1.3),
        special('Menu', '\u2630', 1.1),
        mod('ctrl', 1.3),
      ];

    var bottomSym = mac
      ? [
        { t: 'layout', to: 'qwerty', label: 'ABC 123', w: 1.5, cls: 'special toggle' },
        special('Tab', L.tab, 1.0),
        { t: 'fn', label: 'fn', w: 1.0, cls: 'special' },
        mod('ctrl', 1.2), mod('alt', 1.2), mod('meta', 1.4),
        { t: 'space', label: L.space, w: 3.0 },
        mod('meta', 1.4), mod('alt', 1.2),
        { t: 'pwgen', label: '\u{1F511} Gen Password', w: 2.2, cls: 'special toggle' },
      ]
      : [
        { t: 'layout', to: 'qwerty', label: 'ABC 123', w: 1.5, cls: 'special toggle' },
        special('Tab', L.tab, 1.0),
        mod('ctrl', 1.1), mod('meta', 1.1), mod('alt', 1.1),
        { t: 'space', label: L.space, w: 2.6 },
        mod('alt', 1.1), mod('meta', 1.1),
        special('Menu', '\u2630', 1.0),
        mod('ctrl', 1.1),
        { t: 'pwgen', label: '\u{1F511} Gen Password', w: 2.0, cls: 'special toggle' },
      ];

    var qwerty = [
      fnRow(style),
      pairs([['\u0060', '~'], ['1', '!'], ['2', '@'], ['3', '#'], ['4', '$'], ['5', '%'], ['6', '^'], ['7', '&'], ['8', '*'], ['9', '('], ['0', ')'], ['-', '_'], ['=', '+']])
        .concat([special('Backspace', L.back, 1.7)]),
      [special('Tab', L.tab, 1.5)].concat(chars('qwertyuiop', true)).concat(pairs([['[', '{'], [']', '}'], ['\\', '|']])),
      [{ t: 'caps', label: L.caps, w: 1.8, cls: 'special' }].concat(chars('asdfghjkl', true)).concat(pairs([[';', ':'], ["'", '"']])).concat([special('Enter', L.enter, 1.9)]),
      [{ t: 'shift', label: L.shift, w: 2.3, cls: 'special' }].concat(chars('zxcvbnm', true)).concat(pairs([[',', '<'], ['.', '>'], ['/', '?']])).concat([{ t: 'shift', label: L.shift, w: 2.3, cls: 'special' }]),
      bottomMain,
    ];

    var symbols = [
      fnRow(style),
      plain('!@#$%^&*()').concat([special('Backspace', L.back, 1.7)]),
      plain('~\u0060-_=+[]{}\\|'),
      plain(';:\'",.<>/?').concat([special('Enter', L.enter, 1.9)]),
      plain('\u20AC\u00A3\u00A5\u00A2\u00A9\u00AE\u2122\u00B0\u00B1\u00D7\u00F7\u2022\u2026\u2014'),
      bottomSym,
    ];

    // Right-side expansion panel: navigation cluster (3x2), inverted-T arrows, numeric keypad.
    var cursorPanel = mac ? {
      nav: [
        [{ t: 'fn', label: 'fn', cls: 'special' }, special('Home', 'home'), special('PageUp', 'page up')],
        [special('Delete', '\u2326'), special('End', 'end'), special('PageDown', 'page down')],
      ],
      arrows: [
        [null, special('Up', '\u2191'), null],
        [special('Left', '\u2190'), special('Down', '\u2193'), special('Right', '\u2192')],
      ],
      numpad: [
        [special('Clear', 'clear'), special('NumPadEqual', '='), special('Divide', '/'), special('Multiply', '*')],
        [special('NumPad7', '7'), special('NumPad8', '8'), special('NumPad9', '9'), special('Subtract', '\u2212')],
        [special('NumPad4', '4'), special('NumPad5', '5'), special('NumPad6', '6'), special('Add', '+')],
        [special('NumPad1', '1'), special('NumPad2', '2'), special('NumPad3', '3'), Object.assign(special('NumEnter', 'enter'), { rs: 2 })],
        [Object.assign(special('NumPad0', '0'), { cs: 2 }), special('Decimal', '.')],
      ],
    } : {
      nav: [
        [special('Insert', 'Ins'), special('Home', 'Home'), special('PageUp', 'PgUp')],
        [special('Delete', 'Del'), special('End', 'End'), special('PageDown', 'PgDn')],
      ],
      arrows: [
        [null, special('Up', '\u2191'), null],
        [special('Left', '\u2190'), special('Down', '\u2193'), special('Right', '\u2192')],
      ],
      numpad: [
        [special('NumLock', 'Num'), special('Divide', '/'), special('Multiply', '*'), special('Subtract', '\u2212')],
        [special('NumPad7', '7'), special('NumPad8', '8'), special('NumPad9', '9'), Object.assign(special('Add', '+'), { rs: 2 })],
        [special('NumPad4', '4'), special('NumPad5', '5'), special('NumPad6', '6')],
        [special('NumPad1', '1'), special('NumPad2', '2'), special('NumPad3', '3'), Object.assign(special('NumEnter', 'Enter'), { rs: 2 })],
        [Object.assign(special('NumPad0', '0'), { cs: 2 }), special('Decimal', '.')],
      ],
    };

    return { style: mac ? 'mac' : 'pc', qwerty: qwerty, symbols: symbols, cursorPanel: cursorPanel };
  }

  var pc = build('pc');
  var api = { qwerty: pc.qwerty, symbols: pc.symbols, cursorPanel: pc.cursorPanel, styleFor: styleFor, labelPlatformFor: labelPlatformFor, layoutsFor: build };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.OSK_LAYOUTS = api;
})();

