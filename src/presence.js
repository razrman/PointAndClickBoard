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

// Tray (menu-bar) menu: one Show/Hide toggle, Active/Typing mode, Quit.
function trayMenuTemplate(actions, visible, active) {
  const a = actions || {};
  return [
    { id: 'toggle', label: visible ? 'Hide Keyboard' : 'Show Keyboard', click: visible ? a.hide : a.show },
    { id: 'mode', label: active ? 'Switch to Typing Mode' : 'Switch to Active Mode', type: 'checkbox', checked: !!active, click: a.toggleMode },
    { type: 'separator' },
    { id: 'quit', label: 'Quit', click: a.quit },
  ];
}

// macOS Dock right-click menu: one Show/Hide toggle. macOS adds Options and Quit itself.
function dockMenuTemplate(actions, visible) {
  const a = actions || {};
  return [
    { id: 'toggle', label: visible ? 'Hide Keyboard' : 'Show Keyboard', click: visible ? a.hide : a.show },
  ];
}

// The gear menu in the keyboard's top bar: the one full menu.
// st: { visible, active, layout, cursor, windows, history, calc, tape, zoomed }
function gearMenuTemplate(a, st) {
  a = a || {}; st = st || {};
  const chk = (id, label, checked, click) => ({ id, label, type: 'checkbox', checked: !!checked, click });
  return [
    { id: 'toggle', label: st.visible === false ? 'Show Keyboard' : 'Hide Keyboard', click: st.visible === false ? a.show : a.hide },
    chk('mode', 'Active Mode (type into the keyboard\'s own fields)', st.active, a.toggleMode),
    { type: 'separator' },
    { label: 'Layout', submenu: [
      { id: 'letters', label: 'Letters (ABC)', type: 'radio', checked: st.layout !== 'symbols', click: () => a.layout && a.layout('qwerty') },
      { id: 'symbols', label: 'Symbols (#+=)', type: 'radio', checked: st.layout === 'symbols', click: () => a.layout && a.layout('symbols') },
    ] },
    { label: 'Panels', submenu: [
      chk('cursor', 'Cursor Keys and Numeric Keypad', st.cursor, a.toggleCursor),
      chk('windows', 'Window Switcher Sidebar', st.windows, a.toggleWindows),
      chk('history', 'Clipboard History', st.history, a.toggleHistory),
      chk('editor', 'Text Editor (bottom)', st.editor, a.toggleEditor),
    ] },
    { label: 'Calculator', submenu: [
      { id: 'calc-off', label: 'Keyboard (calculator off)', type: 'radio', checked: !st.calc, click: () => a.calc && a.calc(null) },
      { id: 'calc-standard', label: 'Standard', type: 'radio', checked: st.calc === 'standard', click: () => a.calc && a.calc('standard') },
      { id: 'calc-scientific', label: 'Scientific', type: 'radio', checked: st.calc === 'scientific', click: () => a.calc && a.calc('scientific') },
      { id: 'calc-programmer', label: 'Programmer', type: 'radio', checked: st.calc === 'programmer', click: () => a.calc && a.calc('programmer') },
      { type: 'separator' },
      chk('tape', 'Paper Tape', st.tape, a.toggleTape),
    ] },
    { type: 'separator' },
    chk('zoom', 'Zoom (full width, bottom third)', st.zoomed, a.toggleZoom),
    { id: 'bigger', label: 'Bigger', click: a.bigger },
    { id: 'smaller', label: 'Smaller', click: a.smaller },
    { id: 'reset-size', label: 'Reset Size', click: a.resetSize },
    { type: 'separator' },
    { id: 'help', label: 'On-Screen Keyboard Help', click: a.help },
    { id: 'about', label: 'About On-Screen Keyboard', click: a.about },
    { type: 'separator' },
    { id: 'quit', label: 'Quit', click: a.quit },
  ];
}

// macOS application menu bar: only the standard menus.
function appMenuTemplate(a, name) {
  a = a || {};
  name = name || 'On-Screen Keyboard';
  return [
    { label: name, submenu: [
      { id: 'about', label: 'About ' + name, click: a.about },
      { type: 'separator' },
      { role: 'hide' },
      { role: 'hideOthers' },
      { role: 'unhide' },
      { type: 'separator' },
      { id: 'quit', label: 'Quit ' + name, accelerator: 'CmdOrCtrl+Q', click: a.quit },
    ] },
    { label: 'Edit', submenu: [
      { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
      { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' },
    ] },
    { role: 'help', label: 'Help', submenu: [
      { id: 'help', label: name + ' Help', click: a.help },
      { id: 'github', label: 'On-Screen Keyboard on GitHub', click: a.github },
    ] },
  ];
}

module.exports = { trayIconName, skipTaskbar, trayMenuTemplate, dockMenuTemplate, gearMenuTemplate, appMenuTemplate };
