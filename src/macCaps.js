'use strict';
// macOS Caps Lock toggle through the bundled IOKit helper (native/capshelper).
// Synthetic Caps Lock key events (nut-js) do not change the macOS Caps Lock state, so clicking the
// on-screen Caps Lock key uses IOHIDSetModifierLockState instead.
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');

function helperPath(opts) {
  const o = opts || {};
  const resources = o.resourcesPath !== undefined ? o.resourcesPath : process.resourcesPath;
  const candidates = [];
  if (resources) candidates.push(path.join(resources, 'app.asar.unpacked', 'native', 'capshelper'));
  candidates.push(path.join(__dirname, '..', 'native', 'capshelper'));
  for (const c of candidates) { try { fs.accessSync(c, fs.constants.X_OK); return c; } catch (e) { /* next */ } }
  return null;
}

// Runs the helper. Resolves true/false (resulting state) or null if unavailable / failed.
function runHelper(action, opts) {
  const bin = (opts && opts.bin) || helperPath(opts);
  if (!bin) return Promise.resolve(null);
  const run = (opts && opts.run) || ((b, a) => new Promise((res, rej) => execFile(b, a, { timeout: 3000 }, (e, out) => (e ? rej(e) : res(String(out))))));
  return run(bin, [action]).then((out) => {
    const t = String(out).trim();
    return t === '1' ? true : (t === '0' ? false : null);
  }, () => null);
}

module.exports = { helperPath, runHelper };
