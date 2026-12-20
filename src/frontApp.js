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
// Prints "<hwnd> <process id> <window class>" of the foreground window.
const WIN_FRONT = [
  'Add-Type -TypeDefinition @"',
  'using System; using System.Runtime.InteropServices; using System.Text;',
  'public static class OskFg {',
  '  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
  '  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);',
  '  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);',
  '}',
  '"@',
  '$h = [OskFg]::GetForegroundWindow(); $p = [uint32]0; [OskFg]::GetWindowThreadProcessId($h, [ref]$p) | Out-Null',
  '$sb = New-Object System.Text.StringBuilder 128; [OskFg]::GetClassName($h, $sb, 128) | Out-Null',
  '("{0} {1} {2}" -f $h.ToInt64(), $p, $sb.ToString())',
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
  // Windows prints "<hwnd> <pid> <class>"; Linux only the window id. Take the last non-empty line.
  const line = s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean).pop() || '';
  const m = /^(\d+)(?:\s+(\d+))?(?:\s+(.*))?$/.exec(line);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  const pid = m[2] ? Number(m[2]) : 0;
  if (pid && pid === ownPid) return null; // our own window is not a target
  // Shell surfaces (desktop, taskbar, the Windows 11 XAML island XamlExplorerHostIslandWindow_WASDK) are not targets.
  if (platform === 'win32' && m[3]) {
    const cls = String(m[3]).toLowerCase();
    const ignored = require('./foregroundTracker').IGNORED_CLASSES || [];
    if (ignored.some((c) => cls === c || cls.indexOf(c) === 0)) return null;
  }
  const entry = { platform: platform, nativeId: n, title: '' };
  if (pid) entry.pid = pid;
  if (m[3]) entry.cls = m[3];
  return entry;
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
  // Bring entry to the front and check that it really is in front now (retrying), because typing into whatever
  // else happens to be in front is how text ends up in the wrong app. Resolves true only when verified
  // (Linux without a way to read the active window trusts the activation command).
  async function focus(entry, o) {
    if (!entry) return false;
    o = o || {};
    const sleep = o.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
    const tries = o.tries || 3;
    const current = await capture();
    if (sameTarget(entry, current)) return true;
    for (let i = 0; i < tries; i++) {
      const ok = await restore(entry);
      await sleep(120);
      const now = await capture();
      if (sameTarget(entry, now)) return true;
      if (!now && platform === 'linux') return ok;
      await sleep(200);
    }
    return false;
  }
  return { capture: capture, restore: restore, focus: focus };
}

// Are two captured entries the same window (Windows/Linux: same window id) or app (macOS: same process)?
function sameTarget(a, b) {
  if (!a || !b) return false;
  if (a.nativeId && b.nativeId) return a.nativeId === b.nativeId;
  if (a.pid && b.pid) return a.pid === b.pid;
  return false;
}

module.exports = { createFrontApp, sameTarget, parseCapture, MAC_FRONT, MAC_ACTIVATE, WIN_FRONT, WIN_PS };
