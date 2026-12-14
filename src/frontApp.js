'use strict';
// Remembers the app/window that was in front before the keyboard took focus (Active mode), and brings it back
// for Send. macOS: NSWorkspace through JavaScript for Automation (no permission needed). Windows: the foreground
// HWND through PowerShell. Linux/X11: xdotool. Returns null when unknown; restore() then does nothing.
const { activationPlan, WIN_PS } = require('./windowList');

const MAC_FRONT = "ObjC.import('AppKit'); var a = $.NSWorkspace.sharedWorkspace.frontmostApplication; " +
  "JSON.stringify({ pid: a.processIdentifier, bundleId: ObjC.unwrap(a.bundleIdentifier) || '', name: ObjC.unwrap(a.localizedName) || '' })";
const MAC_ACTIVATE = "function run(argv) { ObjC.import('AppKit'); " +
  "var a = $.NSRunningApplication.runningApplicationWithProcessIdentifier(parseInt(argv[0], 10)); " +
  "if (!a || a.isNil()) throw new Error('app is gone'); a.activateWithOptions($.NSApplicationActivateIgnoringOtherApps); return 'ok'; }";
const WIN_FRONT = [
  'Add-Type -TypeDefinition @"',
  'using System; using System.Runtime.InteropServices;',
  'public static class OskFg { [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); }',
  '"@',
  '[OskFg]::GetForegroundWindow().ToInt64()',
].join('\n');

function defaultRun(cmd, args, opts) {
  return new Promise((resolve, reject) => {
    require('child_process').execFile(cmd, args, Object.assign({ timeout: 6000, windowsHide: true }, opts || {}), (err, stdout, stderr) => {
      if (err) { err.stderr = stderr; reject(err); } else resolve(String(stdout || ''));
    });
  });
}

// Parse what capture printed into an entry for activationPlan / restore.
function parseCapture(platform, out, ownPid) {
  const s = String(out || '').trim();
  if (!s) return null;
  if (platform === 'darwin') {
    try {
      const j = JSON.parse(s);
      if (!j || !j.pid || j.pid === ownPid) return null;
      return { platform: platform, pid: j.pid, app: j.name, bundleId: j.bundleId, title: '' };
    } catch (e) { return null; }
  }
  const n = Number(s.split(/\s+/).pop());
  if (!Number.isFinite(n) || n <= 0) return null;
  return { platform: platform, nativeId: n, title: '' };
}

function createFrontApp(deps) {
  deps = deps || {};
  const platform = deps.platform || process.platform;
  const run = deps.run || defaultRun;
  const ownPid = deps.ownPid || process.pid;
  async function capture() {
    try {
      if (platform === 'darwin') return parseCapture(platform, await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', MAC_FRONT]), ownPid);
      if (platform === 'win32') return parseCapture(platform, await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', WIN_FRONT]), ownPid);
      if (platform === 'linux') return parseCapture(platform, await run('xdotool', ['getactivewindow']), ownPid);
    } catch (e) { /* unknown */ }
    return null;
  }
  async function restore(entry) {
    if (!entry) return false;
    try {
      if (platform === 'darwin') { await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', MAC_ACTIVATE, String(entry.pid)]); return true; }
      const p = activationPlan(platform, entry, process.env);
      if (p.unsupported) return false;
      for (const st of p.steps) {
        try { await run(st.cmd, st.args, st.env ? { env: Object.assign({}, process.env, st.env) } : undefined); return true; } catch (e) { /* try next */ }
      }
    } catch (e) { /* ignore */ }
    return false;
  }
  return { capture: capture, restore: restore };
}

module.exports = { createFrontApp, parseCapture, MAC_FRONT, MAC_ACTIVATE, WIN_FRONT, WIN_PS };
