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
  windowsToggle: (open) => ipcRenderer.invoke('windows:toggle', open),
  windowsList: () => ipcRenderer.invoke('windows:list'),
  windowsActivate: (id) => ipcRenderer.invoke('windows:activate', id),
  windowsOpenSettings: () => ipcRenderer.invoke('windows:openSettings'),
  cursorToggle: (open) => ipcRenderer.invoke('cursor:toggle', open),
  copyText: (text) => ipcRenderer.invoke('clip:copy', text),
  readClipboard: () => ipcRenderer.invoke('clip:read'),
  savePassword: (pw) => ipcRenderer.invoke('pw:save', pw),
  calcMode: (on) => ipcRenderer.invoke('calc:mode', on),
  scaleGet: () => ipcRenderer.invoke('scale:get'),
  scaleStep: (dir) => ipcRenderer.invoke('scale:step', dir),
  scaleReset: () => ipcRenderer.invoke('scale:reset'),
  onScale: (cb) => ipcRenderer.on('scale:update', (_e, s) => cb(s)),
  gripStart: () => ipcRenderer.send('grip:start'),
  gripMove: (dx, dy) => ipcRenderer.send('grip:move', dx, dy),
  gripEnd: () => ipcRenderer.send('grip:end'),
  quit: () => ipcRenderer.invoke('app:quit'),
});

