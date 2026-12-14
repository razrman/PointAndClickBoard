'use strict';
// Window-switcher logic that does not need Electron: parsing desktopCapturer source ids, filtering and ordering
// the window list, and building the per-OS "bring this window to the front" commands. Pure functions (unit-tested).

// Windows that are never useful to switch to.
const IGNORED_APPS = ['window server', 'dock', 'control center', 'notification center', 'systemuiserver', 'spotlight', 'wallpaper', 'universalaccessauthwarn'];
const IGNORED_TITLES = ['program manager', 'windows input experience', 'default ime', 'msctfime ui', 'task switching', 'cortana'];
const MIN_W = 80;
const MIN_H = 40;

// desktopCapturer window source ids look like "window:<nativeId>:<n>".
//   macOS:   <nativeId> = CGWindowID (decimal)
//   Windows: <nativeId> = HWND (decimal)
//   Linux:   <nativeId> = X11 window id (decimal)
function parseSourceId(id, platform) {
  const m = /^window:(\d+):(-?\d+)$/.exec(String(id || ''));
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isSafeInteger(n) || n <= 0) return null;
  const out = { platform: platform || process.platform, raw: String(id), nativeId: n, decimal: String(n) };
  if (out.platform === 'linux') out.hex = '0x' + n.toString(16);
  return out;
}

// sources: [{ id, name }]   opts: { ownId, platform, macInfo }
// macInfo (macOS only): Map<CGWindowID number, { pid, owner, title, layer, w, h, bundlePath }> from the helper;
// when present only normal application windows (layer 0, not tiny) are kept.
// Returns [{ id, nativeId, title, app, pid, bundlePath }] ordered by app name, then title.
function buildEntries(sources, opts) {
  const o = opts || {};
  const platform = o.platform || process.platform;
  const out = [];
  const seen = new Set();
  for (const s of sources || []) {
    if (!s || !s.id || seen.has(s.id)) continue;
    if (o.ownId && s.id === o.ownId) continue; // never list the keyboard itself
    const parsed = parseSourceId(s.id, platform);
    if (!parsed) continue;
    let title = String(s.name || '').trim();
    let app = '';
    let pid = null;
    let bundlePath = null;
    if (platform === 'darwin' && o.macInfo) {
      const info = o.macInfo.get(parsed.nativeId);
      if (!info || info.layer !== 0 || info.w < MIN_W || info.h < MIN_H) continue;
      app = String(info.owner || '');
      if (!title) title = String(info.title || '').trim();
      if (!title) title = app;
      pid = info.pid;
      bundlePath = info.bundlePath || null;
    } else if (!title) {
      continue;
    }
    if (IGNORED_APPS.includes(app.toLowerCase())) continue;
    if (IGNORED_TITLES.includes(title.toLowerCase())) continue;
    seen.add(s.id);
    out.push({ id: s.id, nativeId: parsed.nativeId, title: title, app: app, pid: pid, bundlePath: bundlePath });
  }
  return orderWindows(out);
}

// Stable, predictable order (so the list does not jump around when you click a window): app, then title, then id.
function orderWindows(list) {
  const cmp = (a, b) => String(a).toLowerCase().localeCompare(String(b).toLowerCase());
  return list.slice().sort((a, b) => cmp(a.app || a.title, b.app || b.title) || cmp(a.title, b.title) || cmp(a.id, b.id));
}

function truncate(text, max) {
  const t = String(text == null ? '' : text);
  const m = Math.max(2, max | 0);
  return t.length <= m ? t : t.slice(0, m - 1).trimEnd() + '\u2026';
}

// PowerShell used on Windows. The HWND is passed in an environment variable (never spliced into the script).
const WIN_PS = [
  'Add-Type -TypeDefinition @"',
  'using System; using System.Runtime.InteropServices;',
  'public static class OskWin {',
  '  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);',
  '  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);',
  '  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);',
  '  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);',
  '  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);',
  '  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
  '  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);',
  '  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool f);',
  '  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);',
  '  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();',
  '}',
  '"@',
  '$h = [IntPtr][int64]$env:OSK_HWND',
  'if (-not [OskWin]::IsWindow($h)) { Write-Error "window is gone"; exit 2 }',
  'if ([OskWin]::IsIconic($h)) { [OskWin]::ShowWindow($h, 9) | Out-Null }',
  '# Windows only lets the foreground process change the foreground window: attach to its input queue, and send one input event first.',
  '# That event is F24 (no key has it), not Alt: an Alt tap leaves the target in menu mode and its next typed letters are swallowed.',
  '$fg = [OskWin]::GetForegroundWindow(); $p = 0',
  '$fgThread = [OskWin]::GetWindowThreadProcessId($fg, [ref]$p)',
  '$me = [OskWin]::GetCurrentThreadId()',
  '[OskWin]::keybd_event(0x87, 0, 0, [UIntPtr]::Zero); [OskWin]::keybd_event(0x87, 0, 2, [UIntPtr]::Zero)',
  'if ($fgThread -ne 0) { [OskWin]::AttachThreadInput($me, $fgThread, $true) | Out-Null }',
  '[OskWin]::BringWindowToTop($h) | Out-Null',
  '$ok = [OskWin]::SetForegroundWindow($h)',
  'if ($fgThread -ne 0) { [OskWin]::AttachThreadInput($me, $fgThread, $false) | Out-Null }',
  'if (-not $ok) { Write-Error "SetForegroundWindow refused"; exit 3 }',
].join('\n');

// macOS: raise the process, then the specific window by title (AXRaise needs the Accessibility permission).
const MAC_OSA = [
  'on run argv',
  '  set thePid to (item 1 of argv) as integer',
  '  set theTitle to item 2 of argv',
  '  tell application "System Events"',
  '    set p to first process whose unix id is thePid',
  '    set frontmost of p to true',
  '    if theTitle is not "" then',
  '      try',
  '        tell p to perform action "AXRaise" of (first window whose name is theTitle)',
  '      end try',
  '    end if',
  '  end tell',
  'end run',
].join('\n');

// Ordered list of commands to try; the first that succeeds wins.
// entry: { nativeId, pid, title }. Returns { steps:[{cmd,args,env?}] } or { unsupported: 'reason' }.
function activationPlan(platform, entry, env) {
  const e = env || {};
  if (platform === 'darwin') {
    if (!entry.pid) return { unsupported: 'Could not find the owning app of that window.' };
    return { steps: [{ cmd: '/usr/bin/osascript', args: ['-e', MAC_OSA, String(entry.pid), entry.title === entry.app ? '' : String(entry.title || '')] }] };
  }
  if (platform === 'win32') {
    return { steps: [{ cmd: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', WIN_PS], env: { OSK_HWND: String(entry.nativeId) } }] };
  }
  if (platform === 'linux') {
    if (String(e.XDG_SESSION_TYPE || '').toLowerCase() === 'wayland') {
      return { unsupported: 'Wayland does not let apps raise other windows. Use an X11 session to switch windows from here.' };
    }
    const hex = '0x' + Number(entry.nativeId).toString(16);
    return { steps: [
      { cmd: 'wmctrl', args: ['-i', '-a', hex] },
      { cmd: 'xdotool', args: ['windowactivate', String(entry.nativeId)] },
    ] };
  }
  return { unsupported: 'Unsupported platform: ' + platform };
}

module.exports = { IGNORED_APPS, IGNORED_TITLES, MIN_W, MIN_H, WIN_PS, MAC_OSA, parseSourceId, buildEntries, orderWindows, truncate, activationPlan };
