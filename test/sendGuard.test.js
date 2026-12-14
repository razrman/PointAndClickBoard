'use strict';
// 1.2.2: Send must type into the window the user chose, with no modifier down, and nothing else may inject keys.
const test = require('node:test');
const assert = require('node:assert');
const FA = require('../src/frontApp');
const FT = require('../src/foregroundTracker');
const SG = require('../src/sendGuard');
const HT = require('../src/humanTyper');
const injector = require('../src/injector');
const { PhysicalKeyWatcher } = require('../src/physKeys');

const noSleep = () => Promise.resolve();

// ---------- which window Send types into ----------
test('tracker: a window picked after Active mode began becomes the target; our own and shell windows never do', () => {
  const t = FT.createForegroundTracker({ ownPid: 100, spawn: () => ({ stdout: { on: () => {} }, on: () => {}, kill: () => {} }) });
  t.start({ platform: 'win32', nativeId: 11, title: '' }); // the browser, in front when the editor opened
  assert.strictEqual(t.last().nativeId, 11);
  t.feed('22 500 Notepad\r\n'); // user selects Notepad
  assert.strictEqual(t.last().nativeId, 22);
  t.feed('33 100 Chrome_WidgetWin_1\r\n'); // the keyboard itself (Send was clicked)
  assert.strictEqual(t.last().nativeId, 22);
  t.feed('44 900 Shell_TrayWnd\r\n'); // taskbar flicker
  assert.strictEqual(t.last().nativeId, 22);
  t.feed('55 6'); t.feed('00 Edit\n'); // output can arrive in pieces
  assert.strictEqual(t.last().nativeId, 55);
  t.feed('0 0 \n'); // no foreground window
  assert.strictEqual(t.last().nativeId, 55);
});
test('tracker: parseTrackLine', () => {
  assert.deepStrictEqual(FT.parseTrackLine('77 8 Notepad', 1), { platform: 'win32', nativeId: 77, pid: 8, cls: 'Notepad', title: '' });
  assert.strictEqual(FT.parseTrackLine('77 1 Notepad', 1), null);
  assert.strictEqual(FT.parseTrackLine('garbage', 1), null);
  assert.strictEqual(FT.parseTrackLine('', 1), null);
});
test('tracker: start / stop spawn one helper and kill it', () => {
  let spawned = 0, killed = 0;
  const t = FT.createForegroundTracker({ ownPid: 1, spawn: () => { spawned++; return { stdout: { on: () => {} }, on: () => {}, kill: () => { killed++; } }; } });
  t.start(null); t.start(null);
  assert.strictEqual(spawned, 1);
  t.stop();
  assert.strictEqual(killed, 1);
  assert.strictEqual(t.running(), false);
});
test('frontApp: Windows capture output carries the window id, process and class; our own window is not a target', () => {
  assert.deepStrictEqual(FA.parseCapture('win32', '132456 900 Notepad\r\n', 7), { platform: 'win32', nativeId: 132456, title: '', pid: 900, cls: 'Notepad' });
  assert.strictEqual(FA.parseCapture('win32', '132456 7 Chrome_WidgetWin_1', 7), null);
  assert.deepStrictEqual(FA.parseCapture('win32', 'warning\r\n132456 900 Notepad\r\n', 7).nativeId, 132456);
});
test('frontApp.sameTarget: same window id on Windows/Linux, same process on macOS', () => {
  assert.ok(FA.sameTarget({ nativeId: 5 }, { nativeId: 5, pid: 9 }));
  assert.ok(!FA.sameTarget({ nativeId: 5 }, { nativeId: 6 }));
  assert.ok(FA.sameTarget({ pid: 3 }, { pid: 3 }));
  assert.ok(!FA.sameTarget({ pid: 3 }, { pid: 4 }));
  assert.ok(!FA.sameTarget(null, { pid: 4 }));
  assert.ok(!FA.sameTarget({ nativeId: 5 }, null));
});
function fakeFront(platform, frontSeq) {
  // run(cmd, args): the activation command does nothing; capture prints the next foreground from frontSeq.
  let i = 0;
  return FA.createFrontApp({ platform: platform, ownPid: 1, run: async (cmd, args) => {
    const script = String(args[args.length - 1]);
    if (/GetForegroundWindow\(\)\.ToInt64|\$h\.ToInt64\(\)/.test(script) && !/OSK_HWND/.test(script)) return frontSeq[Math.min(i++, frontSeq.length - 1)];
    return '';
  } });
}
test('frontApp.focus: true once the wanted window is really in front (after a retry)', async () => {
  const fa = fakeFront('win32', ['5 9 Edge', '5 9 Edge', '22 9 Notepad']);
  assert.strictEqual(await fa.focus({ platform: 'win32', nativeId: 22 }, { sleep: noSleep }), true);
});
test('frontApp.focus: false when another window stays in front, so Send can refuse to type', async () => {
  const fa = fakeFront('win32', ['5 9 Edge']);
  assert.strictEqual(await fa.focus({ platform: 'win32', nativeId: 22 }, { sleep: noSleep, tries: 3 }), false);
  assert.strictEqual(await fa.focus(null, { sleep: noSleep }), false);
});

// ---------- modifiers and Send preparation ----------
function fakeSession(log, held) {
  return {
    releaseModifiers: async (names) => { log.push(['release', names]); if (Array.isArray(names)) names.forEach((n) => held.delete(n)); else held.clear(); },
    typeText: async (ch, caps) => { log.push(['type', ch, [...held]]); },
    tapKey: async (k) => { log.push(['tap', k, [...held]]); },
  };
}
test('Send prepare: releases the held modifiers and clears sticky keys before it touches the target window', async () => {
  const log = [];
  const held = new Set(['LeftControl', 'LeftShift', 'LeftSuper']);
  const r = await SG.prepare({
    session: fakeSession(log, held), hookRunning: true, heldModifiers: () => [...held], sleep: noSleep, platform: 'win32', target: { nativeId: 22 },
    clearSticky: () => log.push(['clearSticky']),
    frontApp: { capture: async () => null, focus: async (t) => { log.push(['focus', t.nativeId, [...held]]); return true; } },
  });
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(log[0], ['clearSticky']);
  assert.deepStrictEqual(log[1], ['release', ['LeftControl', 'LeftShift', 'LeftSuper']]);
  assert.deepStrictEqual(log[2], ['focus', 22, []]); // focus happens with nothing held
  assert.strictEqual(held.size, 0);
});
test('Send prepare: without a key hook every modifier is released', async () => {
  const log = [];
  await SG.prepare({ session: fakeSession(log, new Set()), hookRunning: false, heldModifiers: () => [], sleep: noSleep, platform: 'win32',
    target: { nativeId: 1 }, frontApp: { capture: async () => null, focus: async () => true } });
  assert.deepStrictEqual(log[0], ['release', 'all']);
});
test('Send prepare: nothing is typed when the target window cannot be brought to the front', async () => {
  const log = [];
  const r = await SG.prepare({ session: fakeSession(log, new Set()), hookRunning: true, heldModifiers: () => [], sleep: noSleep, platform: 'win32',
    target: { nativeId: 1 }, frontApp: { capture: async () => null, focus: async () => false } });
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /nothing was typed/);
});
test('Send prepare: with no remembered window it uses the one in front, and refuses if there is none', async () => {
  const base = { session: fakeSession([], new Set()), hookRunning: true, heldModifiers: () => [], sleep: noSleep, platform: 'win32', target: null };
  const ok = await SG.prepare(Object.assign({}, base, { frontApp: { capture: async () => ({ nativeId: 9 }), focus: async (t) => t.nativeId === 9 } }));
  assert.strictEqual(ok.ok, true);
  const none = await SG.prepare(Object.assign({}, base, { frontApp: { capture: async () => null, focus: async () => true } }));
  assert.strictEqual(none.ok, false);
});
test('Send prepare: gives up after a modifier that will not release instead of typing with it down', async () => {
  const held = new Set(['LeftControl']);
  const session = { releaseModifiers: async () => {}, typeText: async () => {}, tapKey: async () => {} }; // release has no effect
  assert.strictEqual(await SG.settle({ session: session, hookRunning: true, heldModifiers: () => [...held], sleep: noSleep }), false);
});
test('Send never types a character while a modifier is down: a held Ctrl+Shift is dropped before each key', async () => {
  const log = [];
  const held = new Set(['LeftControl', 'RightShift']);
  const session = fakeSession(log, held);
  const typer = SG.guardedDeps({ session: session, hookRunning: true, heldModifiers: () => [...held], caps: false });
  const steps = HT.plan('Ann\nsun', () => 0);
  // The user presses Ctrl+Shift again part way through the text.
  let n = 0;
  const res = await HT.run(steps, { typeText: async (ch) => { if (++n === 4) { held.add('LeftControl'); held.add('LeftShift'); } await typer.typeText(ch); }, tapKey: typer.tapKey, sleep: noSleep, cancelled: () => false });
  assert.strictEqual(res.cancelled, false);
  const typed = log.filter((e) => e[0] === 'type' || e[0] === 'tap');
  assert.ok(typed.length >= 6);
  typed.forEach((e) => assert.deepStrictEqual(e[2], [], 'modifiers down while typing ' + e[1]));
});

// ---------- only Send may inject keys while it runs ----------
function fakeNut() {
  const calls = [];
  const Key = {};
  ['LeftControl', 'RightControl', 'LeftShift', 'RightShift', 'LeftAlt', 'RightAlt', 'LeftSuper', 'RightSuper', 'A', 'N', 'Return', 'Tab', 'Enter'].forEach((k, i) => { Key[k] = i + 1; });
  return { calls: calls, Key: Key, keyboard: { config: {},
    pressKey: async (...k) => { calls.push(['press', k]); },
    releaseKey: async (...k) => { calls.push(['release', k]); },
    type: async (x) => { calls.push(['type', x]); } } };
}
test('injector: while Send runs, on-screen keys, hook-driven calls and shortcuts are refused; Send itself types', async () => {
  const nut = fakeNut();
  injector.setNutForTests(nut);
  await injector.typeText('x', [], false, false); // fine before Send
  const session = await injector.beginSend();
  assert.ok(injector.isSending());
  await assert.rejects(() => injector.typeText('a', ['ctrl'], true, false), /Send is typing/);
  await assert.rejects(() => injector.tapKey('Enter', [], false), /Send is typing/);
  await assert.rejects(() => injector.shortcut('paste', 'win32'), /Send is typing/);
  await assert.rejects(() => injector.releaseModifiers('all'), /Send is typing/);
  await assert.rejects(() => injector.beginSend(), /already running/);
  nut.calls.length = 0;
  await session.typeText('Hi', false);
  await session.tapKey('Enter');
  assert.deepStrictEqual(nut.calls.map((c) => c[0]), ['type', 'type']);
  assert.ok(!nut.calls.some((c) => c[0] === 'press'), 'Send must not press any key combination');
  session.end();
  assert.ok(!injector.isSending());
  await injector.typeText('y', [], false, false); // works again
});
test('injector: release "all" lifts every modifier, left and right', async () => {
  const nut = fakeNut();
  injector.setNutForTests(nut);
  const session = await injector.beginSend();
  await session.releaseModifiers('all');
  const rel = nut.calls.filter((c) => c[0] === 'release')[0][1];
  assert.strictEqual(rel.length, 8);
  nut.calls.length = 0;
  await session.releaseModifiers(['LeftShift']);
  assert.deepStrictEqual(nut.calls, [['release', [nut.Key.LeftShift]]]);
  session.end();
});
test('injector: a modifier whose release failed is released on the next release call', async () => {
  const nut = fakeNut();
  injector.setNutForTests(nut);
  let fail = true;
  nut.keyboard.releaseKey = async (...k) => { nut.calls.push(['release', k]); if (fail) { fail = false; throw new Error('boom'); } };
  await injector.typeText('A', ['ctrl'], true, false).catch(() => {});
  nut.calls.length = 0;
  await injector.releaseModifiers();
  const rel = nut.calls.filter((c) => c[0] === 'release')[0][1];
  assert.ok(rel.includes(nut.Key.LeftControl) && rel.includes(nut.Key.LeftShift));
});

// ---------- the key hook sees every modifier, injected or not ----------
test('physical key watcher tracks which modifiers are down, including keys injected by other programs', () => {
  const handlers = {};
  const hook = { on: (ev, fn) => { handlers[ev] = fn; }, start: () => {}, stop: () => {} };
  const w = new PhysicalKeyWatcher({ loadHook: () => hook });
  assert.ok(w.start());
  handlers.keydown({ keycode: 29 }); // left Ctrl
  handlers.keydown({ keycode: 54 }); // right Shift
  handlers.keydown({ keycode: 3675 }); // left Win
  handlers.keydown({ keycode: 30 }); // 'a' is not a modifier
  assert.deepStrictEqual(w.heldModifiers().sort(), ['LeftControl', 'LeftSuper', 'RightShift']);
  handlers.keyup({ keycode: 29 });
  assert.deepStrictEqual(w.heldModifiers().sort(), ['LeftSuper', 'RightShift']);
  w.stop();
  assert.deepStrictEqual(w.heldModifiers(), []);
});
test('physical key watcher: our own injected key echoes do not hide a held modifier', () => {
  const handlers = {};
  const hook = { on: (ev, fn) => { handlers[ev] = fn; }, start: () => {}, stop: () => {} };
  const w = new PhysicalKeyWatcher({ loadHook: () => hook });
  w.start();
  w.noteInjected(['mod:ctrl']);
  handlers.keydown({ keycode: 29 });
  assert.deepStrictEqual(w.heldModifiers(), ['LeftControl']);
});

test('bringing a window to the front must not tap Alt (it left Notepad/Edge in menu mode and swallowed the first typed letters)', () => {
  const WL = require('../src/windowList');
  assert.ok(!/keybd_event\(0x12/.test(WL.WIN_PS), 'no Alt tap');
  assert.ok(/keybd_event\(0x87/.test(WL.WIN_PS), 'F24 is the harmless input event');
  assert.ok(!/0x(5B|5C|11|10|A0|A1|A2|A3)\b/i.test(WL.WIN_PS.replace(/0x87/g, '')), 'no Win, Ctrl or Shift events');
});
