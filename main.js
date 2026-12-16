'use strict';
const { app, BrowserWindow, ipcMain, clipboard, screen, systemPreferences, desktopCapturer, shell, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const { getPlatformInfo, allShortcuts } = require('./src/platform');
const { ClipboardHistory, ClipboardWatcher } = require('./src/clipboardHistory');
const injector = require('./src/injector');
const { createSwitcher } = require('./src/windowSwitcher');
const { demoWindows } = require('./src/demoWindows');
const { LockMonitor, keypadKey } = require('./src/locks');
const macCaps = require('./src/macCaps');
const S = require('./src/scale');
const { PhysicalKeyWatcher } = require('./src/physKeys');
const presence = require('./src/presence');
const TL = require('./src/trafficLights');
const humanTyper = require('./src/humanTyper');
const { createFrontApp } = require('./src/frontApp');
const { createForegroundTracker } = require('./src/foregroundTracker');
const SEND = require('./src/sendGuard');
const TARGET = require('./src/targetName');
const EDMODE = require('./src/editorMode');
const { execFile } = require('child_process');

const PLATFORM = getPlatformInfo(process.platform);

const history = new ClipboardHistory(20);
let win = null;
let historyOpen = false;
let windowsOpen = false;
let physOn = true; // animate on-screen keys when the physical keyboard is used
let titleExtra = 0; // extra top-bar height (CSS px) when the top bar wraps onto two lines (1.2.4)
function setTitleExtra(px) {
  px = Math.max(0, Math.min(80, Math.round(Number(px) || 0)));
  if (px === titleExtra) return titleExtra;
  titleExtra = px;
  applyBounds();
  return titleExtra;
}
let tapeOpen = true; // calculator paper tape
let pwOpen = false; // left window-switcher sidebar (remembered between launches)
let cursorOpen = false; // remembered for the session (the app's lifetime)
let editorOpen = false; // bottom text-editor panel (the renderer remembers it between launches)
let modeBeforeEditor = null; // Active/Typing mode before the editor panel switched to Active mode (null = no change to undo)
let prevFront = null; // app/window that was in front before the keyboard took focus (Send types into it)
let sending = false;
let sendCancel = false;
const frontApp = createFrontApp({ platform: process.platform });
// Windows: follows the window the user picks while the keyboard is in Active mode (see src/foregroundTracker.js).
const fgTracker = process.platform === 'win32' ? createForegroundTracker({ ownPid: process.pid }) : null;
let blurSeq = 0;
let watcher = null;
let calcMode = null; // null = keyboard, otherwise the calc tab name (programmer needs more height)

const shotDir = process.env.OSK_SCREENSHOT_DIR;
let settingsFile = null;
let settings = S.defaultSettings();
let scale = S.DEFAULT_SCALE;
let programmatic = false; // ignore resize events caused by our own setBounds
let saveTimer = null;
let gripStart = null;

function mode() { return { titleExtra: titleExtra, calc: calcMode, cursor: cursorOpen, history: historyOpen, windows: windowsOpen, tape: tapeOpen, pw: pwOpen, editor: editorOpen }; }

// ---------- physical keyboard animation ----------
const physWatcher = new PhysicalKeyWatcher({
  onEvent: (id, down) => { if (win && !win.isDestroyed()) win.webContents.send('phys:key', { id: id, down: down }); },
  onRaw: (id, down) => {
    if (sending && down && id === 'key:Escape') sendCancel = true; // Esc stops Send
    if (down) notePhysicalTyped(id);
  },
  onLockKey: () => {
    // Lock LEDs update right away when a lock key is pressed on the physical keyboard.
    setTimeout(() => { lockMonitor.refresh().then(pushLocks, () => {}); }, 60);
  },
});
injector.setInjectionListener((ids) => physWatcher.noteInjected(ids));
// macOS: nut-js types characters as Unicode events, and the keyboard hook reports each of those as keycode 30
// ('a') whatever the character. Also expect that echo, so our own injected keys are not counted a second time
// (as an extra 'a') in the suggestion strip's tracked word.
if (process.platform === 'darwin') {
  const noteReal = physWatcher.noteInjected.bind(physWatcher);
  injector.setInjectionListener((ids) => {
    const list = Array.isArray(ids) ? ids : [];
    const echoes = list.filter((id) => id !== 'shift' && String(id).indexOf('mod:') !== 0).map(() => 'char:a');
    noteReal(list.concat(echoes));
  });
}

// macOS Input Monitoring permission (needed to hear the physical keyboard), checked with IOHIDCheckAccess
// through the system swift interpreter. Returns 'granted' | 'denied' | 'unknown' | 'n/a'. Never requests or bypasses it.
const INPUT_MON_SWIFT = 'import IOKit.hid\nprint(IOHIDCheckAccess(kIOHIDRequestTypeListenEvent).rawValue)\n';
function inputMonitoringStatus() {
  if (process.platform !== 'darwin') return Promise.resolve('n/a');
  return new Promise((resolve) => {
    let child;
    try {
      child = execFile('/usr/bin/swift', ['-'], { timeout: 20000 }, (err, stdout) => {
        const v = String(stdout || '').trim().split('\n').pop();
        resolve(err && !v ? 'unknown' : (v === '0' ? 'granted' : (v === '1' ? 'denied' : 'unknown')));
      });
      child.stdin.end(INPUT_MON_SWIFT);
    } catch (e) { resolve('unknown'); }
  });
}

// macOS on-screen Caps Lock. The IOKit helper takes ~0.7 s per toggle, so:
//  - the LED and letter case flip immediately (optimistic), then follow the helper's result;
//  - clicks are queued and run one after another, so two quick clicks really toggle twice
//    (run concurrently, both helpers read the same starting state and set the same result);
//  - while a toggle is pending or running, OS polls do not overwrite the shown state.
let macCapsQueue = Promise.resolve();
let macCapsPending = 0;
let macCapsShown = null; // intended state while toggles are outstanding
function queueMacCapsToggle() {
  macCapsPending++;
  lockMonitor.holdCaps(true);
  const base = macCapsShown !== null ? macCapsShown : !!lockMonitor.state().caps;
  macCapsShown = !base;
  lockMonitor.setCaps(macCapsShown);
  pushLocks();
  const run = macCapsQueue.then(async () => {
    // Synthetic Caps Lock events do not change the macOS Caps Lock state, so toggle it through IOKit.
    const res = await macCaps.runHelper('toggle');
    macCapsPending--;
    if (res === null) {
      lockMonitor.setCapsFallback(true);
      if (macCapsPending === 0) { macCapsShown = null; lockMonitor.holdCaps(false); }
      pushLocks();
      return;
    }
    if (macCapsPending === 0) {
      macCapsShown = null;
      lockMonitor.holdCaps(false);
      lockMonitor.setCaps(res); // LED and letter case follow the real state
      pushLocks();
      // Re-check shortly after, in case the OS reports the change a little late.
      setTimeout(() => { if (macCapsPending === 0) lockMonitor.refresh().then(pushLocks, () => {}); }, 250);
    }
  });
  macCapsQueue = run.catch(() => { macCapsPending = Math.max(0, macCapsPending - 0); });
  return run;
}

const lockMonitor = new LockMonitor({ platform: process.platform, macScript: fs.readFileSync(path.join(__dirname, 'src', 'macLocks.jxa'), 'utf8') });
const DEMO_WINDOWS = process.env.OSK_DEMO_WINDOWS === '1';
const switcher = createSwitcher({
  platform: process.platform,
  desktopCapturer: desktopCapturer,
  systemPreferences: systemPreferences,
  getFileIcon: (p) => app.getFileIcon(p, { size: 'small' }),
  ownSourceId: () => { try { return win && !win.isDestroyed() ? win.getMediaSourceId() : null; } catch (e) { return null; } },
});

function pushLocks() {
  if (win && !win.isDestroyed()) win.webContents.send('locks:update', lockMonitor.state());
}

function pushHistory() {
  if (win && !win.isDestroyed()) win.webContents.send('history:update', history.list(70));
}

function scaleInfo() {
  return { scale: scale, min: S.MIN_SCALE, max: S.MAX_SCALE, zoomed: zoomed, layoutWidth: zoomed ? zoomLayoutWidth : null };
}
function sendScale() {
  if (win && !win.isDestroyed()) win.webContents.send('scale:update', scaleInfo());
}

function scheduleSave() {
  if (shotDir || !settingsFile) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (!win || win.isDestroyed()) return;
    const b = win.getBounds();
    try { S.saveSettings(settingsFile, { scale: scale, x: b.x, y: b.y, windows: windowsOpen, phys: physOn, tape: tapeOpen }); } catch (e) { /* ignore */ }
  }, 400);
}

let programmaticTimer = null;
// Resize events caused by our own setBounds/setAspectRatio can arrive late on Windows, so keep ignoring them for
// a moment; otherwise they are mistaken for the user resizing and overwrite the scale.
function markProgrammatic() {
  programmatic = true;
  clearTimeout(programmaticTimer);
  programmaticTimer = setTimeout(() => { programmatic = false; }, 400);
}
function setProgrammaticBounds(b) {
  markProgrammatic();
  win.setBounds(b);
}

function createWindow() {
  const wa = screen.getPrimaryDisplay().workArea;
  const size = S.sizeForScale(scale, mode());
  let x = Math.round(wa.x + (wa.width - size.width) / 2);
  let y = Math.round(wa.y + wa.height - size.height - 10);
  if (settings.x !== null && !shotDir) {
    const saved = { x: settings.x, y: settings.y, width: size.width, height: size.height };
    const disp = screen.getDisplayMatching(saved).workArea;
    const c = S.clampToWorkArea(saved, disp);
    x = c.x; y = c.y;
  }
  const opts = {
    width: size.width,
    height: size.height,
    x: x,
    y: y,
    frame: false,
    resizable: true,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: presence.skipTaskbar(), // show a taskbar entry on Windows/Linux so it can be pinned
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
  updateAspect();
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => { win.showInactive(); sendScale(); });
  // macOS/Linux: when the user picks another window while the editor has the keyboard in Active mode, that window is
  // the new Send target (Windows follows the foreground with fgTracker instead).
  if (process.platform !== 'win32') {
    win.on('blur', () => {
      if (!activeMode || sending) return;
      const seq = ++blurSeq;
      setTimeout(async () => {
        const fr = await frontApp.capture().catch(() => null);
        if (fr && seq === blurSeq && activeMode && !sending) prevFront = fr;
      }, 200);
    });
  }
  win.webContents.on('did-finish-load', sendScale);
  win.on('resize', onUserResize);
  win.on('moved', scheduleSave);
  win.on('show', updateTrayMenu);
  win.on('hide', updateTrayMenu);
  win.on('close', () => { if (!quitting) scheduleSave(); });
  win.on('closed', () => { win = null; });
}

// ---------- Dock, taskbar and menu-bar (tray) presence ----------
let tray = null;
let quitting = false;

function keyboardVisible() {
  return !!(win && !win.isDestroyed() && win.isVisible());
}

// Show the keyboard without giving it key focus, so typing still goes to the target app.
function showKeyboard() {
  if (!win || win.isDestroyed()) createWindow();
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.setOpacity(1);
  win.setIgnoreMouseEvents(false);
  win.showInactive();
  win.moveTop();
  updateTrayMenu();
  updateDockMenu();
}

// On this macOS version a hidden non-focusable panel can stay drawn on screen, so hiding also makes the
// window fully transparent and click-through; showKeyboard() undoes both.
function hideKeyboard() {
  if (win && !win.isDestroyed()) {
    win.hide();
    if (process.platform === 'darwin') { win.setOpacity(0); win.setIgnoreMouseEvents(true); }
  }
  updateTrayMenu();
  updateDockMenu();
}

function quitApp() {
  quitting = true;
  app.quit();
}

// ---------- Mac window dots ----------
let zoomed = false;
let preZoom = null; // { bounds, scale } before the green dot zoomed
let zoomLayoutWidth = null; // CSS px width the content is laid out at while zoomed

function sendZoom() {
  if (win && !win.isDestroyed()) win.webContents.send('tl:zoom', zoomed);
}

function applyZoom() {
  const b = win.getBounds();
  const wa = screen.getDisplayMatching(b).workArea;
  const z = TL.zoomBounds(b, mode(), S.baseSize, wa);
  scale = z.scale;
  zoomLayoutWidth = z.layoutWidth;
  updateAspect();
  setProgrammaticBounds(z.bounds);
  sendScale();
}

function toggleZoom() {
  if (!win || win.isDestroyed()) return zoomed;
  if (!zoomed) {
    preZoom = { bounds: win.getBounds(), scale: scale };
    zoomed = true;
    applyZoom();
  } else {
    zoomed = false;
    const p = preZoom;
    preZoom = null;
    if (p) {
      scale = p.scale;
      const wa = screen.getDisplayMatching(p.bounds).workArea;
      updateAspect();
      setProgrammaticBounds(S.clampToWorkArea(p.bounds, wa));
      sendScale();
    }
  }
  sendZoom();
  scheduleSave();
  return zoomed;
}

// Yellow dot: minimize to the Dock. A non-focusable panel may refuse to minimize; then hide it instead, so the
// dot always does something and the keyboard can be brought back from the Dock or menu-bar icon.
function minimizeKeyboard() {
  if (!win || win.isDestroyed()) return 'none';
  try { win.minimize(); } catch (e) { /* fall through */ }
  if (win.isMinimized()) return 'minimized';
  hideKeyboard();
  return 'hidden';
}

function trafficLight(which) {
  if (which === 'close') { hideKeyboard(); return { action: 'hide' }; }
  if (which === 'minimize') return { action: minimizeKeyboard() };
  if (which === 'zoom') return { action: 'zoom', zoomed: toggleZoom() };
  return { action: 'unknown' };
}

function presenceActions() {
  return { show: showKeyboard, hide: hideKeyboard, quit: quitApp, toggleMode: toggleMode };
}

function updateTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  tray.setContextMenu(Menu.buildFromTemplate(presence.trayMenuTemplate(presenceActions(), keyboardVisible(), activeMode)));
}

function createTray() {
  if (shotDir) return; // screenshots: no menu-bar icon needed
  try {
    const icon = nativeImage.createFromPath(path.join(__dirname, 'renderer', 'assets', presence.trayIconName(process.platform)));
    if (process.platform === 'darwin') icon.setTemplateImage(true);
    tray = new Tray(icon);
    tray.setToolTip('On-Screen Keyboard');
    updateTrayMenu();
    // Left click on the tray icon shows the keyboard (Windows/Linux); on macOS it opens the menu.
    if (process.platform !== 'darwin') tray.on('click', showKeyboard);
  } catch (e) {
    console.error('tray icon unavailable:', e && e.message);
    tray = null;
  }
}

function setupDock() {
  if (process.platform !== 'darwin' || !app.dock) return;
  // Keep the Dock icon (it can be pinned with "Keep in Dock") and give it Show / Hide in its right-click menu.
  app.dock.setMenu(Menu.buildFromTemplate(presence.dockMenuTemplate(presenceActions())));
  app.dock.show().catch(() => {});
}

function updateAspect() {
  // Keep resizes proportional to the current mode's layout.
  if (!win || process.platform === 'linux') return;
  markProgrammatic();
  if (zoomed) { try { win.setAspectRatio(0); } catch (e) { /* not supported */ } return; } // zoom is not proportional
  const b = S.baseSize(mode());
  try { win.setAspectRatio(b.width / b.height); } catch (e) { /* not supported */ }
}

function onUserResize() {
  if (!win || programmatic) return;
  if (zoomed) { zoomed = false; preZoom = null; sendZoom(); }
  const b = win.getContentBounds();
  scale = S.scaleFromSize(b.width, b.height, mode());
  sendScale();
  scheduleSave();
}

// Resize for a mode change or a scale change, keeping the bottom edge and one side anchored
// ('left' by default; the window-switcher sidebar uses 'right' so it grows leftward).
function applyBounds(anchor) {
  if (!win) return;
  if (zoomed) { applyZoom(); return; } // keep the zoom (full width) when panels open or close
  const b = win.getBounds();
  const wa = screen.getDisplayMatching(b).workArea;
  const size = S.sizeForScale(scale, mode());
  const target = S.anchoredBounds(b, size, anchor, wa);
  updateAspect();
  setProgrammaticBounds(target);
  sendScale();
}

function setScale(next) {
  scale = S.clampScale(next);
  applyBounds();
  scheduleSave();
  return scale;
}

function setHistoryOpen(open) {
  if (!win || open === historyOpen) return;
  historyOpen = open;
  applyBounds();
}

function setWindowsOpen(open) {
  if (!win || open === windowsOpen) return windowsOpen;
  windowsOpen = open;
  applyBounds('right');
  scheduleSave();
  return windowsOpen;
}

function setCursorOpen(open) {
  if (!win || open === cursorOpen) return cursorOpen;
  cursorOpen = open;
  applyBounds();
  return cursorOpen;
}

// Bottom text-editor panel. Opening it switches to Active mode (so keys, physical ones too, go to the editor);
// closing it restores the mode that was on before.
async function setEditorOpen(open) {
  if (!win || open === editorOpen) return { open: editorOpen, active: activeMode };
  editorOpen = open;
  applyBounds();
  const step = open ? EDMODE.onOpen(activeMode) : EDMODE.onClose(activeMode, modeBeforeEditor);
  modeBeforeEditor = step.before;
  if (step.setActive !== null) await setActiveMode(step.setActive);
  return { open: editorOpen, active: activeMode };
}

function pushSend(s) {
  if (win && !win.isDestroyed()) win.webContents.send('editor:sendState', s);
}

// Send: give focus back to the app that was in front before Active mode, switch to Typing mode, and type the
// text one key at a time with human-like timing. Esc (physical) or the Stop button cancels.
async function sendText(text) {
  if (sending) { sendCancel = true; return { busy: true }; }
  text = String(text == null ? '' : text);
  const steps = humanTyper.plan(text);
  if (!steps.length) return { done: 0, total: 0, cancelled: false };
  sending = true;
  sendCancel = false;
  pushSend({ sending: true, done: 0, total: steps.length });
  let session = null;
  const hookRunning = () => physWatcher.started;
  const heldMods = () => physWatcher.heldModifiers();
  try {
    // From here until the end only Send can inject keys (on-screen keys, paste buttons and the like are refused).
    session = await injector.beginSend();
    if (activeMode) await setActiveMode(false); // also settles which window the user chose last (prevFront)
    modeBeforeEditor = null; // already back in Typing mode
    const osCaps = process.platform !== 'darwin' && !!(lockMonitor.state() || {}).caps;
    // Release every modifier, clear the keyboard's own sticky ones, bring the chosen window to the front and
    // check that it is there. If that fails nothing is typed.
    const prep = await SEND.prepare({
      session: session, frontApp: frontApp, target: prevFront, hookRunning: hookRunning(), heldModifiers: heldMods,
      sleep: sleep, platform: process.platform,
      clearSticky: () => { if (win && !win.isDestroyed()) win.webContents.send('mods:clear'); },
    });
    if (!prep.ok) {
      pushSend({ sending: false, error: prep.error });
      return { error: prep.error };
    }
    const restored = true;
    await sleep(250);
    let last = 0;
    const typer = SEND.guardedDeps({ session: session, hookRunning: hookRunning(), heldModifiers: heldMods, caps: osCaps });
    const res = await humanTyper.run(steps, {
      typeText: typer.typeText,
      tapKey: typer.tapKey,
      sleep: sleep,
      cancelled: () => sendCancel,
      progress: (d, t) => { const now = Date.now(); if (now - last > 100 || d === t) { last = now; pushSend({ sending: true, done: d, total: t }); } },
    });
    pushSend(Object.assign({ sending: false, restored: restored }, res));
    return res;
  } catch (e) {
    const msg = String(e && e.message ? e.message : e);
    pushSend({ sending: false, error: msg });
    return { error: msg };
  } finally {
    if (session) {
      // Whatever happened, leave no modifier down.
      try { await session.releaseModifiers(hookRunning() ? heldMods() : 'all'); } catch (e) { /* ignore */ }
      session.end();
    }
    sending = false;
  }
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

// ---------- suggestion strip above the keys (1.2.4) ----------
// Physical keyboard: forward each physical key press (not our own injected ones) with the modifier state, so the
// suggestion strip can follow typing on the real keyboard too. Only passed on for display, never logged or stored.
const physMods = { shift: false, ctrl: false, alt: false, meta: false };
function notePhysicalTyped(id) {
  if (id === 'shift') { physMods.shift = true; return; }
  if (id === 'mod:ctrl') { physMods.ctrl = true; return; }
  if (id === 'mod:alt') { physMods.alt = true; return; }
  if (id === 'mod:meta') { physMods.meta = true; return; }
  if (win && !win.isDestroyed()) {
    const held = physWatcher.heldModifiers();
    const mods = { shift: held.some((m) => /Shift$/.test(m)), caps: !!(lockMonitor.state() || {}).caps,
      ctrl: held.some((m) => /Control$/.test(m)), alt: held.some((m) => /Alt$/.test(m)), meta: held.some((m) => /Super$/.test(m)) };
    win.webContents.send('phys:typed', { id: id, mods: mods });
  }
}
// physWatcher reports key-down only here; Shift state comes from heldModifiers(), which tracks releases.

// Target-window tracking: when another app (or, on Windows, another window) comes to the front, the word tracked
// for the suggestion strip is cleared, and the "Type to:" selector gets the new target's name. Checked about once
// a second, and right away when a mode changes or a window is picked in the window switcher.
let lastTargetKey = null;
let lastTargetEntry = null; // the other window/app the keys type into (Typing mode), or would type into (Active mode)
let targetName = { key: '', name: '', title: '' };
let targetCheckBusy = false;
function targetKeyOf(fr) {
  if (!fr) return null;
  return [fr.pid || '', fr.nativeId || '', fr.bundleId || ''].join(':');
}
function sendTarget() {
  if (win && !win.isDestroyed()) {
    win.webContents.send('target:update', { name: lastTargetEntry ? targetName.name : '', title: lastTargetEntry ? targetName.title : '', active: activeMode });
  }
}
async function checkTargetChanged() {
  if (!win || win.isDestroyed() || sending || shotDir || targetCheckBusy) return;
  targetCheckBusy = true;
  try {
    let fr = null;
    if (fgTracker && activeMode && fgTracker.last()) fr = fgTracker.last();
    else fr = await frontApp.capture().catch(() => null);
    // Active mode on macOS/Linux: the keyboard itself may be in front; then the remembered app is the target.
    if (!fr && activeMode && prevFront) fr = prevFront;
    const k = targetKeyOf(fr);
    if (k) {
      if (lastTargetKey !== null && k !== lastTargetKey) win.webContents.send('target:changed');
      lastTargetKey = k;
      lastTargetEntry = fr;
      if (targetName.key !== k) {
        const n = await TARGET.lookupName(fr, process.platform).catch(() => ({ name: '', title: '' }));
        targetName = { key: k, name: n.name || '', title: n.title || '' };
      }
    } else if (!lastTargetEntry && activeMode && prevFront) {
      lastTargetEntry = prevFront;
    }
    sendTarget();
  } finally {
    targetCheckBusy = false;
  }
}
setInterval(() => { checkTargetChanged().catch(() => {}); }, 1000);

// Tapping a suggestion while the editor is closed: type the rest of the word plus a space into the app, through
// the same safe path as Send (injection lock, modifiers released, target brought to the front and checked).
// Unlike Send it does not change Active/Typing mode. plan: { backspaces, text }.
async function completeSuggestion(plan) {
  if (sending) return { ok: false, error: 'Send is typing' };
  plan = plan || {};
  const backspaces = Math.max(0, Math.min(60, Math.floor(Number(plan.backspaces) || 0)));
  const text = String(plan.text == null ? '' : plan.text).slice(0, 80);
  if (!text && !backspaces) return { ok: false, error: 'Nothing to type' };
  sending = true;
  sendCancel = false;
  let session = null;
  const hookRunning = () => physWatcher.started;
  const heldMods = () => physWatcher.heldModifiers();
  try {
    session = await injector.beginSend();
    let target = null;
    if (activeMode) {
      target = prevFront;
      if (fgTracker && fgTracker.last()) target = fgTracker.last();
    } else if (process.platform !== 'linux') {
      target = await frontApp.capture().catch(() => null); // Typing mode: the keyboard never takes focus, so this is the app
      // macOS: a real click on a suggestion can make the keyboard the active app for a moment; then use the
      // tracked typing target instead of failing with "No window to type into".
      if (!target && process.platform === 'darwin' && lastTargetEntry && lastTargetEntry.pid !== process.pid) target = lastTargetEntry;
    }
    const prep = await SEND.prepare({
      session: session, frontApp: frontApp, target: target, hookRunning: hookRunning(), heldModifiers: heldMods,
      sleep: sleep, platform: process.platform,
      clearSticky: () => { if (win && !win.isDestroyed()) win.webContents.send('mods:clear'); },
    });
    if (!prep.ok) return { ok: false, error: prep.error };
    await sleep(120);
    const osCaps = process.platform !== 'darwin' && !!(lockMonitor.state() || {}).caps;
    const typer = SEND.guardedDeps({ session: session, hookRunning: hookRunning(), heldModifiers: heldMods, caps: osCaps });
    for (let i = 0; i < backspaces; i++) { await typer.tapKey('Backspace'); await sleep(15); }
    for (const ch of Array.from(text)) {
      if (ch === '\n') await typer.tapKey('Enter'); else await typer.typeText(ch);
      await sleep(12);
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  } finally {
    if (session) {
      try { await session.releaseModifiers(hookRunning() ? heldMods() : 'all'); } catch (e) { /* ignore */ }
      session.end();
    }
    sending = false;
  }
}

function registerIpc() {
  ipcMain.handle('info', () => ({
    platform: PLATFORM,
    shortcuts: allShortcuts(process.platform),
    injector: injector.status(),
    accessibility: process.platform === 'darwin' ? systemPreferences.isTrustedAccessibilityClient(false) : null,
    packaged: app.isPackaged,
    layoutStyle: require('./src/layouts').styleFor(process.platform, process.env.OSK_LAYOUT),
    labelPlatform: require('./src/layouts').labelPlatformFor(process.platform, process.env.OSK_LAYOUT),
    scale: { scale: scale, min: S.MIN_SCALE, max: S.MAX_SCALE },
    phys: physOn, tape: tapeOpen,
    windows: { open: windowsOpen, platform: process.platform, demo: DEMO_WINDOWS, wayland: process.platform === 'linux' && String(process.env.XDG_SESSION_TYPE).toLowerCase() === 'wayland' },
  }));
  ipcMain.handle('scale:get', () => scaleInfo());
  ipcMain.handle('scale:step', (_e, dir) => setScale(S.stepScale(scale, dir > 0 ? 1 : -1)));
  ipcMain.handle('scale:reset', () => setScale(S.DEFAULT_SCALE));
  ipcMain.handle('scale:set', (_e, s) => setScale(s));
  // Bottom-right resize grip (frameless windows have no visible resize handle).
  ipcMain.on('grip:start', () => { if (win) gripStart = win.getBounds(); });
  ipcMain.on('grip:move', (_e, dx, dy) => {
    if (!win || !gripStart) return;
    const base = S.baseSize(mode());
    const aspect = base.width / base.height;
    // Follow whichever drag axis implies the larger change, keeping the aspect ratio.
    const wFromX = gripStart.width + dx;
    const wFromY = (gripStart.height + dy) * aspect;
    const w = Math.abs(dx) >= Math.abs(dy * aspect) ? wFromX : wFromY;
    const s = S.clampScale(w / base.width);
    const size = S.sizeForScale(s, mode());
    scale = s;
    const wa = screen.getDisplayMatching(gripStart).workArea;
    setProgrammaticBounds(S.clampToWorkArea({ x: gripStart.x, y: gripStart.y, width: size.width, height: size.height }, wa));
    sendScale();
  });
  ipcMain.on('grip:end', () => { gripStart = null; scheduleSave(); });
  ipcMain.handle('windows:toggle', (_e, open) => setWindowsOpen(!!open));
  ipcMain.handle('windows:list', async () => {
    if (DEMO_WINDOWS) return { platform: process.platform, permission: { needed: false, granted: true, status: 'granted' }, windows: demoWindows() };
    return switcher.list();
  });
  ipcMain.handle('windows:activate', async (_e, id) => {
    if (DEMO_WINDOWS) return { ok: false, error: 'Demo window' };
    const r = await switcher.activate(String(id));
    setTimeout(() => { checkTargetChanged().catch(() => {}); }, 400);
    return r;
  });
  ipcMain.handle('windows:openSettings', () => {
    if (process.platform !== 'darwin') return false;
    shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture');
    return true;
  });
  ipcMain.handle('cursor:toggle', (_e, open) => setCursorOpen(!!open));
  ipcMain.handle('editor:toggle', (_e, open) => setEditorOpen(!!open));
  ipcMain.handle('editor:send', (_e, text) => sendText(text));
  ipcMain.handle('editor:stop', () => { sendCancel = true; return sending; });
  ipcMain.handle('suggest:complete', (_e, plan) => completeSuggestion(plan));
  ipcMain.handle('target:get', () => ({ name: lastTargetEntry ? targetName.name : '', title: lastTargetEntry ? targetName.title : '', active: activeMode }));
  ipcMain.handle('titlebar:extra', (_e, px) => setTitleExtra(px));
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
  ipcMain.handle('history:text', (_e, id) => {
    const item = history.get(id);
    if (!item) return null;
    history.add(item.text); // moves it to the top
    pushHistory();
    return item.text;
  });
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

// macOS, Typing mode: a real mouse click on the keyboard can make the keyboard app active for a moment, and a key
// injected during that moment lands in the keyboard instead of the app being typed into. Before injecting, give
// activation back to the typing target and wait (briefly) until the keyboard is no longer the active app.
async function ensureTargetActive() {
  if (process.platform !== 'darwin' || activeMode || sending) return;
  const back = lastTargetEntry && lastTargetEntry.pid && lastTargetEntry.pid !== process.pid ? lastTargetEntry : null;
  if (!back) return;
  for (let i = 0; i < 12; i++) {
    const fr = await frontApp.capture().catch(() => null);
    if (fr) return; // another app is in front (capture returns null when the keyboard itself is)
    await frontApp.restore(back).catch(() => {});
    await sleep(40);
  }
}
  ipcMain.handle('key:type', async (_e, text, mods, shift) => {
    await ensureTargetActive();
    // Windows/Linux: an OS Caps Lock that is on flips the case of the letters the injector types (see applyCapsLock).
    const osCaps = process.platform !== 'darwin' && !!(lockMonitor.state() || {}).caps;
    await injector.typeText(text, mods, !!shift, osCaps);
  });
  ipcMain.handle('key:tap', async (_e, name, mods, shift) => {
    await ensureTargetActive();
    name = String(name);
    const lockOf = { NumLock: 'num', CapsLock: 'caps', ScrollLock: 'scroll' }[name];
    if (process.platform === 'darwin' && name === 'CapsLock') {
      await queueMacCapsToggle();
      return;
    }
    if (lockOf) {
      lockMonitor.toggle(lockOf);
      pushLocks();
      // macOS has no Num Lock / Scroll Lock keys to send; they are tracked inside the app only.
      if (process.platform === 'darwin' && name !== 'CapsLock') return;
    }
    // With Num Lock off the keypad sends navigation keys, like a PC keyboard.
    if (process.platform === 'darwin' && /^NumPad|^Decimal$/.test(name)) name = keypadKey(name, lockMonitor.state().num);
    await injector.tapKey(name, mods, !!shift);
  });
  ipcMain.handle('locks:get', () => lockMonitor.state());
  ipcMain.handle('key:shortcut', async (_e, action) => { await ensureTargetActive(); await injector.shortcut(action, process.platform); });
  ipcMain.handle('phys:status', async () => ({ enabled: physOn, running: physWatcher.started, error: physWatcher.error, inputMonitoring: await inputMonitoringStatus(), platform: process.platform }));
  ipcMain.handle('phys:toggle', (_e, on) => {
    physOn = !!on;
    physWatcher.setEnabled(physOn);
    scheduleSave();
    return physOn;
  });
  ipcMain.handle('phys:openSettings', () => {
    if (process.platform !== 'darwin') return false;
    shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ListenEvent');
    return true;
  });
  // Dev hook for screenshots: pretend these key ids are held on the physical keyboard.
  ipcMain.handle('phys:simulate', (_e, ids, down) => {
    if (!process.env.OSK_SCREENSHOT_DIR) return false;
    (Array.isArray(ids) ? ids : []).forEach((id) => { if (win && !win.isDestroyed()) win.webContents.send('phys:key', { id: String(id), down: !!down }); });
    return true;
  });
  ipcMain.handle('tape:toggle', (_e, open) => {
    tapeOpen = !!open;
    applyBounds('left');
    scheduleSave();
    return tapeOpen;
  });
  ipcMain.handle('pw:open', (_e, open) => {
    pwOpen = !!open;
    applyBounds('left');
    return pwOpen;
  });
  ipcMain.handle('app:quit', () => quitApp());
  ipcMain.handle('tl:action', (_e, which) => trafficLight(String(which)));
  ipcMain.handle('tl:zoomState', () => ({ zoomed: zoomed }));
  ipcMain.handle('menu:gear', (_e, pos) => popupGearMenu(pos));
  ipcMain.handle('mode:get', () => ({ active: activeMode }));
  ipcMain.handle('mode:toggle', async () => ({ active: await toggleMode() }));
  ipcMain.handle('about:open', () => openAbout());
  ipcMain.handle('help:open', () => openHelp());
  ipcMain.handle('about:get', () => Object.assign(ABOUT.aboutInfo(), { icon: require('url').pathToFileURL(iconPath()).href }));
  ipcMain.handle('about:github', () => shell.openExternal(ABOUT.GITHUB_URL));
}

async function runScreenshots(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const click = (sel) => win.webContents.executeJavaScript(
    'document.querySelector(' + JSON.stringify(sel) + ').click()');
  const shot = async (name) => {
    await sleep(350);
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(dir, name), img.toPNG());
    console.log('saved', path.join(dir, name), img.getSize().width + 'x' + img.getSize().height, 'scale', scale);
  };
  ['hello world', 'git commit -m "fix typo in README"', 'https://example.com/a/really/long/url/that/should/be/truncated/in/the/dropdown/display/because/it/is/long?x=1&y=2&z=3',
    'line one\nline two\nline three', 'TODO: remember to buy milk'].forEach((t) => history.add(t));
  pushHistory();
  await sleep(800);
  await win.webContents.executeJavaScript("document.getElementById('notice').click()");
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
  await shot('4-cursor-numpad-expanded.png');
  await click('[data-layout="symbols"]');
  await shot('5-symbols-expanded.png');
  await click('[data-layout="qwerty"]');
  await click('#cursor-toggle');
  await sleep(400);
  await shot('6-collapsed-again.png');
  // Sticky modifiers: Ctrl one-shot (blue) and Cmd locked by double-tap (green).
  const modClick = (m) => win.webContents.executeJavaScript('document.querySelector(\'[data-mod="' + m + '"]\').click()');
  await modClick('ctrl');
  await modClick('meta');
  await sleep(80);
  await modClick('meta');
  await sleep(300);
  await shot('20-modifiers-armed.png');
  await modClick('ctrl');
  await modClick('meta');
  await sleep(200);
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
  await shot('9-calc-standard.png');
  await win.webContents.executeJavaScript("window.OSK_CALC_UI.demo('scientific')");
  await shot('10-calc-scientific.png');
  await win.webContents.executeJavaScript("window.OSK_CALC_UI.demo('programmer')");
  await sleep(400);
  await shot('11-calc-programmer.png');
  await win.webContents.executeJavaScript("window.OSK_CALC_UI.demo('standard')");
  await click('#calc-toggle');
  // Default scale reference (original 100%) and ~175% scale.
  setScale(1.0);
  await sleep(500);
  await shot('12-scale-100.png');
  setScale(S.DEFAULT_SCALE);
  await sleep(500);
  await shot('13-scale-default.png');
  setScale(1.75);
  await sleep(500);
  await shot('14-scale-175.png');
  await click('#cursor-toggle');
  await sleep(500);
  console.log('expanded at 175%', JSON.stringify(win.getBounds()));
  await shot('15-scale-175-expanded.png');
  await click('#cursor-toggle');
  await click('#calc-toggle');
  await win.webContents.executeJavaScript("window.OSK_CALC_UI.demo('programmer')");
  await sleep(500);
  await shot('16-scale-175-programmer.png');
  // Window switcher sidebar (left) and both side panels open, at the default scale.
  await click('#calc-toggle');
  setScale(S.DEFAULT_SCALE);
  await sleep(500);
  const before = win.getBounds();
  await click('#win-toggle');
  await sleep(1800);
  const after = win.getBounds();
  console.log('sidebar open: bounds', JSON.stringify(before), '->', JSON.stringify(after),
    'right edge kept:', before.x + before.width === after.x + after.width, 'windows listed:',
    await win.webContents.executeJavaScript("document.querySelectorAll('.win-item').length"),
    'permission:', process.platform === 'darwin' ? systemPreferences.getMediaAccessStatus('screen') : 'n/a');
  await shot('17-window-sidebar.png');
  await click('#cursor-toggle');
  await sleep(700);
  await shot('18-both-panels.png');
  await click('#cursor-toggle');
  await click('#win-toggle');
  await sleep(400);
  console.log('closed again', JSON.stringify(win.getBounds()));

  // Physical-key animation: pretend some keys are held on the physical keyboard (dev hook, screenshots only).
  await win.webContents.executeJavaScript("window.osk.physSimulate(['char:a','shift','mod:meta','key:F5','key:Enter'], true)");
  await sleep(200);
  await shot('26-physical-keys-animated.png');
  await win.webContents.executeJavaScript("window.osk.physSimulate(['char:a','shift','mod:meta','key:F5','key:Enter'], false)");
  await sleep(300);
  // Calculator paper tape with a few calculations.
  await click('#calc-toggle');
  await win.webContents.executeJavaScript("window.OSK_CALC_UI.tapeDemo('standard', [" +
    "[{t:'1'},{t:'2'},{t:'5'},{t:'0'},{t:'\u00d7'},{t:'0'},{t:'.'},{t:'0'},{t:'8'},{t:'+'},{t:'3'},{t:'7'},{a:'='}]," +
    "[{t:'4'},{t:'8'},{t:'.'},{t:'5'},{t:'\u00f7'},{t:'7'},{a:'='}]," +
    "[{t:'9'},{t:'9'},{t:'.'},{t:'9'},{t:'5'},{t:'\u2212'},{t:'1'},{t:'2'},{t:'.'},{t:'4'},{t:'5'},{a:'='}]," +
    "[{t:'2'},{t:'5'},{t:'0'},{t:'+'},{t:'1'},{t:'7'},{t:'.'},{t:'5'},{a:'='}]])");
  await win.webContents.executeJavaScript("window.OSK_CALC_UI.demo('standard')");
  await sleep(400);
  await shot('27-calc-paper-tape.png');
  await win.webContents.executeJavaScript("window.OSK_CALC_UI.tapeDemo('scientific', [[{a:'sin'},{t:'3'},{t:'0'},{t:')'},{t:'+'},{a:'sqrt'},{t:'2'},{t:')'},{a:'pow'},{t:'2'},{t:'+'},{t:'5'},{a:'fact'},{a:'='}]])");
  await sleep(300);
  await shot('28-calc-paper-tape-scientific.png');
  await win.webContents.executeJavaScript("window.OSK_CALC_UI.setTab('programmer'); window.OSK_CALC_UI.tapeDemo('programmer', [['d:D','d:E','d:A','d:D','ADD','d:1','d:1','='],['d:F','d:F','AND','d:3','d:C','=']])");
  await sleep(300);
  await shot('29-calc-paper-tape-programmer.png');
  // Recall: click the first tape entry.
  await win.webContents.executeJavaScript("window.OSK_CALC_UI.setTab('standard'); document.querySelectorAll('.tape-entry')[0].click()");
  await sleep(300);
  console.log('recall display:', await win.webContents.executeJavaScript("document.getElementById('calc-result').textContent"),
    'tape entries:', await win.webContents.executeJavaScript("document.querySelectorAll('.tape-entry').length"));
  await shot('30-calc-tape-recall.png');
  await click('#tape-toggle');
  await sleep(400);
  console.log('tape hidden bounds', JSON.stringify(win.getBounds()));
  await shot('31-calc-tape-hidden.png');
  await click('#tape-toggle');
  await sleep(300);
  await click('#calc-toggle');
  app.quit();
}


// ---------- built-in editor demo (dev / verification; only runs with OSK_EDITOR_DEMO=<folder>) ----------
// Drives the editor with on-screen key clicks, picks suggestions, uses Select All / Copy and (with
// OSK_EDITOR_DEMO_SEND=1) Send into the app that was in front, saving cropped window captures to the folder.
async function runEditorDemo(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const log = [];
  const note = (k, v) => { log.push([k, v]); fs.writeFileSync(path.join(dir, 'osk-120-demo.json'), JSON.stringify(log, null, 1)); };
  const js = (code) => win.webContents.executeJavaScript(code);
  const shot = async (name) => { await sleep(400); const img = await win.webContents.capturePage(); fs.writeFileSync(path.join(dir, name), img.toPNG()); note('shot', name); };
  // Click on-screen keys for each character (Shift for capitals and shifted symbols, the symbols layout when needed).
  const typeKeys = (text) => js('(' + function (text) {
    function q(sel) { return document.querySelector('#keys ' + sel); }
    function layout(l) { var b = q('[data-layout="' + l + '"]'); if (b) b.click(); }
    var out = [];
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (ch === ' ') { q('[data-key="Space"]').click(); continue; }
      if (ch === '\n') { q('[data-key="Enter"]').click(); continue; }
      var b = q('[data-char="' + CSS.escape(ch) + '"]') || q('[data-char="' + CSS.escape(ch.toLowerCase()) + '"]');
      var shifted = null;
      if (!b) { shifted = q('[data-shifted="' + CSS.escape(ch) + '"]'); }
      if (!b && !shifted) { layout('symbols'); b = q('[data-char="' + CSS.escape(ch) + '"]'); shifted = b ? null : q('[data-shifted="' + CSS.escape(ch) + '"]'); }
      var needShift = shifted || (ch !== ch.toLowerCase());
      if (needShift) q('[data-shift]').click();
      (b || shifted).click();
      out.push(ch);
      if (document.querySelector('#keys [data-layout="qwerty"]')) layout('qwerty');
    }
    return out.join('');
  } + ')(' + JSON.stringify(text) + ')');
  const pick = (word) => js('(function(){var b=Array.prototype.find.call(document.querySelectorAll(".ed-sug"),function(x){return x.textContent===' + JSON.stringify(word) + '}); if(b){b.click(); return true;} return false;})()');
  const sugs = () => js('window.OSK_EDITOR.suggestions()');
  const edState = () => js('window.OSK_EDITOR.state()');
  try {
    await sleep(1500);
    note('accessibility', process.platform === 'darwin' ? systemPreferences.isTrustedAccessibilityClient(false) : null);
    note('version', app.getVersion());
    await js('window.OSK_EDITOR.setText("")');
    if (!(await js('window.OSK_EDITOR.isOpen()'))) await js('document.getElementById("editor-toggle").click()');
    await sleep(1200);
    note('afterOpen', { active: activeMode, editor: editorOpen, prevFront: prevFront && (prevFront.app || prevFront.nativeId) });
    await typeKeys('The two dogs barked f');
    await sleep(200);
    note('sugs:The two dogs barked f', await sugs());
    await shot('osk-120-1-suggestions.png');
    if (process.env.OSK_EDITOR_DEMO_TAB === '1') {
      // Tab / Enter verification.
      note('highlight start', await js("Array.prototype.map.call(document.querySelectorAll(\".ed-sug\"), function (b) { var h = b.querySelector(\".ed-tabhint\"); return (b.classList.contains(\"first\") ? \"*\" : \"\") + b.dataset.word + (h ? h.textContent : \"\"); }).join(\" \")"));
      await js("window.OSK_EDITOR.tap('Tab', [], false)");
      await sleep(200);
      note('highlight after Tab', await js("Array.prototype.map.call(document.querySelectorAll(\".ed-sug\"), function (b) { var h = b.querySelector(\".ed-tabhint\"); return (b.classList.contains(\"first\") ? \"*\" : \"\") + b.dataset.word + (h ? h.textContent : \"\"); }).join(\" \")"));
      note('text after Tab', (await edState()).text);
      await shot('osk-121-tab-highlight.png');
      await js("window.OSK_EDITOR.tap('Tab', [], false)");
      await sleep(150);
      await js("window.OSK_EDITOR.tap('Enter', [], false)");
      await sleep(200);
      note('text after Tab Tab Enter', (await edState()).text);
      await typeKeys('to ');
      await sleep(200);
      note('sugs:after to<space>', await sugs());
      await js("window.OSK_EDITOR.tap('Enter', [], false)");
      await sleep(200);
      note('text after Enter next-word', (await edState()).text);
      await js("window.OSK_EDITOR.tap('Escape', [], false)");
      await sleep(200);
      note('sugs after Esc', await sugs());
      await js("window.OSK_EDITOR.tap('Tab', [], false)");
      await sleep(150);
      await js("window.OSK_EDITOR.tap('Enter', [], false)");
      await sleep(200);
      note('after Esc: Tab then Enter', JSON.stringify((await edState()).text));
      await js('window.OSK_EDITOR.setText(\"\")');
      await sleep(200);
      note('sugs empty editor', await sugs());
    }
    note('picked ferociously', await pick('ferociously'));
    await typeKeys('at the mailman.\nMy fone');
    await sleep(200);
    note('sugs:My fone', await sugs());
    await shot('osk-120-2-soundalike.png');
    note('picked phone', await pick('phone'));
    await typeKeys('is new!');
    await js('document.getElementById("ed-selall").click()');
    await sleep(100);
    await js('document.getElementById("ed-copy").click()');
    await sleep(300);
    const st = await edState();
    note('editor', st);
    note('clipboardMatches', clipboard.readText() === st.text);
    await shot('osk-120-3-select-all-copy.png');
    if (process.env.OSK_EDITOR_DEMO_SEND === '1') {
      if (process.env.OSK_EDITOR_DEMO_STICKY === '1') {
        // Latch Ctrl (double tap = locked), Alt, Win and Shift on the on-screen keyboard, as a user might have left them.
        const modClick = (m) => js('document.querySelector("#keys [data-mod=' + m + ']").click()');
        await modClick('ctrl'); await modClick('ctrl'); await modClick('alt'); await modClick('meta');
        await js('document.querySelector("#keys [data-shift]").click()');
        note('stickyBeforeSend', await js('document.querySelectorAll("#keys [data-mod].on").length'));
      }
      await js('document.getElementById("ed-send").click()');
      await sleep(600);
      await shot('osk-120-4-sending.png');
      for (let i = 0; i < 400 && sending; i++) await sleep(100);
      note('afterSend', { active: activeMode, sending: sending, stickyAfter: await js('document.querySelectorAll("#keys [data-mod].on").length') });
      await sleep(500);
      await shot('osk-120-5-sent.png');
    }
    if (process.env.OSK_EDITOR_DEMO_CLOSE === '1') { await js('window.OSK_EDITOR.setOpen(false)'); await sleep(800); note('closed', { active: activeMode, editor: editorOpen }); }
    note('done', true);
  } catch (e) {
    note('error', String(e && e.stack || e));
  }
}

// ---------- About, Help, menus, Active/Typing mode ----------
const ABOUT = require('./src/about');
let aboutWin = null;
let helpWin = null;
let activeMode = false; // false = Typing mode (default): keyboard never takes focus

function iconPath() { return path.join(__dirname, 'renderer', 'assets', 'icon.png'); }

function openAbout() {
  if (aboutWin && !aboutWin.isDestroyed()) { aboutWin.show(); aboutWin.focus(); return; }
  aboutWin = new BrowserWindow({
    width: 420, height: 600, resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
    title: 'About On-Screen Keyboard', alwaysOnTop: true, backgroundColor: '#1b1c21',
    webPreferences: { nodeIntegration: true, contextIsolation: false, sandbox: false },
  });
  aboutWin.setAlwaysOnTop(true, 'screen-saver');
  aboutWin.setMenuBarVisibility(false);
  aboutWin.loadFile(path.join(__dirname, 'renderer', 'about.html'));
  aboutWin.on('closed', () => { aboutWin = null; });
}

function openHelp() {
  if (helpWin && !helpWin.isDestroyed()) { helpWin.show(); helpWin.focus(); return; }
  helpWin = new BrowserWindow({
    width: 980, height: 760, title: 'On-Screen Keyboard Help', backgroundColor: '#ffffff',
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
  });
  helpWin.setAlwaysOnTop(true, 'screen-saver');
  helpWin.setMenuBarVisibility(false);
  helpWin.loadFile(path.join(__dirname, 'renderer', 'help', 'index.html'));
  helpWin.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  helpWin.webContents.on('will-navigate', (e, url) => { if (/^https?:/.test(url)) { e.preventDefault(); shell.openExternal(url); } });
  helpWin.on('closed', () => { helpWin = null; });
}

function sendMode() {
  if (win && !win.isDestroyed()) win.webContents.send('mode:update', { active: activeMode });
  setTimeout(() => { checkTargetChanged().catch(() => {}); }, 300);
  updateTrayMenu();
  updateDockMenu();
}

async function setActiveMode(on) {
  on = !!on;
  if (!win || win.isDestroyed() || on === activeMode) return activeMode;
  if (on) {
    // Remember the app in front before the keyboard takes focus, so Send can type into it.
    let fr = await frontApp.capture().catch(() => null);
    // macOS: a real click on the Type to: switch can make the keyboard the active app before this runs, so the
    // capture above finds no other app. The tracked typing target is then the app to come back to.
    if (!fr && process.platform === 'darwin' && lastTargetEntry && lastTargetEntry.pid !== process.pid) fr = lastTargetEntry;
    if (fr) prevFront = fr;
    if (!win || win.isDestroyed() || activeMode) return activeMode;
    if (fgTracker) fgTracker.start(fr || null); // follow the window the user picks from here on
  } else if (fgTracker) {
    // The window the user chose last (not necessarily the one that was in front when Active mode began).
    const chosen = fgTracker.last();
    if (chosen) prevFront = chosen;
    fgTracker.stop();
  }
  activeMode = on;
  try { win.setFocusable(on); } catch (e) { /* ignore */ }
  if (on) {
    if (process.platform === 'darwin') { try { app.focus({ steal: true }); } catch (e) { /* ignore */ } }
    win.show();
    win.focus();
  } else {
    // Back to Typing mode: give focus back to the app that was in front, where possible.
    // Hiding the whole app also hides the keyboard window (and showInactive does not bring it back), so the keyboard
    // vanished during and after Send and Stop could not be clicked. Activating the previous app returns focus
    // and leaves the keyboard on screen.
    if (process.platform === 'darwin' || process.platform === 'win32') {
      const back = prevFront;
      if (back) await frontApp.restore(back);
      // No remembered app: leave the keyboard where it is rather than hiding it.
    }
    win.showInactive();
    win.moveTop();
    if (process.platform === 'darwin') { win.setOpacity(1); win.setIgnoreMouseEvents(false); }
  }
  sendMode();
  return activeMode;
}

function toggleMode() { return setActiveMode(!activeMode); }

function menuState() {
  return win && !win.isDestroyed()
    ? win.webContents.executeJavaScript('window.OSK_MENU_STATE ? window.OSK_MENU_STATE() : ({})').catch(() => ({}))
    : Promise.resolve({});
}

function menuCommand(cmd, arg) {
  if (win && !win.isDestroyed()) win.webContents.send('menu:command', { cmd: cmd, arg: arg });
}

function gearActions() {
  return {
    show: showKeyboard, hide: hideKeyboard, quit: quitApp, toggleMode: toggleMode,
    layout: (l) => menuCommand('layout', l),
    toggleCursor: () => menuCommand('cursor'),
    toggleWindows: () => setWindowsOpen(!windowsOpen),
    toggleHistory: () => setHistoryOpen(!historyOpen),
    toggleEditor: () => menuCommand('editor'),
    calc: (m) => menuCommand('calc', m),
    toggleTape: () => menuCommand('tape'),
    toggleZoom: () => toggleZoom(),
    bigger: () => setScale(S.stepScale(scale, 1)),
    smaller: () => setScale(S.stepScale(scale, -1)),
    resetSize: () => setScale(S.DEFAULT_SCALE),
    help: openHelp, about: openAbout,
    github: () => shell.openExternal(ABOUT.GITHUB_URL),
  };
}

async function popupGearMenu(pos) {
  if (!win || win.isDestroyed()) return;
  const ui = await menuState();
  const st = Object.assign({}, ui, { visible: keyboardVisible(), active: activeMode, windows: windowsOpen, history: historyOpen, zoomed: zoomed, editor: editorOpen });
  const menu = Menu.buildFromTemplate(presence.gearMenuTemplate(gearActions(), st));
  const opts = { window: win };
  if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)) { opts.x = Math.round(pos.x); opts.y = Math.round(pos.y); }
  menu.popup(opts);
}

function updateDockMenu() {
  if (process.platform !== 'darwin' || !app.dock) return;
  app.dock.setMenu(Menu.buildFromTemplate(presence.dockMenuTemplate(presenceActions(), keyboardVisible())));
}

function setupAppMenu() {
  if (process.platform !== 'darwin') { Menu.setApplicationMenu(null); return; }
  Menu.setApplicationMenu(Menu.buildFromTemplate(presence.appMenuTemplate(gearActions(), 'On-Screen Keyboard')));
}

app.whenReady().then(() => {
  setupDock();
  settingsFile = path.join(app.getPath('userData'), 'window-settings.json');
  if (!shotDir) {
    settings = S.loadSettings(settingsFile);
    scale = settings.scale;
    windowsOpen = settings.windows === true;
    physOn = settings.phys !== false;
    tapeOpen = settings.tape !== false;
  }
  registerIpc();
  if (process.platform === 'darwin' && !shotDir) systemPreferences.isTrustedAccessibilityClient(true);
  watcher = new ClipboardWatcher(() => clipboard.readText(), history, pushHistory);
  if (!shotDir) watcher.start(500);
  if (!shotDir) physWatcher.start();
  lockMonitor.start(500, pushLocks);
  createWindow();
  createTray();
  setupAppMenu();
  if (process.env.OSK_DEBUG) win.webContents.on('console-message', (_e, l, m, line, src) => console.log('[renderer]', m, src + ':' + line));
  if (shotDir) win.webContents.once('did-finish-load', () => runScreenshots(path.resolve(shotDir)).catch((e) => { console.error(e); app.quit(); }));
  if (process.env.OSK_EDITOR_DEMO) win.webContents.once('did-finish-load', () => runEditorDemo(path.resolve(process.env.OSK_EDITOR_DEMO)).catch((e) => console.error(e)));
});

// Clicking the Dock icon (macOS) or launching the app again shows the keyboard.
app.on('activate', () => showKeyboard());
// macOS: a click on the keyboard can still make it the active app, although in Typing mode its panel is not
// focusable. Keys injected afterwards would then go to the keyboard itself instead of the app being typed into.
// So in Typing mode, when the keyboard becomes the active app, give activation straight back to the app that was
// in front (the tracked typing target).
if (process.platform === 'darwin') {
  app.on('did-become-active', () => {
    if (activeMode || sending || quitting || shotDir) return;
    const back = lastTargetEntry && lastTargetEntry.pid && lastTargetEntry.pid !== process.pid ? lastTargetEntry : null;
    if (!back) return;
    // Clicking the Type to: switch turns Active mode on, and then the keyboard should keep focus: only hand
    // activation back while still in Typing mode, checked again just before restoring.
    setTimeout(() => {
      if (activeMode || sending || quitting) return;
      frontApp.restore(back).catch(() => {});
    }, 150);
  });
}

app.on('before-quit', () => { quitting = true; if (fgTracker) fgTracker.stop(); });

// The window's close button quits. If the window goes away any other way while the app keeps running, it can
// still be reached from the tray / menu-bar icon or the Dock, which recreate it.
app.on('window-all-closed', () => { if (quitting || !tray) app.quit(); });

app.on('will-quit', () => { if (tray && !tray.isDestroyed()) tray.destroy(); });
