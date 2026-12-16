'use strict';
// Friendly name of the app / window that the keys type into, for the "Type to:" selector (1.2.4).
// Pure helpers (unit-tested) plus small per-OS lookups. Nothing is logged or stored.

const { execFile } = require('child_process');

function run(cmd, args, opts) {
  return new Promise((resolve) => {
    execFile(cmd, args, Object.assign({ timeout: 5000, windowsHide: true }, opts || {}), (err, stdout) => resolve(err ? '' : String(stdout || '')));
  });
}

// Windows: prefer the program's friendly description ("Notepad", "Google Chrome"), else the window title,
// else the process name with its first letter capitalised ("notepad" -> "Notepad").
function pickWindowsName(info) {
  info = info || {};
  const desc = String(info.description || '').trim().replace(/\.exe$/i, '');
  const title = String(info.title || '').trim();
  const proc = String(info.process || '').trim().replace(/\.exe$/i, '');
  if (desc) return desc;
  if (title) return title;
  if (proc) return proc.charAt(0).toUpperCase() + proc.slice(1);
  return '';
}

// Truncate for the button; the full name goes in the tooltip.
function truncateName(name, max) {
  const t = String(name == null ? '' : name);
  const m = Math.max(2, max | 0);
  return t.length <= m ? t : t.slice(0, m - 1).trimEnd() + '\u2026';
}

const WIN_NAME_PS = [
  'Add-Type -TypeDefinition @"',
  'using System; using System.Runtime.InteropServices; using System.Text;',
  'public static class OskName {',
  '  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);',
  '}',
  '"@',
  '$h = [IntPtr][int64]$env:OSK_HWND; $sb = New-Object System.Text.StringBuilder 512',
  '[OskName]::GetWindowText($h, $sb, 512) | Out-Null',
  '$title = $sb.ToString(); $proc = ""; $desc = ""',
  'try { $p = Get-Process -Id ([int]$env:OSK_PID) -ErrorAction Stop; $proc = $p.ProcessName; try { $desc = $p.MainModule.FileVersionInfo.FileDescription } catch {} } catch {}',
  '@{ title = $title; process = $proc; description = $desc } | ConvertTo-Json -Compress',
].join('\n');

// entry: what frontApp.capture() / the foreground tracker return.
// Resolves { name, title } (name '' when unknown).
async function lookupName(entry, platform, runner) {
  runner = runner || run;
  platform = platform || process.platform;
  if (!entry) return { name: '', title: '' };
  if (platform === 'darwin') return { name: String(entry.app || '').trim(), title: String(entry.title || '') };
  if (platform === 'win32') {
    const out = await runner('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', WIN_NAME_PS],
      { env: Object.assign({}, process.env, { OSK_HWND: String(entry.nativeId || 0), OSK_PID: String(entry.pid || 0) }) });
    let info = {};
    try { info = JSON.parse(String(out).trim() || '{}'); } catch (e) { info = {}; }
    return { name: pickWindowsName(info), title: String(info.title || '') };
  }
  if (platform === 'linux' && entry.nativeId) {
    const cls = String(await runner('xdotool', ['getwindowclassname', String(entry.nativeId)])).trim();
    const title = String(await runner('xdotool', ['getwindowname', String(entry.nativeId)])).trim();
    const name = cls ? cls.charAt(0).toUpperCase() + cls.slice(1) : title;
    return { name: name, title: title };
  }
  return { name: '', title: '' };
}

// Key identifying a target window/app, to know when the name has to be looked up again.
function targetKey(entry) {
  if (!entry) return '';
  return [entry.pid || '', entry.nativeId || '', entry.bundleId || ''].join(':');
}

module.exports = { pickWindowsName, truncateName, lookupName, targetKey, WIN_NAME_PS };
