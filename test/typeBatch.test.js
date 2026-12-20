'use strict';
// Word-selection bar batching, FIFO queueing with mouse key clicks, and fast focus checks.
const test = require('node:test');
const assert = require('node:assert');
const injector = require('../src/injector');
const FA = require('../src/frontApp');

function fakeNut(opts) {
  opts = opts || {};
  const calls = [];
  const Key = {
    Backspace: 1, Enter: 2, Space: 3, A: 4,
    LeftControl: 10, RightControl: 11, LeftShift: 12, RightShift: 13,
    LeftAlt: 14, RightAlt: 15, LeftSuper: 16, RightSuper: 17,
  };
  const wait = () => opts.delayMs ? new Promise((r) => setTimeout(r, opts.delayMs)) : Promise.resolve();
  const nut = {
    calls,
    Key,
    keyboard: {
      config: { autoDelayMs: 5 },
      type: async (...a) => { await wait(); calls.push(['type', ...a]); },
      pressKey: async (...a) => { calls.push(['press', a]); },
      releaseKey: async (...a) => { calls.push(['release', a]); },
    },
  };
  if (opts.withProvider) {
    const provider = {
      type: async (str) => { await wait(); calls.push(['provider.type', str]); },
      click: async (...k) => { await wait(); calls.push(['provider.click', ...k]); },
      setKeyboardDelay: (ms) => { calls.push(['provider.delay', ms]); },
    };
    nut.providerRegistry = {
      hasKeyboard: () => true,
      getKeyboard: () => provider,
    };
  }
  return nut;
}

test('typeBatch: sends backspaces and entire word in a single type call (handles newlines and caps)', async () => {
  const nut = fakeNut();
  injector.setNutForTests(nut);
  await injector.typeBatch({ backspaces: 3, text: 'hello\nWorld ', caps: true });
  assert.deepStrictEqual(nut.calls, [
    ['type', nut.Key.Backspace],
    ['type', nut.Key.Backspace],
    ['type', nut.Key.Backspace],
    ['type', 'HELLO'],
    ['type', nut.Key.Enter],
    ['type', 'wORLD '],
  ]);
});

test('typeBatch: uses native keyboard provider directly when available to avoid per-char autoDelayMs', async () => {
  const nut = fakeNut({ withProvider: true });
  injector.setNutForTests(nut);
  await injector.typeBatch({ backspaces: 2, text: 'computer ' });
  assert.deepStrictEqual(nut.calls, [
    ['provider.click', nut.Key.Backspace],
    ['provider.click', nut.Key.Backspace],
    ['provider.type', 'computer '],
  ]);
});

test('typeBatch: rapid mouse key clicks during word completion queue cleanly in FIFO order without "Send is typing" error', async () => {
  const nut = fakeNut({ delayMs: 5 });
  injector.setNutForTests(nut);
  const p1 = injector.typeBatch({ backspaces: 1, text: 'the ' });
  const p2 = injector.typeText('c', [], false, false);
  const p3 = injector.typeBatch({ backspaces: 0, text: 'at ' });
  const p4 = injector.tapKey('Space', [], false);
  await Promise.all([p1, p2, p3, p4]);
  assert.deepStrictEqual(nut.calls, [
    ['type', nut.Key.Backspace],
    ['type', 'the '],
    ['type', 'c'],
    ['type', 'at '],
    ['type', nut.Key.Space],
  ]);
  assert.strictEqual(injector.isSending(), false);
});

test('typeBatch: releases any held or stuck modifiers before typing', async () => {
  const nut = fakeNut();
  injector.setNutForTests(nut);
  await injector.typeBatch({ backspaces: 0, text: 'word ', releaseMods: ['LeftShift', 'LeftControl'] });
  assert.deepStrictEqual(nut.calls, [
    ['release', [nut.Key.LeftShift, nut.Key.LeftControl]],
    ['type', 'word '],
  ]);
});

test('typeBatch: still blocked while Editor Send holds the exclusive session', async () => {
  const nut = fakeNut();
  injector.setNutForTests(nut);
  const session = await injector.beginSend();
  await assert.rejects(() => injector.typeBatch({ backspaces: 0, text: 'hi ' }), /Send is typing/);
  session.end();
  await injector.typeBatch({ backspaces: 0, text: 'hi ' });
  assert.deepStrictEqual(nut.calls, [['type', 'hi ']]);
});

test('frontApp.focus: skips restore and sleeps when the target window is already in front', async () => {
  let restoreCalls = 0;
  let sleepCalls = 0;
  const fa = FA.createFrontApp({
    platform: 'win32',
    ownPid: 1,
    run: async (_cmd, args) => {
      const script = String(args[args.length - 1]);
      if (/OSK_HWND/.test(script)) { restoreCalls++; return ''; }
      return '22 9 Notepad';
    },
  });
  const ok = await fa.focus({ platform: 'win32', nativeId: 22 }, { sleep: async () => { sleepCalls++; } });
  assert.strictEqual(ok, true);
  assert.strictEqual(restoreCalls, 0);
  assert.strictEqual(sleepCalls, 0);
});
