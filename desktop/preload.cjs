'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kexoDesktop', {
  isNativeDesktop: true,
  platform: process.platform,
  arch: process.arch,
  getPlatformInfo: () => ipcRenderer.invoke('kexo:platform-info'),
  syncState: (state) => ipcRenderer.invoke('kexo:sync-state', state),
  getCaptureSources: () => ipcRenderer.invoke('kexo:get-capture-sources'),
  pickRecordingFolder: () => ipcRenderer.invoke('kexo:pick-recording-folder'),
  onHotkey: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('kexo:hotkey', handler);
    return () => ipcRenderer.removeListener('kexo:hotkey', handler);
  },
  onHudState: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('kexo:hud-state', handler);
    return () => ipcRenderer.removeListener('kexo:hud-state', handler);
  },
});
