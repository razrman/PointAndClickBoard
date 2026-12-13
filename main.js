'use strict';
const { app, BrowserWindow, ipcMain, clipboard, screen, systemPreferences } = require('electron');
const path = require('path');
const fs = require('fs');
const { getPlatformInfo, allShortcuts } = require('./src/platform');
const { ClipboardHistory, ClipboardWatcher } = require('./src/clipboardHistory');
const injector = require('./src/injector');

const PLATFORM = getPlatformInfo(process.platform);
const WIN_W = 892; // 860 keyboard + right-edge expand strip + borders
const CURSOR_W = 436; // right-side panel: navigation cluster, arrows, numeric keypad
const BASE_H = 372;
const HIST_H = 250;

const history = new ClipboardHistory(20);
let win = null;
let historyOpen = false;
let cursorOpen = false; // remembered for the session (the app's lifetime)
let watcher = null;
let calcMode = null; // null = keyboard, otherwise the calc tab name (programmer needs more height)
const CALC_H = 440;
const CALC_PROG_H = 600;

function pushHistory() {
  if (win && !win.isDestroyed()) win.webContents.send('history:update', history.list(70));
}

function createWindow() {
  const wa = screen.getPrimaryDisplay().workArea;
  const opts = {
    width: WIN_W,
    height: BASE_H,
    x: Math.round(wa.x + (wa.width - WIN_W) / 2),
    y: Math.round(wa.y + wa.height - BASE_H - 10),
    frame: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false, // never steal focus from the app being typed into
    show: false,
    backgroundColor: '#1b1c21',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  };
  if (process.platform === 'darwin') opts.type = 'panel';
  else if (process.platform === 'win32') opts.type = 'toolbar';
  win = new BrowserWindow(opts);
  win.setAlwaysOnTop(true, 'screen-saver');
  if (process.platform === 'darwin') win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.showInactive());
  win.on('closed', () => { win = null; });
}

function currentWidth() { return WIN_W + (cursorOpen && !calcMode ? CURSOR_W : 0); }
function baseHeight() { return calcMode ? (calcMode === 'programmer' ? CALC_PROG_H : CALC_H) : BASE_H; }

// Resize keeping the left edge and the bottom edge anchored, staying inside the display.
function applyBounds() {
  if (!win) return;
  const b = win.getBounds();
  const wa = screen.getDisplayMatching(b).workArea;
  const w = currentWidth();
  const bottom = b.y + b.height;
  let h = baseHeight() + (historyOpen ? HIST_H : 0);
  let y = bottom - h;
  if (y < wa.y) { y = wa.y; h = Math.min(h, bottom - wa.y); }
  let x = b.x;
  if (x + w > wa.x + wa.width) x = wa.x + wa.width - w;
  if (x < wa.x) x = wa.x;
  win.setBounds({ x: x, y: y, width: w, height: h });
}

function setHistoryOpen(open) {
  if (!win || open === historyOpen) return;
  historyOpen = open;
  applyBounds();
}

function setCursorOpen(open) {
  if (!win || open === cursorOpen) return cursorOpen;
  cursorOpen = open;
  applyBounds();
  return cursorOpen;
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function registerIpc() {
  ipcMain.handle('info', () => ({
    platform: PLATFORM,
    shortcuts: allShortcuts(process.platform),
    injector: injector.status(),
    // macOS only: key injection needs the Accessibility permission (null = not applicable).
    accessibility: process.platform === 'darwin' ? systemPreferences.isTrustedAccessibilityClient(false) : null,
  }));
  ipcMain.handle('cursor:toggle', (_e, open) => setCursorOpen(!!open));
  ipcMain.handle('calc:mode', (_e, on) => {
    calcMode = on ? (typeof on === 'string' ? on : 'standard') : null;
    applyBounds();
  });
  ipcMain.handle('clip:copy', (_e, text) => {
    text = String(text == null ? '' : text);
    if (!text) return false;
    clipboard.writeText(text);
    if (watcher) watcher.noteWritten(text);
    history.add(text);
    pushHistory();
    return true;
  });
  ipcMain.handle('clip:read', () => clipboard.readText());
  ipcMain.handle('pw:save', (_e, pw) => {
    // Never log the password.
    if (typeof pw !== 'string' || !pw) return false;
    clipboard.writeText(pw);
    if (watcher) watcher.noteWritten(pw);
    history.add(pw, { secret: true });
    pushHistory();
    return true;
  });
  ipcMain.handle('history:get', () => history.list(70));
  ipcMain.handle('history:toggle', (_e, open) => { setHistoryOpen(!!open); return historyOpen; });
  ipcMain.handle('history:clear', () => { history.clear(); pushHistory(); });
  ipcMain.handle('history:remove', (_e, id) => { history.remove(id); pushHistory(); });
  ipcMain.handle('history:paste', async (_e, id) => {
    const item = history.get(id);
    if (!item) return false;
    clipboard.writeText(item.text);
    if (watcher) watcher.noteWritten(item.text);
    history.add(item.text); // moves it to the top
    pushHistory();
    await sleep(60);
    await injector.shortcut('paste', process.platform);
    return true;
  });
  ipcMain.handle('key:type', async (_e, text) => { await injector.typeText(text); });
  ipcMain.handle('key:tap', async (_e, name) => { await injector.tapKey(name); });
  ipcMain.handle('key:shortcut', async (_e, action) => { await injector.shortcut(action, process.platform); });
  ipcMain.handle('app:quit', () => app.quit());
}

async function runScreenshots(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const click = (sel) => win.webContents.executeJavaScript(
    'document.querySelector(' + JSON.stringify(sel) + ').click()');
  const shot = async (name) => {
    await sleep(350);
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(dir, name), img.toPNG());
    console.log('saved', path.join(dir, name), img.getSize().width + 'x' + img.getSize().height);
  };
  ['hello world', 'git commit -m "fix typo in README"', 'https://example.com/a/really/long/url/that/should/be/truncated/in/the/dropdown/display/because/it/is/long?x=1&y=2&z=3',
    'line one\nline two\nline three', 'TODO: remember to buy milk'].forEach((t) => history.add(t));
  pushHistory();
  await sleep(800);
  await win.webContents.executeJavaScript("document.getElementById('notice').click()"); // dismiss the permission banner for clean shots
  await shot('1-qwerty.png');
  await click('[data-shift="1"]');
  await shot('1b-qwerty-shift.png');
  await click('[data-shift="1"]');
  await click('[data-layout="symbols"]');
  await shot('2-symbols.png');
  await click('[data-layout="qwerty"]');
  await click('#history-btn');
  await sleep(600);
  await shot('3-history-dropdown.png');
  await click('#history-btn');
  await sleep(400);
  await click('#cursor-toggle');
  await sleep(400);
  console.log('expanded bounds', JSON.stringify(win.getBounds()));
  await shot('4-cursor-numpad-expanded.png');
  await click('[data-layout="symbols"]');
  await shot('5-symbols-expanded.png');
  await click('[data-layout="qwerty"]');
  await click('#cursor-toggle');
  await sleep(400);
  console.log('collapsed bounds', JSON.stringify(win.getBounds()));
  await shot('6-collapsed-again.png');
  await click('[data-layout="symbols"]');
  await click('[data-pwgen]');
  await win.webContents.executeJavaScript("window.OSK_UI.genPw()");
  await sleep(400);
  await shot('7-password-generator.png');
  await click('#history-btn');
  await sleep(600);
  await shot('8-password-in-history.png');
  await click('#history-btn');
  await win.webContents.executeJavaScript("window.OSK_UI.openPw(false)");
  await click('[data-layout="qwerty"]');
  await click('#calc-toggle');
  await win.webContents.executeJavaScript("window.OSK_CALC_UI.demo('standard')");
  await sleep(400);
  console.log('calc bounds', JSON.stringify(win.getBounds()));
  await shot('9-calc-standard.png');
  await win.webContents.executeJavaScript("window.OSK_CALC_UI.demo('scientific')");
  await shot('10-calc-scientific.png');
  await win.webContents.executeJavaScript("window.OSK_CALC_UI.demo('programmer')");
  await sleep(400);
  console.log('prog bounds', JSON.stringify(win.getBounds()));
  await shot('11-calc-programmer.png');
  app.quit();
}

app.whenReady().then(() => {
  if (process.platform === 'darwin' && app.dock) app.dock.hide();
  registerIpc();
  // Ask macOS to show its standard Accessibility prompt once (no prompt in screenshot mode).
  if (process.platform === 'darwin' && !process.env.OSK_SCREENSHOT_DIR) systemPreferences.isTrustedAccessibilityClient(true);
  watcher = new ClipboardWatcher(() => clipboard.readText(), history, pushHistory);
  const shotDir = process.env.OSK_SCREENSHOT_DIR;
  if (!shotDir) watcher.start(500);
  createWindow();
  if (process.env.OSK_DEBUG) win.webContents.on('console-message', (_e, l, m, line, src) => console.log('[renderer]', m, src + ':' + line));
  if (shotDir) win.webContents.once('did-finish-load', () => runScreenshots(path.resolve(shotDir)).catch((e) => { console.error(e); app.quit(); }));
});

app.on('window-all-closed', () => app.quit());

