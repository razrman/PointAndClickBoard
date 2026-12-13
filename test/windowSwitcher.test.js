'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const S = require('../src/scale');
const W = require('../src/windowList');
const { createSwitcher } = require('../src/windowSwitcher');

// ---- id parsing per OS ----
test('parseSourceId reads the native window id on each OS', () => {
  assert.deepStrictEqual(W.parseSourceId('window:473:0', 'darwin').nativeId, 473);
  assert.strictEqual(W.parseSourceId('window:1311166:0', 'win32').decimal, '1311166');
  const x = W.parseSourceId('window:41943045:0', 'linux');
  assert.strictEqual(x.nativeId, 41943045);
  assert.strictEqual(x.hex, '0x2800005');
});

test('parseSourceId rejects anything that is not a window id', () => {
  for (const bad of ['screen:0:0', 'window:abc:0', 'window:0:0', 'window:-5:0', '', null, undefined, 'window:1:0; rm -rf /', 'window:99999999999999999999:0']) {
    assert.strictEqual(W.parseSourceId(bad, 'linux'), null, String(bad));
  }
});

// ---- filtering and ordering ----
test('own window, duplicates, untitled and system windows are filtered out (Windows/Linux)', () => {
  const src = [
    { id: 'window:10:0', name: 'Zed - notes.txt' },
    { id: 'window:11:0', name: 'On-Screen Keyboard' }, // ours
    { id: 'window:12:0', name: '' },
    { id: 'window:10:0', name: 'dup' },
    { id: 'window:13:0', name: 'Program Manager' },
    { id: 'window:14:0', name: '  Alpha  ' },
    { id: 'screen:1:0', name: 'Entire screen' },
  ];
  const out = W.buildEntries(src, { ownId: 'window:11:0', platform: 'win32' });
  assert.deepStrictEqual(out.map((e) => e.title), ['Alpha', 'Zed - notes.txt']);
});

test('macOS keeps only normal app windows from the CGWindowList info and adds owner / pid', () => {
  const macInfo = new Map([
    [1, { pid: 100, owner: 'Terminal', title: '', layer: 0, w: 800, h: 600, bundlePath: '/System/Applications/Utilities/Terminal.app' }],
    [2, { pid: 101, owner: 'Dock', title: '', layer: 0, w: 1920, h: 90 }],
    [3, { pid: 102, owner: 'Brave Browser', title: 'Docs', layer: 0, w: 1200, h: 900 }],
    [4, { pid: 103, owner: 'Menubar app', title: 'x', layer: 25, w: 300, h: 30 }],
    [5, { pid: 104, owner: 'Tiny', title: 'tiny', layer: 0, w: 20, h: 20 }],
    [6, { pid: 3, owner: 'Keyboard', title: '', layer: 0, w: 900, h: 400 }],
  ]);
  const src = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ id: 'window:' + n + ':0', name: n === 3 ? 'Docs - Brave' : '' }));
  const out = W.buildEntries(src, { ownId: 'window:6:0', platform: 'darwin', macInfo: macInfo });
  assert.deepStrictEqual(out.map((e) => [e.app, e.title, e.pid]), [['Brave Browser', 'Docs - Brave', 102], ['Terminal', 'Terminal', 100]]);
  assert.strictEqual(out[1].bundlePath, '/System/Applications/Utilities/Terminal.app');
});

test('ordering is by app then title, case-insensitive, and stable between refreshes', () => {
  const list = [
    { id: 'c', app: 'brave', title: 'B' }, { id: 'a', app: 'Terminal', title: 'z' },
    { id: 'b', app: 'Brave', title: 'A' }, { id: 'd', app: '', title: 'Calc' },
  ];
  const once = W.orderWindows(list).map((x) => x.id);
  assert.deepStrictEqual(once, ['b', 'c', 'd', 'a']);
  assert.deepStrictEqual(W.orderWindows(list.slice().reverse()).map((x) => x.id), once);
});

test('truncate shortens long titles with an ellipsis', () => {
  assert.strictEqual(W.truncate('short', 10), 'short');
  assert.strictEqual(W.truncate('abcdefghijkl', 6), 'abcde\u2026');
});

// ---- per-OS activation commands ----
test('macOS activation uses osascript with pid and title as arguments (never spliced into the script)', () => {
  const p = W.activationPlan('darwin', { pid: 4242, title: 'My "doc"; rm', app: 'Editor' });
  assert.strictEqual(p.steps.length, 1);
  assert.strictEqual(p.steps[0].cmd, '/usr/bin/osascript');
  assert.deepStrictEqual(p.steps[0].args.slice(2), ['4242', 'My "doc"; rm']);
  assert.ok(!p.steps[0].args[1].includes('My "doc"'));
  assert.ok(p.steps[0].args[1].includes('AXRaise'));
  assert.deepStrictEqual(W.activationPlan('darwin', { pid: 1, title: 'Terminal', app: 'Terminal' }).steps[0].args.slice(2), ['1', '']); // untitled: app only
  assert.ok(W.activationPlan('darwin', { title: 'x' }).unsupported);
});

test('Windows activation passes the HWND through the environment and uses SetForegroundWindow + AttachThreadInput', () => {
  const p = W.activationPlan('win32', { nativeId: 1311166, title: 'x' });
  const s = p.steps[0];
  assert.strictEqual(s.cmd, 'powershell.exe');
  assert.deepStrictEqual(s.env, { OSK_HWND: '1311166' });
  const script = s.args[s.args.length - 1];
  assert.ok(script.includes('SetForegroundWindow') && script.includes('AttachThreadInput') && script.includes('ShowWindow'));
  assert.ok(!script.includes('1311166'));
});

test('Linux X11 activation tries wmctrl (hex id) then xdotool (decimal id); Wayland is reported as unsupported', () => {
  const p = W.activationPlan('linux', { nativeId: 41943045 }, { XDG_SESSION_TYPE: 'x11' });
  assert.deepStrictEqual(p.steps.map((s) => [s.cmd, s.args]), [['wmctrl', ['-i', '-a', '0x2800005']], ['xdotool', ['windowactivate', '41943045']]]);
  assert.match(W.activationPlan('linux', { nativeId: 5 }, { XDG_SESSION_TYPE: 'wayland' }).unsupported, /Wayland/);
});

// ---- switcher with injected fakes ----
function img(tag) { return { isEmpty: () => !tag, toJPEG: () => Buffer.from('J' + tag), toPNG: () => Buffer.from('P' + tag) }; }

test('list() returns ordered entries with thumbnails and icons, without our own window', async () => {
  const sw = createSwitcher({
    platform: 'win32',
    desktopCapturer: { getSources: async (o) => {
      assert.deepStrictEqual(o.types, ['window']);
      assert.strictEqual(o.fetchWindowIcons, true);
      return [
        { id: 'window:2:0', name: 'Beta', thumbnail: img('b'), appIcon: img('ib') },
        { id: 'window:1:0', name: 'Alpha', thumbnail: img(''), appIcon: null },
        { id: 'window:3:0', name: 'Mine', thumbnail: img('m') },
      ];
    } },
    ownSourceId: () => 'window:3:0',
  });
  const r = await sw.list();
  assert.deepStrictEqual(r.windows.map((w) => w.title), ['Alpha', 'Beta']);
  assert.strictEqual(r.windows[0].thumb, null);
  assert.strictEqual(r.windows[1].thumb, 'data:image/jpeg;base64,' + Buffer.from('Jb').toString('base64'));
  assert.strictEqual(r.windows[1].icon, 'data:image/png;base64,' + Buffer.from('Pib').toString('base64'));
  assert.deepStrictEqual(r.permission, { needed: false, granted: true, status: 'granted' });
});

test('macOS permission status is reported so the UI can show the Screen Recording banner', () => {
  const mk = (status) => createSwitcher({ platform: 'darwin', desktopCapturer: {}, systemPreferences: { getMediaAccessStatus: (k) => { assert.strictEqual(k, 'screen'); return status; } } });
  assert.deepStrictEqual(mk('denied').permission(), { needed: true, granted: false, status: 'denied' });
  assert.deepStrictEqual(mk('granted').permission(), { needed: true, granted: true, status: 'granted' });
  assert.strictEqual(mk('not-determined').permission().granted, false);
});

test('macOS list() joins CGWindowList owner info and activate() runs osascript with the current pid', async () => {
  const calls = [];
  const run = async (cmd, args) => {
    calls.push([cmd, args]);
    if (args.includes('JavaScript')) return { stdout: JSON.stringify([{ id: 7, pid: 555, owner: 'Notes', title: '', layer: 0, w: 500, h: 400, bundlePath: null }]) };
    return { stdout: '' };
  };
  const sw = createSwitcher({ platform: 'darwin', run: run, macScript: '// jxa', systemPreferences: { getMediaAccessStatus: () => 'granted' },
    desktopCapturer: { getSources: async () => [{ id: 'window:7:0', name: 'Shopping', thumbnail: img('t') }, { id: 'window:8:0', name: 'ghost', thumbnail: img('g') }] } });
  const r = await sw.list();
  assert.deepStrictEqual(r.windows.map((w) => [w.app, w.title]), [['Notes', 'Shopping']]);
  assert.deepStrictEqual(await sw.activate('window:7:0'), { ok: true });
  const last = calls[calls.length - 1];
  assert.strictEqual(last[0], '/usr/bin/osascript');
  assert.deepStrictEqual(last[1].slice(2), ['555', 'Shopping']);
});

test('activate() only accepts ids from the last list and falls back from wmctrl to xdotool', async () => {
  const calls = [];
  const run = async (cmd, args) => {
    calls.push(cmd);
    if (cmd === 'wmctrl') throw Object.assign(new Error('spawn wmctrl ENOENT'), { code: 'ENOENT' });
    return { stdout: '' };
  };
  const sw = createSwitcher({ platform: 'linux', env: { XDG_SESSION_TYPE: 'x11' }, run: run,
    desktopCapturer: { getSources: async () => [{ id: 'window:9:0', name: 'Term', thumbnail: img('t') }] } });
  assert.strictEqual((await sw.activate('window:9:0')).ok, false); // not listed yet
  await sw.list();
  assert.strictEqual((await sw.activate('window:9:0')).ok, true);
  assert.deepStrictEqual(calls, ['wmctrl', 'xdotool']);
  assert.strictEqual((await sw.activate('window:12345:0')).ok, false);
});

test('activate() reports missing tools and Wayland clearly', async () => {
  const enoent = async () => { throw Object.assign(new Error('x'), { code: 'ENOENT' }); };
  const src = { getSources: async () => [{ id: 'window:9:0', name: 'Term', thumbnail: img('t') }] };
  const x11 = createSwitcher({ platform: 'linux', env: {}, run: enoent, desktopCapturer: src });
  await x11.list();
  assert.match((await x11.activate('window:9:0')).error, /wmctrl or xdotool/);
  const wl = createSwitcher({ platform: 'linux', env: { XDG_SESSION_TYPE: 'wayland' }, run: enoent, desktopCapturer: src });
  await wl.list();
  assert.match((await wl.activate('window:9:0')).error, /Wayland/);
});

test('a capture failure is returned as an error instead of throwing', async () => {
  const sw = createSwitcher({ platform: 'win32', desktopCapturer: { getSources: async () => { throw new Error('denied'); } } });
  const r = await sw.list();
  assert.deepStrictEqual(r.windows, []);
  assert.match(r.error, /denied/);
});

// ---- sidebar width / window geometry ----
test('the sidebar adds its width to every mode and scales with the window', () => {
  for (const m of [{}, { cursor: true }, { calc: 'standard' }, { calc: 'programmer' }, { history: true }]) {
    const a = S.baseSize(m), b = S.baseSize(Object.assign({ windows: true }, m));
    assert.strictEqual(b.width - a.width, S.BASE.SIDEBAR_W);
    assert.strictEqual(b.height, a.height);
  }
  const s = S.sizeForScale(1.5, { windows: true, cursor: true });
  assert.strictEqual(s.width, Math.round((S.BASE.WIN_W + S.BASE.SIDEBAR_W + S.BASE.CURSOR_W) * 1.5));
});

test('opening the sidebar grows the window leftward (right edge anchored), keeping the bottom edge', () => {
  const wa = { x: 0, y: 0, width: 2000, height: 1000 };
  const cur = { x: 600, y: 600, width: 1000, height: 400 };
  const next = S.anchoredBounds(cur, { width: 1300, height: 400 }, 'right', wa);
  assert.deepStrictEqual(next, { x: 300, y: 600, width: 1300, height: 400 });
  assert.strictEqual(next.x + next.width, cur.x + cur.width);
  const back = S.anchoredBounds(next, { width: 1000, height: 400 }, 'right', wa);
  assert.deepStrictEqual(back, cur);
});

test('left-anchored changes (right panel) keep the left edge and shift left when they would leave the screen', () => {
  const wa = { x: 0, y: 0, width: 1500, height: 1000 };
  assert.deepStrictEqual(S.anchoredBounds({ x: 100, y: 500, width: 1000, height: 400 }, { width: 1300, height: 400 }, 'left', wa), { x: 100, y: 500, width: 1300, height: 400 });
  assert.deepStrictEqual(S.anchoredBounds({ x: 600, y: 500, width: 800, height: 400 }, { width: 1300, height: 400 }, 'left', wa), { x: 200, y: 500, width: 1300, height: 400 });
});

test('a sidebar that would go off the left edge shifts the window right instead', () => {
  const wa = { x: 0, y: 0, width: 2000, height: 1000 };
  const r = S.anchoredBounds({ x: 50, y: 600, width: 1000, height: 400 }, { width: 1300, height: 400 }, 'right', wa);
  assert.strictEqual(r.x, 0);
  assert.ok(r.x + r.width <= wa.width);
});

test('sidebar state persists in the settings file and defaults to closed', () => {
  assert.strictEqual(S.defaultSettings().windows, false);
  assert.strictEqual(S.sanitizeSettings({ scale: 1, windows: true }).windows, true);
  assert.strictEqual(S.sanitizeSettings({ scale: 1, windows: 'yes' }).windows, false);
  const f = path.join(require('os').tmpdir(), 'osk-win-' + process.pid + '.json');
  S.saveSettings(f, { scale: 1.25, x: 5, y: 6, windows: true });
  assert.strictEqual(S.loadSettings(f).windows, true);
  fs.rmSync(f, { force: true });
});

test('markup: left toggle, sidebar, scroll arrows and refresh exist; CSP allows data: images only', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'index.html'), 'utf8');
  for (const id of ['win-toggle', 'win-panel', 'win-list', 'win-up', 'win-down', 'win-refresh', 'win-banner']) assert.ok(html.includes('id="' + id + '"'), id);
  assert.ok(html.indexOf('id="win-toggle"') < html.indexOf('id="left"'), 'toggle is on the left of the keyboard');
  assert.match(html, /img-src 'self' data:/);
});
