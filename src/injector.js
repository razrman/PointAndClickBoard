'use strict';
// Key injection via nut-js (works on Windows, macOS, Linux/X11). Loaded lazily so the UI and
// unit tests still work if the native module is unavailable.
const { shortcutFor } = require('./platform');
const M = require('./modifiers');
const KC = require('./keyCodes');

// Called with the on-screen key ids of every keystroke this app injects, so the physical-key
// animation can ignore the echo of its own injected keys.
let injectionListener = null;
function setInjectionListener(fn) { injectionListener = fn; }
function noteInjected(ids) { if (injectionListener && ids && ids.length) { try { injectionListener(ids); } catch (e) { /* ignore */ } } }
const MOD_IDS = { LeftControl: 'mod:ctrl', LeftAlt: 'mod:alt', LeftSuper: 'mod:meta', LeftShift: 'shift' };

let nut = null;
let loadError = null;

function load() {
  if (nut || loadError) return nut;
  try {
    nut = require('@nut-tree-fork/nut-js');
    nut.keyboard.config.autoDelayMs = 5;
  } catch (e) {
    loadError = e;
  }
  return nut;
}

function status() {
  load();
  return { ok: !!nut, error: loadError ? String(loadError.message || loadError) : null };
}

function resolveKey(name) {
  const k = nut.Key[name];
  if (k === undefined) throw new Error('Unknown key: ' + name);
  return k;
}

// Calls are serialized so fast clicks never interleave.
let chain = Promise.resolve();
function enqueue(fn) {
  const run = chain.then(fn);
  chain = run.catch(function () {});
  return run;
}

// Press modifier keys, run fn, release them (always, even if fn fails).
async function withModifiers(names, fn) {
  const keys = names.map(resolveKey);
  if (keys.length) await nut.keyboard.pressKey(...keys);
  try {
    await fn();
  } finally {
    if (keys.length) await nut.keyboard.releaseKey(...keys.slice().reverse());
  }
}

function cleanMods(mods) {
  return Array.isArray(mods) ? mods.filter((m) => M.MODS.indexOf(m) >= 0) : [];
}

// On Windows and Linux nut-js types an upper-case letter as Shift+key, and an OS Caps Lock that is on turns that
// into a lower-case letter. The renderer already sends the finally wanted case (Caps and Shift resolved), so
// with the OS Caps Lock on, flip the case of ASCII letters to land on the wanted one.
function applyCapsLock(text, capsOn) {
  text = String(text);
  if (!capsOn) return text;
  return text.replace(/[A-Za-z]/g, function (c) { return c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase(); });
}

// mods: list of 'ctrl' | 'alt' | 'meta' held for this input; shift: also hold Shift.
// Without modifiers the text is typed as-is. With modifiers each character is sent as its physical key
// (so Ctrl+Shift+T works), pressing the modifiers, tapping the key and releasing them.
function typeText(text, mods, shift, caps) {
  const held = cleanMods(mods);
  return enqueue(async function () {
    if (!load()) throw loadError;
    text = String(text);
    if (!held.length && !shift) {
      text = applyCapsLock(text, caps);
      const ids = [];
      for (const ch of Array.from(text)) ids.push(...KC.idsForChar(ch));
      noteInjected(ids);
      await nut.keyboard.type(text);
      return;
    }
    for (const ch of Array.from(text)) {
      const m = M.charToKey(ch);
      if (!m) { noteInjected(KC.idsForChar(ch)); await nut.keyboard.type(ch); continue; } // no physical key (e.g. euro sign): type it plainly
      const names = M.nutNames(held, !!shift || m.shift);
      noteInjected(KC.idsForChar(ch).concat(names.map((n) => MOD_IDS[n])).filter((x, i, a) => x && a.indexOf(x) === i));
      await withModifiers(names, async () => { await nut.keyboard.type(resolveKey(m.key)); });
    }
  });
}

const SPECIAL = {
  Backspace: 'Backspace', Enter: 'Enter', Tab: 'Tab', Space: 'Space', Escape: 'Escape',
  Left: 'Left', Right: 'Right', Up: 'Up', Down: 'Down', Home: 'Home', End: 'End',
  Delete: 'Delete', PageUp: 'PageUp', PageDown: 'PageDown', Insert: 'Insert', NumLock: 'NumLock',
  NumPad0: 'NumPad0', NumPad1: 'NumPad1', NumPad2: 'NumPad2', NumPad3: 'NumPad3', NumPad4: 'NumPad4',
  NumPad5: 'NumPad5', NumPad6: 'NumPad6', NumPad7: 'NumPad7', NumPad8: 'NumPad8', NumPad9: 'NumPad9',
  Decimal: 'Decimal', Divide: 'Divide', Multiply: 'Multiply', Subtract: 'Subtract', Add: 'Add',
  NumEnter: 'Enter',
  F1: 'F1', F2: 'F2', F3: 'F3', F4: 'F4', F5: 'F5', F6: 'F6', F7: 'F7', F8: 'F8', F9: 'F9', F10: 'F10', F11: 'F11', F12: 'F12',
  Print: 'Print', ScrollLock: 'ScrollLock', Pause: 'Pause', CapsLock: 'CapsLock',
  F13: 'F13', F14: 'F14', F15: 'F15', Menu: 'Menu', Clear: 'Clear', NumPadEqual: 'NumPadEqual',
};

function tapKey(name, mods, shift) {
  const held = cleanMods(mods);
  return enqueue(async function () {
    if (!load()) throw loadError;
    const keyName = SPECIAL[name];
    if (!keyName) throw new Error('Unsupported key: ' + name);
    const names = M.nutNames(held, !!shift);
    noteInjected([KC.idForName(name)].concat(names.map((n) => MOD_IDS[n])));
    await withModifiers(names, async () => { await nut.keyboard.type(resolveKey(keyName)); });
  });
}

function shortcut(action, platform) {
  return enqueue(async function () {
    if (!load()) throw loadError;
    const sc = shortcutFor(action, platform);
    const mod = resolveKey(sc.modKeyName);
    const key = resolveKey(sc.keyName);
    noteInjected([MOD_IDS[sc.modKeyName], 'char:' + sc.keyName.toLowerCase()]);
    await nut.keyboard.pressKey(mod, key);
    await nut.keyboard.releaseKey(mod, key);
  });
}

module.exports = { typeText, tapKey, shortcut, status, setInjectionListener, applyCapsLock };

