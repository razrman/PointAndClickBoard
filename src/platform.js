'use strict';
// Platform detection and OS-aware shortcut mapping (pure functions, unit-tested).

const SHORTCUT_ACTIONS = {
  undo: { key: 'Z', text: 'Undo' },
  cut: { key: 'X', text: 'Cut' },
  copy: { key: 'C', text: 'Copy' },
  paste: { key: 'V', text: 'Paste' },
  selectAll: { key: 'A', text: 'Select All' },
};

function getPlatformInfo(platform) {
  const p = platform || process.platform;
  if (p === 'darwin') {
    return { id: 'mac', name: 'macOS', modifier: 'Cmd', modKeyName: 'LeftSuper', prefix: '\u2318' };
  }
  if (p === 'win32') {
    return { id: 'win', name: 'Windows', modifier: 'Ctrl', modKeyName: 'LeftControl', prefix: 'Ctrl+' };
  }
  return { id: 'linux', name: 'Linux', modifier: 'Ctrl', modKeyName: 'LeftControl', prefix: 'Ctrl+' };
}

// Returns { modKeyName, keyName, label, text } for an action such as "copy".
function shortcutFor(action, platform) {
  const def = SHORTCUT_ACTIONS[action];
  if (!def) throw new Error('Unknown shortcut action: ' + action);
  const info = getPlatformInfo(platform);
  return { modKeyName: info.modKeyName, keyName: def.key, label: info.prefix + def.key, text: def.text };
}

// Labels for every action, in toolbar order.
function allShortcuts(platform) {
  return ['undo', 'cut', 'copy', 'paste', 'selectAll'].map((a) => Object.assign({ action: a }, shortcutFor(a, platform)));
}

module.exports = { SHORTCUT_ACTIONS, getPlatformInfo, shortcutFor, allShortcuts };

