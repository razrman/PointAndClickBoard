'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('osk', {
  info: () => ipcRenderer.invoke('info'),
  type: (text) => ipcRenderer.invoke('key:type', text),
  tap: (name) => ipcRenderer.invoke('key:tap', name),
  shortcut: (action) => ipcRenderer.invoke('key:shortcut', action),
  historyGet: () => ipcRenderer.invoke('history:get'),
  historyToggle: (open) => ipcRenderer.invoke('history:toggle', open),
  historyClear: () => ipcRenderer.invoke('history:clear'),
  historyRemove: (id) => ipcRenderer.invoke('history:remove', id),
  historyPaste: (id) => ipcRenderer.invoke('history:paste', id),
  onHistory: (cb) => ipcRenderer.on('history:update', (_e, list) => cb(list)),
  cursorToggle: (open) => ipcRenderer.invoke('cursor:toggle', open),
  quit: () => ipcRenderer.invoke('app:quit'),
});

