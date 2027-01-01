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
  selectCaptureSource: (sourceId) => ipcRenderer.invoke('kexo:select-capture-source', sourceId),
  prepareAudioLoopback: () => ipcRenderer.invoke('kexo:prepare-audio-loopback'),
  getDetectedGame: () => ipcRenderer.invoke('kexo:get-detected-game'),
  onGameDetected: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('kexo:game-detected', handler);
    return () => ipcRenderer.removeListener('kexo:game-detected', handler);
  },
  pickRecordingFolder: () => ipcRenderer.invoke('kexo:pick-recording-folder'),
  getRecordingFolder: () => ipcRenderer.invoke('kexo:get-recording-folder'),
  setRecordingFolder: (dirPath) => ipcRenderer.invoke('kexo:set-recording-folder', dirPath),
  loadPersistentStorageSync: () => ipcRenderer.sendSync('kexo:storage-load-sync'),
  savePersistentStorage: (entries) => ipcRenderer.invoke('kexo:storage-save', entries),
  flushPersistentStorageSync: (entries) => ipcRenderer.sendSync('kexo:storage-flush-sync', entries),
  removePersistentStorageKey: (key) => ipcRenderer.invoke('kexo:storage-remove', key),
  openRecordingsFolder: (dirPath) => ipcRenderer.invoke('kexo:open-recordings-folder', dirPath),
  listDshowAudioDevices: () => ipcRenderer.invoke('kexo:list-dshow-audio-devices'),
  benchmarkSsd: (dirPath) => ipcRenderer.invoke('kexo:benchmark-ssd', dirPath),
  queryDiskFreeSpace: (dirPath) => ipcRenderer.invoke('kexo:disk-free-space', dirPath),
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
  checkRtmpEngine: () => ipcRenderer.invoke('kexo:rtmp-check'),
  startRtmpStream: (opts) => ipcRenderer.invoke('kexo:rtmp-start', opts),
  writeRtmpChunk: (bytes) => ipcRenderer.invoke('kexo:rtmp-write', bytes),
  stopRtmpStream: () => ipcRenderer.invoke('kexo:rtmp-stop'),
  onRtmpStatus: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('kexo:rtmp-status', handler);
    return () => ipcRenderer.removeListener('kexo:rtmp-status', handler);
  },
  listMonitors: () => ipcRenderer.invoke('kexo:list-monitors'),
  openNativeAudioPipe: (opts) => ipcRenderer.invoke('kexo:audio-pipe-open', opts),
  writeNativeAudioPcm: (channel, bytes) => ipcRenderer.send('kexo:audio-pipe-pcm', channel, bytes),
  closeNativeAudioPipes: () => ipcRenderer.invoke('kexo:audio-pipe-close'),
  startGpuStream: (opts) => ipcRenderer.invoke('kexo:gpu-stream-start', opts),
  getGpuStreamStats: () => ipcRenderer.invoke('kexo:gpu-stream-stats'),
  stopGpuStream: () => ipcRenderer.invoke('kexo:gpu-stream-stop'),
  onGpuStreamStatus: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('kexo:gpu-stream-status', handler);
    return () => ipcRenderer.removeListener('kexo:gpu-stream-status', handler);
  },
  startGpuCapture: (opts) => ipcRenderer.invoke('kexo:gpu-capture-start', opts),
  getGpuCaptureStats: () => ipcRenderer.invoke('kexo:gpu-capture-stats'),
  stopGpuCapture: () => ipcRenderer.invoke('kexo:gpu-capture-stop'),
  onGpuCaptureStatus: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('kexo:gpu-capture-status', handler);
    return () => ipcRenderer.removeListener('kexo:gpu-capture-status', handler);
  },
  remuxMkvToMp4: (opts) => ipcRenderer.invoke('kexo:remux-mkv', opts),
  compressForDiscord: (opts) => ipcRenderer.invoke('kexo:compress-discord', opts),
  listAudioApps: () => ipcRenderer.invoke('kexo:list-audio-apps'),
  installFfmpegEngine: () => ipcRenderer.invoke('kexo:ffmpeg-install'),
  onFfmpegInstallProgress: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('kexo:ffmpeg-install-progress', handler);
    return () => ipcRenderer.removeListener('kexo:ffmpeg-install-progress', handler);
  },
  getHardwareTelemetry: () => ipcRenderer.invoke('kexo:hardware-telemetry'),
  deleteRecordingFile: (filePath) => ipcRenderer.invoke('kexo:delete-recording-file', filePath),
  trimAutoClip: (opts) => ipcRenderer.invoke('kexo:trim-auto-clip', opts),
  startNativeReplayBuffer: (opts) => ipcRenderer.invoke('kexo:native-replay-start', opts),
  saveNativeReplayBuffer: (opts) => ipcRenderer.invoke('kexo:native-replay-save', opts),
  stopNativeReplayBuffer: () => ipcRenderer.invoke('kexo:native-replay-stop'),
});
