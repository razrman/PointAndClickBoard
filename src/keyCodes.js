'use strict';
// Maps uiohook-napi keycodes (libuiohook VC_* codes, the same on macOS, Windows and Linux) to on-screen key ids.
// An id is what the renderer uses to find the key element:
//   'char:<c>'  character key, c = the unshifted character (letters lower case)
//   'key:<Name>' named key (dataset.key), e.g. key:Enter, key:F5, key:NumPad7
//   'shift' | 'caps' | 'mod:ctrl' | 'mod:alt' | 'mod:meta'
// Only the id is ever passed on; nothing is logged or stored.

const MAP = {
  // letters
  30: 'a', 48: 'b', 46: 'c', 32: 'd', 18: 'e', 33: 'f', 34: 'g', 35: 'h', 23: 'i', 36: 'j', 37: 'k', 38: 'l', 50: 'm',
  49: 'n', 24: 'o', 25: 'p', 16: 'q', 19: 'r', 31: 's', 20: 't', 22: 'u', 47: 'v', 17: 'w', 45: 'x', 21: 'y', 44: 'z',
  // number row
  2: '1', 3: '2', 4: '3', 5: '4', 6: '5', 7: '6', 8: '7', 9: '8', 10: '9', 11: '0',
  // punctuation
  41: '\u0060', 12: '-', 13: '=', 26: '[', 27: ']', 43: '\\', 39: ';', 40: "'", 51: ',', 52: '.', 53: '/',
};
const NAMED = {
  14: 'Backspace', 15: 'Tab', 28: 'Enter', 1: 'Escape', 57: 'Space',
  3657: 'PageUp', 3665: 'PageDown', 3663: 'End', 3655: 'Home', 3666: 'Insert', 3667: 'Delete',
  57419: 'Left', 57416: 'Up', 57421: 'Right', 57424: 'Down',
  59: 'F1', 60: 'F2', 61: 'F3', 62: 'F4', 63: 'F5', 64: 'F6', 65: 'F7', 66: 'F8', 67: 'F9', 68: 'F10', 87: 'F11', 88: 'F12',
  91: 'F13', 92: 'F14', 93: 'F15',
  3639: 'Print', 70: 'ScrollLock', 3653: 'Pause', 3677: 'Menu',
  69: 'NumLock', 57420: 'Clear',
  82: 'NumPad0', 79: 'NumPad1', 80: 'NumPad2', 81: 'NumPad3', 75: 'NumPad4', 76: 'NumPad5', 77: 'NumPad6', 71: 'NumPad7',
  72: 'NumPad8', 73: 'NumPad9', 55: 'Multiply', 78: 'Add', 74: 'Subtract', 83: 'Decimal', 3637: 'Divide', 3612: 'NumEnter',
  3597: 'NumPadEqual',
};
const SPECIAL = { 42: 'shift', 54: 'shift', 58: 'caps', 29: 'mod:ctrl', 3613: 'mod:ctrl', 56: 'mod:alt', 3640: 'mod:alt', 3675: 'mod:meta', 3676: 'mod:meta' };

// Returns the on-screen key id for a uiohook keycode, or null if the key is not on the keyboard.
function idForKeycode(code) {
  if (Object.prototype.hasOwnProperty.call(MAP, code)) return 'char:' + MAP[code];
  if (Object.prototype.hasOwnProperty.call(NAMED, code)) return 'key:' + NAMED[code];
  if (Object.prototype.hasOwnProperty.call(SPECIAL, code)) return SPECIAL[code];
  return null;
}

// Ids of the keys an injected character corresponds to (for ignoring our own injected keystrokes).
const SHIFTED = { '~': '\u0060', '!': '1', '@': '2', '#': '3', '$': '4', '%': '5', '^': '6', '&': '7', '*': '8', '(': '9', ')': '0',
  '_': '-', '+': '=', '{': '[', '}': ']', '|': '\\', ':': ';', '"': "'", '<': ',', '>': '.', '?': '/' };
function idsForChar(ch) {
  const c = String(ch);
  if (c === ' ') return ['key:Space'];
  if (c === '\n') return ['key:Enter'];
  if (c === '\t') return ['key:Tab'];
  if (/^[a-z]$/.test(c)) return ['char:' + c];
  if (/^[A-Z]$/.test(c)) return ['char:' + c.toLowerCase(), 'shift'];
  if (SHIFTED[c]) return ['char:' + SHIFTED[c], 'shift'];
  return ['char:' + c];
}

// Named key (layout name) -> id
function idForName(name) {
  if (name === 'CapsLock') return 'caps';
  return 'key:' + name;
}

module.exports = { idForKeycode, idsForChar, idForName };

