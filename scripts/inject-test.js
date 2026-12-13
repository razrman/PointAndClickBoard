'use strict';
// macOS integration check: opens a scratch .txt in TextEdit, types into it through the same
// injector the app uses, saves with the OS-aware shortcut and reads the file back.
// Needs the Accessibility permission for the app that launches this script (Terminal / your
// shell host, or Electron when run through the app). Uses no AppleScript.
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const injector = require('../src/injector');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  if (process.platform !== 'darwin') { console.log('This script only automates TextEdit on macOS.'); return; }
  const st = injector.status();
  if (!st.ok) { console.log('injector unavailable: ' + st.error); process.exit(2); }
  const file = path.join(os.tmpdir(), 'osk-inject-test.txt');
  fs.writeFileSync(file, '');
  execFileSync('open', ['-a', 'TextEdit', file]);
  await sleep(2500);
  const probe = 'Hello World 123 #@! caf\u00E9';
  await injector.typeText(probe);
  await sleep(300);
  await injector.shortcut('selectAll', process.platform);
  await sleep(200);
  execFileSync('pbcopy', { input: 'SENTINEL' });
  await injector.shortcut('copy', process.platform);
  await sleep(300);
  const clip = execFileSync('pbpaste', { encoding: 'utf8' });
  // Save (Cmd+S) via the raw key API, then close the window (Cmd+W).
  const nut = require('@nut-tree-fork/nut-js');
  await nut.keyboard.pressKey(nut.Key.LeftSuper, nut.Key.S);
  await nut.keyboard.releaseKey(nut.Key.LeftSuper, nut.Key.S);
  await sleep(600);
  await nut.keyboard.pressKey(nut.Key.LeftSuper, nut.Key.W);
  await nut.keyboard.releaseKey(nut.Key.LeftSuper, nut.Key.W);
  await sleep(500);
  const saved = fs.readFileSync(file, 'utf8');
  console.log('typed    :', JSON.stringify(probe));
  console.log('clipboard:', JSON.stringify(clip));
  console.log('file     :', JSON.stringify(saved));
  const ok = clip === probe;
  console.log(ok ? 'PASS: typing + Select All + Copy work' : 'FAIL: nothing was typed (Accessibility permission missing?)');
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });

