'use strict';
// Dock / taskbar / menu-bar (tray) presence: menu definitions and icon choice, kept free of Electron so they
// can be unit tested. main.js wires them up.

// Menu-bar / tray icon file (relative to renderer/assets). macOS gets a black+alpha template image, which
// macOS recolours for light and dark menu bars; Windows and Linux get the colour app icon.
function trayIconName(platform) {
  return platform === 'darwin' ? 'trayTemplate.png' : 'tray.png';
}

// skipTaskbar: false everywhere, so Windows and Linux show a taskbar entry that can be pinned.
function skipTaskbar() {
  return false;
}

// Tray menu: Show Keyboard, Hide Keyboard, Quit. Items are enabled/disabled to match the window state.
function trayMenuTemplate(actions, visible) {
  const a = actions || {};
  return [
    { id: 'show', label: 'Show Keyboard', enabled: !visible, click: a.show },
    { id: 'hide', label: 'Hide Keyboard', enabled: !!visible, click: a.hide },
    { type: 'separator' },
    { id: 'quit', label: 'Quit', click: a.quit },
  ];
}

// macOS Dock right-click menu.
function dockMenuTemplate(actions) {
  const a = actions || {};
  return [
    { id: 'show', label: 'Show Keyboard', click: a.show },
    { id: 'hide', label: 'Hide Keyboard', click: a.hide },
    { type: 'separator' },
    { id: 'quit', label: 'Quit', click: a.quit },
  ];
}

module.exports = { trayIconName, skipTaskbar, trayMenuTemplate, dockMenuTemplate };
