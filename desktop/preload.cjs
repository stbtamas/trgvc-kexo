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
  openRecordingsFolder: (dirPath) => ipcRenderer.invoke('kexo:open-recordings-folder', dirPath),
  openFile: (filePath) => ipcRenderer.invoke('kexo:open-file', filePath),
  showInFolder: (filePath) => ipcRenderer.invoke('kexo:show-in-folder', filePath),
  openDiskStream: (opts) => ipcRenderer.invoke('kexo:disk-open', opts),
  writeDiskChunk: (streamId, bytes, position) =>
    ipcRenderer.invoke('kexo:disk-write', streamId, bytes, position),
  closeDiskStream: (streamId) => ipcRenderer.invoke('kexo:disk-close', streamId),
  consumeCrashRecovery: () => ipcRenderer.invoke('kexo:consume-crash-recovery'),
  getUpdaterInfo: () => ipcRenderer.invoke('kexo:updater-info'),
  checkForNativeUpdate: (opts) => ipcRenderer.invoke('kexo:updater-check', opts),
  downloadAndInstallNativeUpdate: (opts) => ipcRenderer.invoke('kexo:updater-download-install', opts),
  onNativeUpdateProgress: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('kexo:updater-progress', handler);
    return () => ipcRenderer.removeListener('kexo:updater-progress', handler);
  },
  onNativeUpdateAvailable: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('kexo:updater-available', handler);
    return () => ipcRenderer.removeListener('kexo:updater-available', handler);
  },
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
