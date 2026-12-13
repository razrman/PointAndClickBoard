'use strict';
// Key injection via nut-js (works on Windows, macOS, Linux/X11). Loaded lazily so the UI and
// unit tests still work if the native module is unavailable.
const { shortcutFor } = require('./platform');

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

function typeText(text) {
  return enqueue(async function () {
    if (!load()) throw loadError;
    await nut.keyboard.type(String(text));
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
};

function tapKey(name) {
  return enqueue(async function () {
    if (!load()) throw loadError;
    const keyName = SPECIAL[name];
    if (!keyName) throw new Error('Unsupported key: ' + name);
    await nut.keyboard.type(resolveKey(keyName));
  });
}

function shortcut(action, platform) {
  return enqueue(async function () {
    if (!load()) throw loadError;
    const sc = shortcutFor(action, platform);
    const mod = resolveKey(sc.modKeyName);
    const key = resolveKey(sc.keyName);
    await nut.keyboard.pressKey(mod, key);
    await nut.keyboard.releaseKey(mod, key);
  });
}

module.exports = { typeText, tapKey, shortcut, status };

