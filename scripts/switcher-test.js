'use strict';
// Manual end-to-end check of the window switcher (run with: npm run switcher-test [AppName]).
// Lists the real desktop windows, then raises one window of the given app (default: the first listed) and, on macOS,
// checks which app became frontmost. Prints app names only (no window titles) and restores the previous app.
const { app, desktopCapturer, systemPreferences } = require('electron');
const { execFile } = require('child_process');
const { createSwitcher } = require('../src/windowSwitcher');

const sh = (c, a) => new Promise((res) => execFile(c, a, (e, out) => res(e ? '' : String(out).trim())));
const front = () => sh('/usr/bin/osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true']);

app.whenReady().then(async () => {
  const sw = createSwitcher({
    platform: process.platform, desktopCapturer: desktopCapturer, systemPreferences: systemPreferences,
    getFileIcon: (p) => app.getFileIcon(p, { size: 'small' }), ownSourceId: () => null,
  });
  const r = await sw.list();
  console.log('permission', JSON.stringify(r.permission), 'error', r.error || 'none', 'windows', r.windows.length);
  r.windows.forEach((w) => console.log(' -', w.app || '(app?)', '| thumb:', w.thumb ? Math.round(w.thumb.length / 1024) + ' KB' : 'none', '| icon:', w.icon ? 'yes' : 'no'));
  const want = process.argv[2];
  const target = r.windows.find((w) => !want || w.app === want || w.title === want);
  if (!target) { console.log('no window to activate'); app.quit(); return; }
  const prev = process.platform === 'darwin' ? await front() : '';
  const res = await sw.activate(target.id);
  console.log('activate', target.app || target.title, JSON.stringify(res));
  if (process.platform === 'darwin') {
    await new Promise((x) => setTimeout(x, 600));
    const now = await front();
    console.log('frontmost app now:', now, now === target.app ? '=> OK' : '=> did not change');
    if (prev && prev !== now) await sh('/usr/bin/osascript', ['-e', 'tell application "' + prev.replace(/"/g, '') + '" to activate']);
  }
  app.quit();
});
