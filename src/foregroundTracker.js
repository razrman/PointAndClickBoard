'use strict';
// Windows only: follows which other window is in front while the keyboard is in Active mode.
// The keyboard remembers the window that was in front when Active mode started, but the user can pick a different
// window afterwards (click Notepad, say). Send must type into the window the user chose last, not the first one,
// so a small PowerShell helper reports every foreground change and we keep the latest window that is not ours.
// Pure parsing + a small process wrapper with an injectable spawn, so it is unit-tested.

// Shell/taskbar windows that briefly take the foreground while the user clicks around; never a typing target.
const IGNORED_CLASSES = ['shell_traywnd', 'shell_secondarytraywnd', 'progman', 'workerw', 'notifyiconoverflowwindow',
  'topleveloverflowxamlislandwindow', 'xamlexplorerhostislandwindow', 'windows.ui.core.corewindow', 'tasklistthumbnailwnd'];

// One line of the helper's output: "<hwnd> <pid> <window class>".
function parseTrackLine(line, ownPid) {
  const m = /^\s*(\d+)\s+(\d+)\s*(.*?)\s*$/.exec(String(line || ''));
  if (!m) return null;
  const hwnd = Number(m[1]);
  const pid = Number(m[2]);
  if (!Number.isSafeInteger(hwnd) || hwnd <= 0) return null;
  if (ownPid && pid === ownPid) return null;
  // Windows 11 reports the desktop/taskbar XAML island as XamlExplorerHostIslandWindow_WASDK (suffix varies),
  // so match by prefix: it is never a typing target, and restoring it would take focus away from the app.
  const cls = String(m[3] || '').toLowerCase();
  if (IGNORED_CLASSES.some((c) => cls === c || cls.indexOf(c) === 0)) return null;
  return { platform: 'win32', nativeId: hwnd, pid: pid, cls: m[3] || '', title: '' };
}

const TRACK_PS = [
  'Add-Type -TypeDefinition @"',
  'using System; using System.Runtime.InteropServices; using System.Text;',
  'public static class OskTrack {',
  '  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
  '  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);',
  '  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);',
  '}',
  '"@',
  '$parent = [int]$env:OSK_PARENT; $last = [IntPtr]::Zero; $n = 0',
  'while ($true) {',
  '  $h = [OskTrack]::GetForegroundWindow()',
  '  if ($h -ne $last) {',
  '    $last = $h; $p = [uint32]0',
  '    [OskTrack]::GetWindowThreadProcessId($h, [ref]$p) | Out-Null',
  '    $sb = New-Object System.Text.StringBuilder 128',
  '    [OskTrack]::GetClassName($h, $sb, 128) | Out-Null',
  '    [Console]::Out.WriteLine(("{0} {1} {2}" -f $h.ToInt64(), $p, $sb.ToString())); [Console]::Out.Flush()',
  '  }',
  '  Start-Sleep -Milliseconds 100',
  '  $n++; if (($n % 20) -eq 0 -and -not (Get-Process -Id $parent -ErrorAction SilentlyContinue)) { exit }',
  '}',
].join('\n');

function createForegroundTracker(deps) {
  deps = deps || {};
  const ownPid = deps.ownPid || process.pid;
  const spawn = deps.spawn || require('child_process').spawn;
  let child = null;
  let latest = null;
  let buf = '';
  function feed(chunk) {
    buf += String(chunk);
    const lines = buf.split(/\r?\n/);
    buf = lines.pop();
    for (const l of lines) { const e = parseTrackLine(l, ownPid); if (e) latest = e; }
  }
  return {
    // seed: the window known to be in front right now (so there is a target even before the first change).
    start(seed) {
      latest = seed || null;
      if (child) return true;
      try {
        child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', TRACK_PS],
          { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], env: Object.assign({}, process.env, { OSK_PARENT: String(ownPid) }) });
        child.stdout.on('data', feed);
        child.on('exit', () => { child = null; });
        child.on('error', () => { child = null; });
        return true;
      } catch (e) { child = null; return false; }
    },
    last() { return latest; },
    feed: feed,
    running() { return !!child; },
    stop() { const c = child; child = null; buf = ''; if (c) { try { c.kill(); } catch (e) { /* ignore */ } } },
  };
}

module.exports = { parseTrackLine, createForegroundTracker, TRACK_PS, IGNORED_CLASSES };
