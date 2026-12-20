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
    if (nut.providerRegistry && nut.providerRegistry.hasKeyboard()) {
      nut.providerRegistry.getKeyboard().setKeyboardDelay(0);
    }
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
// While Send types into another app, only Send's own session may inject keys: a click on an on-screen key, a
// clipboard-history paste or anything else that reaches the injector is refused until Send is over.
let sendToken = null;
function enqueue(fn, token) {
  const guard = function () {
    if (sendToken && token !== sendToken) throw new Error('Send is typing into another app; keys are blocked until it finishes');
  };
  const run = chain.then(function () { guard(); return fn(); });
  chain = run.catch(function () {});
  return run;
}

// Every modifier nut-js knows, left and right.
const ALL_MODS = ['LeftControl', 'RightControl', 'LeftShift', 'RightShift', 'LeftAlt', 'RightAlt', 'LeftSuper', 'RightSuper'];
// Modifiers this module has pressed and not yet released (so a failed release can be repeated).
const pressedByUs = new Set();

// Press modifier keys, run fn, release them (always, even if fn fails).
async function withModifiers(names, fn) {
  const keys = names.map(resolveKey);
  names.forEach(function (n) { pressedByUs.add(n); });
  try {
    if (keys.length) await nut.keyboard.pressKey(...keys);
    await fn();
  } finally {
    if (keys.length) {
      try { await nut.keyboard.releaseKey(...keys.slice().reverse()); names.forEach(function (n) { pressedByUs.delete(n); }); } catch (e) { /* kept in pressedByUs for releaseModifiers */ }
    }
  }
}

// Release modifiers: everything this module still holds plus the given nut-js key names ('all' = every modifier).
function releaseImpl(names, token) {
  return enqueue(async function () {
    if (!load()) throw loadError;
    const list = names === 'all' ? ALL_MODS.slice() : Array.from(new Set(Array.from(pressedByUs).concat(Array.isArray(names) ? names : [])));
    const keys = list.filter(function (n) { return nut.Key[n] !== undefined; }).map(resolveKey);
    if (keys.length) await nut.keyboard.releaseKey(...keys);
    pressedByUs.clear();
    return list;
  }, token);
}
function releaseModifiers(names) { return releaseImpl(names, undefined); }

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
function typeText(text, mods, shift, caps) { return typeTextImpl(text, mods, shift, caps, undefined); }
function typeTextImpl(text, mods, shift, caps, token) {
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
  }, token);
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

function tapKey(name, mods, shift) { return tapKeyImpl(name, mods, shift, undefined); }
function tapKeyImpl(name, mods, shift, token) {
  const held = cleanMods(mods);
  return enqueue(async function () {
    if (!load()) throw loadError;
    const keyName = SPECIAL[name];
    if (!keyName) throw new Error('Unsupported key: ' + name);
    const names = M.nutNames(held, !!shift);
    noteInjected([KC.idForName(name)].concat(names.map((n) => MOD_IDS[n])));
    await withModifiers(names, async () => { await nut.keyboard.type(resolveKey(keyName)); });
  }, token);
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

// Send: from here until end(), only the returned session can inject keys (typed without any modifier).
async function beginSend() {
  await chain; // let key presses that were already queued finish first
  if (sendToken) throw new Error('A Send is already running');
  const token = {};
  sendToken = token;
  return {
    typeText: function (text, caps) { return typeTextImpl(text, [], false, !!caps, token); },
    tapKey: function (name) { return tapKeyImpl(name, [], false, token); },
    releaseModifiers: function (names) { return releaseImpl(names, token); },
    end: function () { if (sendToken === token) sendToken = null; },
  };
}
function isSending() { return !!sendToken; }
// Tests only: use a stand-in for nut-js.
function setNutForTests(fake) { nut = fake; loadError = null; sendToken = null; chain = Promise.resolve(); pressedByUs.clear(); }

// Fast, atomic word-completion / multi-character injection on the normal serialized queue.
// Runs in FIFO order with mouse key clicks (never sets sendToken, so subsequent key clicks queue cleanly
// instead of failing with "Send is typing"), while still being blocked if Editor Send is actively running.
function typeBatch(opts) {
  opts = opts || {};
  const backspaces = Math.max(0, Math.floor(Number(opts.backspaces) || 0));
  const rawText = String(opts.text == null ? '' : opts.text);
  const caps = !!opts.caps;
  const extraMods = Array.isArray(opts.releaseMods) ? opts.releaseMods : [];
  return enqueue(async function () {
    if (!load()) throw loadError;
    const toRelease = Array.from(new Set(Array.from(pressedByUs).concat(extraMods)))
      .filter(function (n) { return nut.Key[n] !== undefined; })
      .map(resolveKey);
    if (toRelease.length) {
      await nut.keyboard.releaseKey(...toRelease);
      pressedByUs.clear();
    }
    const kp = nut.providerRegistry && nut.providerRegistry.hasKeyboard && nut.providerRegistry.hasKeyboard()
      ? nut.providerRegistry.getKeyboard()
      : null;
    if (backspaces > 0) {
      const bs = resolveKey('Backspace');
      for (let i = 0; i < backspaces; i++) {
        noteInjected([KC.idForName('Backspace')]);
        if (kp) await kp.click(bs); else await nut.keyboard.type(bs);
      }
    }
    if (rawText) {
      const text = applyCapsLock(rawText, caps);
      const lines = text.split('\n');
      const enter = lines.length > 1 ? resolveKey('Enter') : null;
      for (let i = 0; i < lines.length; i++) {
        const seg = lines[i];
        if (seg) {
          const ids = [];
          for (const ch of Array.from(seg)) ids.push(...KC.idsForChar(ch));
          noteInjected(ids);
          if (kp) await kp.type(seg); else await nut.keyboard.type(seg);
        }
        if (i < lines.length - 1) {
          noteInjected([KC.idForName('Enter')]);
          if (kp) await kp.click(enter); else await nut.keyboard.type(enter);
        }
      }
    }
  });
}

module.exports = { typeText, tapKey, typeBatch, shortcut, status, setInjectionListener, applyCapsLock, releaseModifiers, beginSend, isSending, ALL_MODS, setNutForTests };

