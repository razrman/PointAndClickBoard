'use strict';
// Main-process window switcher: lists the desktop's windows (with thumbnails and icons) and brings one to the front.
// All Electron / OS dependencies are injected so the logic can be unit-tested.
//
//   const sw = createSwitcher({ platform, desktopCapturer, systemPreferences, getFileIcon, run, ownSourceId, env, macScript })
//   await sw.list()      -> { platform, permission: { needed, granted, status }, windows: [...], error? }
//   await sw.activate(id)-> { ok, error? }
//
// windows[i] = { id, title, app, thumb: dataURL|null, icon: dataURL|null }
const path = require('path');
const { buildEntries, parseSourceId, activationPlan } = require('./windowList');

const THUMB = { width: 320, height: 200 };
const MAC_JXA = path.join(__dirname, 'macWindows.jxa');
let macScriptText = null;
// The script is passed inline (-e) because osascript cannot read files inside an Electron asar archive.
function macScript() {
  if (macScriptText === null) macScriptText = require('fs').readFileSync(MAC_JXA, 'utf8');
  return macScriptText;
}

function defaultRun(cmd, args, opts) {
  return new Promise((resolve, reject) => {
    require('child_process').execFile(cmd, args, Object.assign({ timeout: 8000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, opts || {}),
      (err, stdout, stderr) => (err ? reject(Object.assign(err, { stderr: String(stderr || '') })) : resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') })));
  });
}

function toDataUrl(img, kind) {
  try {
    if (!img || (img.isEmpty && img.isEmpty())) return null;
    if (kind === 'jpeg') return 'data:image/jpeg;base64,' + img.toJPEG(70).toString('base64');
    return 'data:image/png;base64,' + img.toPNG().toString('base64');
  } catch (e) { return null; }
}

function createSwitcher(deps) {
  const platform = deps.platform || process.platform;
  const run = deps.run || defaultRun;
  const env = deps.env || process.env;
    const iconCache = new Map(); // bundlePath -> dataURL
  let known = new Map();       // id -> entry from the last list(), the only ids activate() accepts
  let inflight = null;

  function permission() {
    if (platform !== 'darwin' || !deps.systemPreferences) return { needed: false, granted: true, status: 'granted' };
    let status = 'unknown';
    try { status = deps.systemPreferences.getMediaAccessStatus('screen'); } catch (e) { /* ignore */ }
    return { needed: true, granted: status === 'granted', status: status };
  }

  async function macInfo() {
    try {
      const { stdout } = await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', deps.macScript || macScript()]);
      const m = new Map();
      for (const w of JSON.parse(stdout)) m.set(Number(w.id), w);
      return m;
    } catch (e) { return null; }
  }

  async function iconFor(entry, src) {
    if (src && src.appIcon) { const u = toDataUrl(src.appIcon, 'png'); if (u) return u; }
    if (entry.bundlePath && deps.getFileIcon) {
      if (iconCache.has(entry.bundlePath)) return iconCache.get(entry.bundlePath);
      let u = null;
      try { u = toDataUrl(await deps.getFileIcon(entry.bundlePath), 'png'); } catch (e) { /* no icon */ }
      iconCache.set(entry.bundlePath, u);
      return u;
    }
    return null;
  }

  async function doList(opts) {
    const o = opts || {};
    const perm = permission();
    const res = { platform: platform, permission: perm, windows: [] };
    let sources = [];
    try {
      sources = await deps.desktopCapturer.getSources({
        types: ['window'], thumbnailSize: o.thumbnailSize || THUMB, fetchWindowIcons: true,
      });
    } catch (e) {
      res.error = String(e && e.message ? e.message : e);
    }
    const info = platform === 'darwin' ? await macInfo() : null;
    const ownId = deps.ownSourceId ? deps.ownSourceId() : null;
    const entries = buildEntries(sources.map((s) => ({ id: s.id, name: s.name })), { ownId: ownId, platform: platform, macInfo: info });
    const byId = new Map(sources.map((s) => [s.id, s]));
    known = new Map();
    for (const e of entries) {
      const src = byId.get(e.id);
      known.set(e.id, e);
      res.windows.push({
        id: e.id, title: e.title, app: e.app,
        thumb: toDataUrl(src && src.thumbnail, 'jpeg'),
        icon: await iconFor(e, src),
      });
    }
    return res;
  }

  function list(opts) {
    if (!inflight) inflight = doList(opts).finally(() => { inflight = null; });
    return inflight; // overlapping refreshes share one capture
  }

  async function activate(id) {
    let entry = known.get(id);
    if (!entry) return { ok: false, error: 'That window is no longer in the list. Refresh and try again.' };
    if (platform === 'darwin') {
      // Window ids and pids can change; re-read the owner right before activating.
      const info = await macInfo();
      const cur = info && info.get(entry.nativeId);
      if (cur) entry = Object.assign({}, entry, { pid: cur.pid });
    }
    const plan = activationPlan(platform, entry, env);
    if (plan.unsupported) return { ok: false, error: plan.unsupported };
    let lastErr = null;
    for (const step of plan.steps) {
      try {
        await run(step.cmd, step.args, step.env ? { env: Object.assign({}, env, step.env) } : undefined);
        return { ok: true };
      } catch (e) {
        lastErr = e;
        if (e && e.code === 'ENOENT') continue; // tool not installed, try the next one
        if (plan.steps.length === 1) break;
      }
    }
    let msg = lastErr && (lastErr.stderr || lastErr.message) ? String(lastErr.stderr || lastErr.message).trim() : 'failed';
    if (lastErr && lastErr.code === 'ENOENT' && platform === 'linux') msg = 'Install wmctrl or xdotool (X11) to switch windows.';
    if (platform === 'darwin' && /not allowed|assistive|1743|-25211/i.test(msg)) msg = 'Allow this app under Privacy & Security > Accessibility to raise windows.';
    return { ok: false, error: msg.slice(0, 200) };
  }

  return { list: list, activate: activate, permission: permission, parseSourceId: (id) => parseSourceId(id, platform) };
}

module.exports = { createSwitcher, THUMB, MAC_JXA, toDataUrl };
