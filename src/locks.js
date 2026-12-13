'use strict';
// Num Lock / Caps Lock / Scroll Lock state for the LED indicators.
// Pure logic (parse OS output, merge with app-internal state) is unit-tested; LockMonitor polls the OS.

// Real lock states the OS reports; null = unknown / not available on this OS.
//   Windows: GetKeyState(VK_NUMLOCK / VK_CAPITAL / VK_SCROLL) bit 0
//   Linux X11: the LED mask printed by "xset q" (bit 0 Caps, bit 1 Num, bit 2 Scroll)
//   macOS: Caps Lock only (CGEventSourceFlagsState). macOS has no real Num Lock or Scroll Lock.

function parseWindows(text) {
  const m = /^\s*([01]),([01]),([01])\s*$/.exec(String(text || ''));
  if (!m) return null;
  return { num: m[1] === '1', caps: m[2] === '1', scroll: m[3] === '1' };
}

function parseXset(text) {
  const m = /LED mask:\s*([0-9a-fA-F]+)/.exec(String(text || ''));
  if (!m) return null;
  const mask = parseInt(m[1], 16);
  return { caps: !!(mask & 1), num: !!(mask & 2), scroll: !!(mask & 4) };
}

function parseMacCaps(text) {
  const t = String(text || '').trim();
  if (t === '1') return { caps: true, num: null, scroll: null };
  if (t === '0') return { caps: false, num: null, scroll: null };
  return null;
}

// internal: { num, caps, scroll } app-side state. os: parsed OS state or null.
// OS values win where known; otherwise the internal state is used.
function mergeLocks(internal, os) {
  const out = {};
  for (const k of ['num', 'caps', 'scroll']) {
    out[k] = os && typeof os[k] === 'boolean' ? os[k] : !!internal[k];
  }
  return out;
}

// Keypad behaviour when Num Lock is off (like a PC keyboard). Returns the key name to send instead.
const NUM_OFF = {
  NumPad7: 'Home', NumPad8: 'Up', NumPad9: 'PageUp',
  NumPad4: 'Left', NumPad6: 'Right',
  NumPad1: 'End', NumPad2: 'Down', NumPad3: 'PageDown',
  NumPad0: 'Insert', Decimal: 'Delete',
};
function keypadKey(name, numOn) {
  if (numOn) return name;
  return NUM_OFF[name] || name;
}

const WIN_PS = [
  'Add-Type -Namespace OskLed -Name K -MemberDefinition \'[DllImport("user32.dll")] public static extern short GetKeyState(int k);\'',
  '$n = [OskLed.K]::GetKeyState(0x90) -band 1; $c = [OskLed.K]::GetKeyState(0x14) -band 1; $s = [OskLed.K]::GetKeyState(0x91) -band 1',
  'Write-Output "$n,$c,$s"',
].join('; ');

function defaultRun(cmd, args, opts) {
  return new Promise((resolve, reject) => {
    require('child_process').execFile(cmd, args, Object.assign({ timeout: 4000, windowsHide: true }, opts || {}),
      (err, stdout) => (err ? reject(err) : resolve(String(stdout || ''))));
  });
}

class LockMonitor {
  // opts: { platform, run, macScript }
  constructor(opts) {
    const o = opts || {};
    this.platform = o.platform || process.platform;
    this.run = o.run || defaultRun;
    this.macScript = o.macScript || null;
    this.internal = { num: true, caps: false, scroll: false }; // PC keyboards start with Num Lock on
    this.os = null;
    this.timer = null;
    this.failures = 0;
    this.gen = 0; // bumped when the app changes Caps Lock itself; older in-flight OS queries are discarded
    this.querying = null; // one OS query at a time (shared by the poll and explicit refreshes)
    // macOS fallback when the IOKit Caps Lock helper is unavailable: Caps Lock is tracked in the app.
    // The internal state follows the real Caps Lock when the OS state changes (physical key), and the
    // on-screen key flips the internal state.
    this.capsFallback = false;
    this.lastOsCaps = null;
  }

  setCapsFallback(on) { this.capsFallback = !!on; }

  async queryOS() {
    try {
      if (this.platform === 'darwin') {
        if (!this.macScript) return null;
        return parseMacCaps(await this.run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', this.macScript]));
      }
      if (this.platform === 'win32') {
        return parseWindows(await this.run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WIN_PS]));
      }
      if (this.platform === 'linux') {
        return parseXset(await this.run('xset', ['q']));
      }
    } catch (e) { return null; }
    return null;
  }

  // The app itself changed the lock state (e.g. the on-screen Caps Lock key): apply it now and drop any OS
  // query that started before, so a stale answer cannot flip the LED back.
  holdCaps(on) { this.capsHeld = !!on; }

  setCaps(on) {
    this.gen++;
    this.internal.caps = !!on;
    if (this.os) this.os = Object.assign({}, this.os, { caps: !!on });
    if (this.capsFallback) this.lastOsCaps = !!on;
    return this.state();
  }

  // Serialize OS queries: concurrent callers share the running query.
  queryOnce() {
    if (!this.querying) {
      this.querying = this.queryOS().finally(() => { this.querying = null; });
    }
    return this.querying;
  }

  async refresh() {
    const gen = this.gen;
    // If a query is already running it may have started before this refresh; wait for it, then query afresh.
    if (this.querying) { try { await this.querying; } catch (e) { /* ignore */ } }
    let os = await this.queryOnce();
    if (gen !== this.gen) return this.state();
    if (os && this.capsHeld && typeof os.caps === 'boolean') {
      // An on-screen Caps Lock toggle is in progress: keep the shown Caps state, take the other locks.
      os = Object.assign({}, os, { caps: !!this.state().caps });
    }
    if (os) {
      if (this.capsFallback && typeof os.caps === 'boolean') {
        if (this.lastOsCaps !== null && os.caps !== this.lastOsCaps) this.internal.caps = os.caps; // physical Caps Lock changed
        this.lastOsCaps = os.caps;
      }
      this.os = os; this.failures = 0;
    } else { this.failures++; if (this.failures > 2) this.os = null; }
    return this.state();
  }

  state() {
    const s = mergeLocks(this.internal, this.os);
    if (this.capsFallback) s.caps = !!this.internal.caps;
    return { num: s.num, caps: s.caps, scroll: s.scroll, source: this.os ? 'os' : 'internal' };
  }

  // The on-screen key was pressed: flip the app-side state (the key press itself is sent to the OS separately,
  // and the next poll picks up the real state where the OS reports it).
  toggle(which) {
    if (!(which in this.internal)) return this.state();
    const cur = this.state();
    this.internal[which] = !cur[which];
    if (which === 'caps' && this.capsFallback) return this.state();
    if (this.os && typeof this.os[which] === 'boolean') this.os = Object.assign({}, this.os, { [which]: !cur[which] });
    return this.state();
  }

  start(ms, onChange) {
    this.stop();
    let last = JSON.stringify(this.state());
    const tick = async () => {
      await this.refresh();
      const now = JSON.stringify(this.state());
      if (now !== last) { last = now; if (onChange) onChange(this.state()); }
    };
    this.timer = setInterval(tick, ms || 500);
    tick();
  }

  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
}

module.exports = { parseWindows, parseXset, parseMacCaps, mergeLocks, keypadKey, NUM_OFF, LockMonitor, WIN_PS };

