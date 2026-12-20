'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kexoDesktop', {
  isNativeDesktop: true,
  platform: process.platform,
  arch: process.arch,
  getPlatformInfo: () => ipcRenderer.invoke('kexo:platform-info'),
  syncState: (state) => ipcRenderer.invoke('kexo:sync-state', state),
  registerHotkeys: (config) => ipcRenderer.invoke('kexo:register-hotkeys', config),
  getCaptureSources: () => ipcRenderer.invoke('kexo:get-capture-sources'),
  pickRecordingFolder: () => ipcRenderer.invoke('kexo:pick-recording-folder'),
  openDiskStream: (opts) => ipcRenderer.invoke('kexo:disk-open', opts),
  writeDiskChunk: (streamId, bytes) => ipcRenderer.invoke('kexo:disk-write', streamId, bytes),
  closeDiskStream: (streamId) => ipcRenderer.invoke('kexo:disk-close', streamId),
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
