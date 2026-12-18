import { AudioChannel, RecordingFormatId, StudioSettings } from '../types/studio';
import {
  buildStudioAudioConstraints,
  STUDIO_AUDIO_BITRATE_BPS,
  STUDIO_AUDIO_SAMPLE_RATE,
} from '../utils/companionBridge';
import {
  buildSegmentFilename,
  calculateMarathonCapacity,
  DiskWriteTelemetry,
  evaluateDiskWriteHealth,
  getSegmentStrategy,
  MEMORY_FALLBACK_MAX_BYTES,
  RecordingStorageMode,
} from '../utils/diskRecording';
import {
  buildRecordingFilename,
  computeEffectiveBitrateKbps,
  getFormatSpec,
  RECORDING_FORMATS,
} from '../utils/gameDetection';
import { dbToGain } from '../utils/studioLogic';

// Minimal TypeScript declarations for File System Access API (Chrome/Edge/Brave/Opera)
interface FsWritableStream {
  write(data: Blob | BufferSource | string): Promise<void>;
  close(): Promise<void>;
}

interface FsFileHandle {
  name: string;
  createWritable(): Promise<FsWritableStream>;
  getFile(): Promise<File>;
}

interface FsDirectoryHandle {
  name: string;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FsFileHandle>;
  removeEntry?(name: string): Promise<void>;
}

interface WindowWithFsAccess extends Window {
  showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite'; id?: string }) => Promise<FsDirectoryHandle>;
  showSaveFilePicker?: (opts?: {
    suggestedName?: string;
    types?: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<FsFileHandle>;
}

export interface LiveCaptureState {
  displayActive: boolean;
  cameraActive: boolean;
  micActive: boolean;
  displayLabel: string;
  cameraLabel: string;
  micLabel: string;
}

interface ChannelAudioNodes {
  source?: MediaStreamAudioSourceNode;
  highPass: BiquadFilterNode;
  gain: GainNode;
  compressor: DynamicsCompressorNode;
  analyser: AnalyserNode;
  dataArray: Uint8Array<ArrayBuffer>;
}

export interface FormatSupportStatus {
  id: RecordingFormatId;
  nativeSupported: boolean;
  resolvedMime: string;
}

export interface DiskTargetInfo {
  mode: RecordingStorageMode;
  label: string;
  supportsDirectDiskPicker: boolean;
  supportsOpfs: boolean;
}

export interface StopRecordingResult {
  blob: Blob | null;
  mimeType: string;
  totalBytes: number;
  storageMode: RecordingStorageMode;
  segmentCount: number;
  savedPathHint: string;
  filename: string;
}

/**
 * Manages real browser MediaStreams (getDisplayMedia, getUserMedia),
 * broadcast-grade 48 kHz / 320 kbps Web Audio API mixing with master limiter,
 * zero-RAM 100GB+ Direct-to-Disk / OPFS sequential streaming MediaRecorder,
 * and a rolling OBS-style Replay Buffer.
 */
export class StudioMediaEngine {
  private displayStream: MediaStream | null = null;
  private cameraStream: MediaStream | null = null;
  private micStream: MediaStream | null = null;

  public displayVideo: HTMLVideoElement;
  public cameraVideo: HTMLVideoElement;

  private audioCtx: AudioContext | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private mixDest: MediaStreamAudioDestinationNode | null = null;
  private channelNodes = new Map<string, ChannelAudioNodes>();

  // Direct-to-Disk 100GB+ streaming target handles
  private selectedDirHandle: FsDirectoryHandle | null = null;
  private selectedFileHandle: FsFileHandle | null = null;

  // Active recording state
  private recorder: MediaRecorder | null = null;
  private activeStorageMode: RecordingStorageMode = 'memory';
  private activeDestinationName = 'Browser Storage';
  private activeBaseFilename = 'Kexo_Recording.webm';
  private activeFileHandle: FsFileHandle | null = null;
  private activeWritable: FsWritableStream | null = null;
  private opfsFileName: string | null = null;
  private writeChain: Promise<void> = Promise.resolve();
  private pendingQueueBytes = 0;
  private recordedChunks: Blob[] = [];
  private recordedBytes = 0;
  private currentSegmentBytes = 0;
  private segmentIndex = 1;
  private maxSegmentBytes = 0;
  private lastRateSampleTs = 0;
  private lastRateSampleBytes = 0;
  private currentWriteRateMBps = 0;
  private currentMimeType = 'video/webm';
  private activeTelemetryCb: ((t: DiskWriteTelemetry) => void) | null = null;
  private memoryOverflowTriggered = false;

  // Rolling Replay Buffer state
  private replayRecorder: MediaRecorder | null = null;
  private replayChunks: { blob: Blob; timestamp: number }[] = [];
  private replayWindowMs = 30000;
  private replayMimeType = 'video/webm';

  constructor() {
    this.displayVideo = document.createElement('video');
    this.displayVideo.muted = true;
    this.displayVideo.playsInline = true;
    this.displayVideo.autoplay = true;

    this.cameraVideo = document.createElement('video');
    this.cameraVideo.muted = true;
    this.cameraVideo.playsInline = true;
    this.cameraVideo.autoplay = true;
  }

  public getDiskTargetInfo(): DiskTargetInfo {
    const win = typeof window !== 'undefined' ? (window as WindowWithFsAccess) : null;
    const supportsDirectDiskPicker = Boolean(
      win && (typeof win.showDirectoryPicker === 'function' || typeof win.showSaveFilePicker === 'function')
    );
    const supportsOpfs = Boolean(
      typeof navigator !== 'undefined' &&
        navigator.storage &&
        typeof navigator.storage.getDirectory === 'function'
    );

    if (this.selectedDirHandle) {
      return {
        mode: 'direct-disk',
        label: `Folder: ${this.selectedDirHandle.name}`,
        supportsDirectDiskPicker,
        supportsOpfs,
      };
    }
    if (this.selectedFileHandle) {
      return {
        mode: 'direct-disk',
        label: `File: ${this.selectedFileHandle.name}`,
        supportsDirectDiskPicker,
        supportsOpfs,
      };
    }
    if (supportsOpfs) {
      return {
        mode: 'opfs',
        label: 'Auto Disk Cache (OPFS · Zero RAM)',
        supportsDirectDiskPicker,
        supportsOpfs,
      };
    }
    return {
      mode: 'memory',
      label: 'Memory Buffer (512 MB safe cap)',
      supportsDirectDiskPicker,
      supportsOpfs,
    };
  }

  public async pickRecordingDirectory(): Promise<{ ok: boolean; name?: string; error?: string }> {
    const win = typeof window !== 'undefined' ? (window as WindowWithFsAccess) : null;
    if (!win || typeof win.showDirectoryPicker !== 'function') {
      return {
        ok: false,
        error:
          'Direct Folder Picker requires Chrome, Edge, or Brave on desktop (OPFS Zero-RAM disk streaming is still active automatically).',
      };
    }
    try {
      const handle = await win.showDirectoryPicker({ mode: 'readwrite', id: 'kexo-recordings' });
      this.selectedDirHandle = handle;
      this.selectedFileHandle = null;
      return { ok: true, name: handle.name };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Folder selection cancelled.';
      return { ok: false, error: msg };
    }
  }

  public async pickOutputFile(
    suggestedName: string,
    extension: string
  ): Promise<{ ok: boolean; name?: string; error?: string }> {
    const win = typeof window !== 'undefined' ? (window as WindowWithFsAccess) : null;
    if (!win || typeof win.showSaveFilePicker !== 'function') {
      return {
        ok: false,
        error: 'Direct File Picker is unavailable in this browser.',
      };
    }
    try {
      const ext = extension.replace(/^\./, '').toLowerCase() || 'webm';
      const mime = ext === 'mp4' ? 'video/mp4' : ext === 'mkv' ? 'video/x-matroska' : 'video/webm';
      const handle = await win.showSaveFilePicker({
        suggestedName,
        types: [
          {
            description: `Kexo Video Recording (.${ext})`,
            accept: { [mime]: [`.${ext}`] },
          },
        ],
      });
      this.selectedFileHandle = handle;
      this.selectedDirHandle = null;
      return { ok: true, name: handle.name };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'File selection cancelled.';
      return { ok: false, error: msg };
    }
  }

  public clearDiskTarget() {
    this.selectedDirHandle = null;
    this.selectedFileHandle = null;
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      try {
        this.audioCtx = new Ctx({
          sampleRate: STUDIO_AUDIO_SAMPLE_RATE,
          latencyHint: 'interactive',
        });
      } catch {
        this.audioCtx = new Ctx();
      }
      // Master brickwall broadcast limiter (-1.5 dBFS) prevents loud gameplay spikes from clipping
      const limiter = this.audioCtx.createDynamicsCompressor();
      limiter.threshold.value = -1.5;
      limiter.knee.value = 3;
      limiter.ratio.value = 18;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.08;
      this.masterLimiter = limiter;

      this.mixDest = this.audioCtx.createMediaStreamDestination();
      limiter.connect(this.mixDest);
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  private attachAudioStream(channelId: string, stream: MediaStream, channel?: AudioChannel) {
    const ctx = this.ensureAudioContext();
    if (!ctx || !this.masterLimiter) return;

    const existing = this.channelNodes.get(channelId);
    if (existing?.source) {
      try {
        existing.source.disconnect();
      } catch {
        // ignore
      }
    }

    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) return;

    const audioOnly = new MediaStream(audioTracks);
    const source = ctx.createMediaStreamSource(audioOnly);

    // 80 Hz high-pass filter removes desk rumble & PC fan hum when enabled
    const highPass = ctx.createBiquadFilter();
    highPass.type = 'highpass';
    highPass.frequency.value = channel?.filters.highPassFilter ? 80 : 10;
    highPass.Q.value = 0.707;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = channel?.filters.compressor ? -20 : 0;
    compressor.knee.value = 12;
    compressor.ratio.value = channel?.filters.compressor ? 3.5 : 1;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.14;

    const gain = ctx.createGain();
    gain.gain.value = channel ? dbToGain(channel.volumeDb, channel.muted) : 0.85;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    const dataArray = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

    source.connect(highPass);
    highPass.connect(compressor);
    compressor.connect(gain);
    gain.connect(analyser);
    gain.connect(this.masterLimiter);

    this.channelNodes.set(channelId, { source, highPass, gain, compressor, analyser, dataArray });
  }

  public syncAudioChannels(channels: AudioChannel[]) {
    for (const ch of channels) {
      const nodes = this.channelNodes.get(ch.id);
      if (!nodes || !this.audioCtx) continue;
      nodes.gain.gain.setTargetAtTime(dbToGain(ch.volumeDb, ch.muted), this.audioCtx.currentTime, 0.02);
      nodes.highPass.frequency.setTargetAtTime(
        ch.filters.highPassFilter ? 80 : 10,
        this.audioCtx.currentTime,
        0.02
      );
      nodes.compressor.threshold.setTargetAtTime(
        ch.filters.compressor ? -20 : 0,
        this.audioCtx.currentTime,
        0.02
      );
      nodes.compressor.ratio.setTargetAtTime(
        ch.filters.compressor ? 3.5 : 1,
        this.audioCtx.currentTime,
        0.02
      );
    }
  }

  public getLivePeakLevel(channelId: string): number | null {
    const nodes = this.channelNodes.get(channelId);
    if (!nodes) return null;
    nodes.analyser.getByteTimeDomainData(nodes.dataArray);
    let maxDev = 0;
    for (let i = 0; i < nodes.dataArray.length; i++) {
      const dev = Math.abs(nodes.dataArray[i] - 128) / 128;
      if (dev > maxDev) maxDev = dev;
    }
    return Math.min(1, maxDev * 2.2);
  }

  public async startDisplayCapture(
    desktopChannel?: AudioChannel,
    onEnded?: () => void
  ): Promise<{ ok: boolean; label?: string; error?: string }> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      return { ok: false, error: 'Screen capture is not supported in this browser environment.' };
    }
    try {
      this.stopDisplayCapture();
      const displayOpts = {
        video: {
          frameRate: { ideal: 60, max: 60 },
          width: { ideal: 2560, max: 3840 },
          height: { ideal: 1440, max: 2160 },
        },
        audio: buildStudioAudioConstraints('desktop'),
        surfaceSwitching: 'exclude',
        selfBrowserSurface: 'exclude',
        preferCurrentTab: false,
      } as DisplayMediaStreamOptions;

      const stream = await navigator.mediaDevices.getDisplayMedia(displayOpts);
      this.displayStream = stream;
      this.displayVideo.srcObject = stream;
      await this.displayVideo.play().catch(() => {});

      if (stream.getAudioTracks().length > 0) {
        this.attachAudioStream('ch-desktop', stream, desktopChannel);
      }

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          this.stopDisplayCapture();
          onEnded?.();
        };
      }
      return { ok: true, label: videoTrack?.label || 'Live Display' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Screen capture permission denied.';
      return { ok: false, error: msg };
    }
  }

  public stopDisplayCapture() {
    if (this.displayStream) {
      this.displayStream.getTracks().forEach((t) => t.stop());
      this.displayStream = null;
      this.displayVideo.srcObject = null;
    }
  }

  public async startCameraCapture(): Promise<{ ok: boolean; label?: string; error?: string }> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return { ok: false, error: 'Camera capture is unavailable in this browser.' };
    }
    try {
      this.stopCameraCapture();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
        audio: false,
      });
      this.cameraStream = stream;
      this.cameraVideo.srcObject = stream;
      await this.cameraVideo.play().catch(() => {});
      const label = stream.getVideoTracks()[0]?.label || 'Studio Webcam';
      return { ok: true, label };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Camera access denied or no camera found.';
      return { ok: false, error: msg };
    }
  }

  public stopCameraCapture() {
    if (this.cameraStream) {
      this.cameraStream.getTracks().forEach((t) => t.stop());
      this.cameraStream = null;
      this.cameraVideo.srcObject = null;
    }
  }

  public async startMicCapture(micChannel?: AudioChannel): Promise<{ ok: boolean; label?: string; error?: string }> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return { ok: false, error: 'Microphone capture is unavailable in this browser.' };
    }
    try {
      this.stopMicCapture();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: buildStudioAudioConstraints('mic', micChannel?.filters.noiseSuppression ?? true),
        video: false,
      });
      this.micStream = stream;
      this.attachAudioStream('ch-mic', stream, micChannel);
      const label = stream.getAudioTracks()[0]?.label || 'Default Microphone';
      return { ok: true, label };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Microphone access denied or unavailable.';
      return { ok: false, error: msg };
    }
  }

  public stopMicCapture() {
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
  }

  public isDisplayLive(): boolean {
    return Boolean(
      this.displayStream &&
        this.displayVideo.readyState >= 2 &&
        this.displayStream.getVideoTracks().some((t) => t.readyState === 'live')
    );
  }

  public isCameraLive(): boolean {
    return Boolean(
      this.cameraStream &&
        this.cameraVideo.readyState >= 2 &&
        this.cameraStream.getVideoTracks().some((t) => t.readyState === 'live')
    );
  }

  public getMixedAudioStream(): MediaStream | null {
    if (this.mixDest && this.mixDest.stream.getAudioTracks().length > 0) {
      return this.mixDest.stream;
    }
    return null;
  }

  public getSupportedFormatStatuses(): FormatSupportStatus[] {
    if (typeof MediaRecorder === 'undefined') {
      return RECORDING_FORMATS.map((f) => ({
        id: f.id,
        nativeSupported: false,
        resolvedMime: 'video/webm',
      }));
    }
    return RECORDING_FORMATS.map((f) => {
      const primary = f.mimeCandidates[0];
      const nativeSupported = MediaRecorder.isTypeSupported(primary);
      const resolved = f.mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';
      return {
        id: f.id,
        nativeSupported,
        resolvedMime: resolved,
      };
    });
  }

  private resolveSupportedMimeType(formatId: RecordingFormatId): string {
    if (typeof MediaRecorder === 'undefined') return 'video/webm';
    const spec = getFormatSpec(formatId);
    const candidates = [
      ...spec.mimeCandidates,
      'video/webm;codecs=vp8,opus',
      'video/webm;codecs=vp8',
      'video/webm',
      'video/mp4',
    ];
    for (const mime of candidates) {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    }
    return '';
  }

  private buildCompositeStream(canvas: HTMLCanvasElement, fps: number): MediaStream {
    const captureFps = Math.min(60, Math.max(24, fps));
    const videoStream = canvas.captureStream(captureFps);
    const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
    if (this.mixDest && this.mixDest.stream.getAudioTracks().length > 0) {
      tracks.push(...this.mixDest.stream.getAudioTracks());
    }
    return new MediaStream(tracks);
  }

  private emitTelemetry() {
    if (!this.activeTelemetryCb) return;
    const now = performance.now();
    if (now - this.lastRateSampleTs >= 1000) {
      const deltaBytes = this.recordedBytes - this.lastRateSampleBytes;
      const deltaSec = Math.max(0.1, (now - this.lastRateSampleTs) / 1000);
      this.currentWriteRateMBps = Number((deltaBytes / (1024 * 1024) / deltaSec).toFixed(2));
      this.lastRateSampleTs = now;
      this.lastRateSampleBytes = this.recordedBytes;
    }

    const { health, healthNote } = evaluateDiskWriteHealth({
      storageMode: this.activeStorageMode,
      pendingQueueBytes: this.pendingQueueBytes,
      totalBytesWritten: this.recordedBytes,
      writeRateMBps: this.currentWriteRateMBps,
    });

    this.activeTelemetryCb({
      storageMode: this.activeStorageMode,
      destinationName: this.activeDestinationName,
      totalBytesWritten: this.recordedBytes,
      currentSegmentBytes: this.currentSegmentBytes,
      segmentIndex: this.segmentIndex,
      pendingQueueBytes: this.pendingQueueBytes,
      writeRateMBps: this.currentWriteRateMBps,
      health,
      healthNote,
    });
  }

  private async openDiskWritableForSession(baseFilename: string): Promise<void> {
    this.activeFileHandle = null;
    this.activeWritable = null;
    this.opfsFileName = null;

    // Tier 1a: User-selected local disk folder (supports unlimited >100 GB + multi-segment parts)
    if (this.selectedDirHandle) {
      const partName = buildSegmentFilename(baseFilename, this.segmentIndex);
      const fh = await this.selectedDirHandle.getFileHandle(partName, { create: true });
      const writable = await fh.createWritable();
      this.activeFileHandle = fh;
      this.activeWritable = writable;
      this.activeStorageMode = 'direct-disk';
      this.activeDestinationName = `${this.selectedDirHandle.name}/${partName}`;
      return;
    }

    // Tier 1b: User-selected single local disk file handle (supports unlimited >100 GB single file)
    if (this.selectedFileHandle) {
      const writable = await this.selectedFileHandle.createWritable();
      this.activeFileHandle = this.selectedFileHandle;
      this.activeWritable = writable;
      this.activeStorageMode = 'direct-disk';
      this.activeDestinationName = this.selectedFileHandle.name;
      return;
    }

    // Tier 2: Origin Private File System (OPFS) zero-RAM disk cache
    if (
      typeof navigator !== 'undefined' &&
      navigator.storage &&
      typeof navigator.storage.getDirectory === 'function'
    ) {
      try {
        const root = (await navigator.storage.getDirectory()) as unknown as FsDirectoryHandle;
        const safeName = `kexo_live_${Date.now().toString(36)}_${baseFilename.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const fh = await root.getFileHandle(safeName, { create: true });
        if (typeof fh.createWritable === 'function') {
          const writable = await fh.createWritable();
          this.activeFileHandle = fh;
          this.activeWritable = writable;
          this.opfsFileName = safeName;
          this.activeStorageMode = 'opfs';
          this.activeDestinationName = 'OPFS Zero-RAM Disk';
          return;
        }
      } catch {
        // Fall through cleanly to memory fallback
      }
    }

    // Tier 3: Safe Memory Fallback (guarded at 512 MB cap)
    this.activeStorageMode = 'memory';
    this.activeDestinationName = 'RAM Buffer (512 MB cap)';
  }

  private async rotateDirectorySegmentIfNeeded(): Promise<void> {
    if (
      this.maxSegmentBytes <= 0 ||
      this.currentSegmentBytes < this.maxSegmentBytes ||
      !this.selectedDirHandle ||
      !this.activeWritable
    ) {
      return;
    }
    // Close finished segment cleanly on disk & open next sequential part
    try {
      await this.activeWritable.close();
    } catch {
      // ignore close error
    }
    this.segmentIndex += 1;
    this.currentSegmentBytes = 0;
    const nextName = buildSegmentFilename(this.activeBaseFilename, this.segmentIndex);
    const nextHandle = await this.selectedDirHandle.getFileHandle(nextName, { create: true });
    this.activeFileHandle = nextHandle;
    this.activeWritable = await nextHandle.createWritable();
    this.activeDestinationName = `${this.selectedDirHandle.name}/${nextName}`;
  }

  /**
   * Starts a 100GB+-capable zero-RAM sequential disk streaming recording.
   */
  public async startRecording(
    canvas: HTMLCanvasElement,
    settings: StudioSettings,
    callbacks?: {
      onBytesRecorded?: (bytes: number) => void;
      onTelemetry?: (telemetry: DiskWriteTelemetry) => void;
      onMemorySafetyLimit?: () => void;
    }
  ): Promise<{
    ok: boolean;
    mimeType?: string;
    storageMode?: RecordingStorageMode;
    destinationName?: string;
    filename?: string;
    error?: string;
  }> {
    if (typeof MediaRecorder === 'undefined') {
      return { ok: false, error: 'MediaRecorder API is not supported in this browser.' };
    }
    try {
      const fmt = getFormatSpec(settings.format);
      const named = buildRecordingFilename(
        settings.activeGameName.trim() || 'Gameplay',
        new Date(),
        fmt.extension
      );

      const stream = this.buildCompositeStream(canvas, settings.fps);
      const mimeType = this.resolveSupportedMimeType(settings.format);
      this.currentMimeType = mimeType || 'video/webm';
      this.activeBaseFilename = named.filename;
      this.recordedChunks = [];
      this.recordedBytes = 0;
      this.currentSegmentBytes = 0;
      this.segmentIndex = 1;
      this.pendingQueueBytes = 0;
      this.writeChain = Promise.resolve();
      this.lastRateSampleTs = performance.now();
      this.lastRateSampleBytes = 0;
      this.currentWriteRateMBps = 0;
      this.memoryOverflowTriggered = false;
      this.activeTelemetryCb = callbacks?.onTelemetry ?? null;

      const segSpec = getSegmentStrategy(settings.diskSegmentStrategy);
      this.maxSegmentBytes = segSpec.maxSegmentBytes;

      await this.openDiskWritableForSession(named.filename);

      const effBitrateKbps = computeEffectiveBitrateKbps(
        settings.videoBitrateKbps,
        settings.format,
        settings.storagePreset
      );
      const capacity = calculateMarathonCapacity({
        baseBitrateKbps: settings.videoBitrateKbps,
        formatId: settings.format,
        preset: settings.storagePreset,
        audioBitrateKbps: STUDIO_AUDIO_BITRATE_BPS / 1000,
      });

      const options: MediaRecorderOptions = {
        videoBitsPerSecond: Math.min(effBitrateKbps, 80000) * 1000,
        audioBitsPerSecond: STUDIO_AUDIO_BITRATE_BPS,
      };
      if (mimeType) {
        options.mimeType = mimeType;
      }

      const recorder = new MediaRecorder(stream, options);
      recorder.ondataavailable = (ev) => {
        const chunk = ev.data;
        if (!chunk || chunk.size <= 0) return;

        if (this.activeWritable) {
          this.pendingQueueBytes += chunk.size;
          this.writeChain = this.writeChain
            .then(async () => {
              if (!this.activeWritable) return;
              await this.activeWritable.write(chunk);
              this.pendingQueueBytes = Math.max(0, this.pendingQueueBytes - chunk.size);
              this.recordedBytes += chunk.size;
              this.currentSegmentBytes += chunk.size;
              await this.rotateDirectorySegmentIfNeeded();
              callbacks?.onBytesRecorded?.(this.recordedBytes);
              this.emitTelemetry();
            })
            .catch(() => {
              this.pendingQueueBytes = Math.max(0, this.pendingQueueBytes - chunk.size);
            });
        } else {
          // Memory fallback with strict 512 MB OOM guard
          this.recordedChunks.push(chunk);
          this.recordedBytes += chunk.size;
          this.currentSegmentBytes += chunk.size;
          callbacks?.onBytesRecorded?.(this.recordedBytes);
          this.emitTelemetry();
          if (
            this.recordedBytes >= MEMORY_FALLBACK_MAX_BYTES &&
            !this.memoryOverflowTriggered
          ) {
            this.memoryOverflowTriggered = true;
            callbacks?.onMemorySafetyLimit?.();
          }
        }
      };

      recorder.start(capacity.recommendedTimesliceMs);
      this.recorder = recorder;
      this.emitTelemetry();

      return {
        ok: true,
        mimeType: this.currentMimeType,
        storageMode: this.activeStorageMode,
        destinationName: this.activeDestinationName,
        filename: named.filename,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start disk-streaming recorder.';
      return { ok: false, error: msg };
    }
  }

  public pauseRecording() {
    if (this.recorder && this.recorder.state === 'recording') {
      this.recorder.pause();
    }
  }

  public resumeRecording() {
    if (this.recorder && this.recorder.state === 'paused') {
      this.recorder.resume();
    }
  }

  public async stopRecording(): Promise<StopRecordingResult | null> {
    const recorder = this.recorder;
    if (!recorder) return null;

    await new Promise<void>((resolve) => {
      if (recorder.state === 'inactive') {
        resolve();
        return;
      }
      recorder.onstop = () => resolve();
      try {
        recorder.requestData();
      } catch {
        // ignore if unsupported
      }
      recorder.stop();
    });

    // Wait for every queued chunk to finish flushing sequentially to disk
    try {
      await this.writeChain;
    } catch {
      // ignore flush error
    }

    const mimeType = this.currentMimeType || 'video/webm';
    const storageMode = this.activeStorageMode;
    const segmentCount = this.segmentIndex;
    const savedPathHint = this.activeDestinationName;
    const filename = this.activeBaseFilename;
    const totalBytes = this.recordedBytes;

    let resultBlob: Blob | null = null;
    if (this.activeWritable) {
      try {
        await this.activeWritable.close();
      } catch {
        // ignore close error
      }
      // For OPFS & Direct-Disk, getFile() returns a disk-backed File reference with ZERO RAM duplication!
      if (this.activeFileHandle) {
        try {
          resultBlob = await this.activeFileHandle.getFile();
        } catch {
          resultBlob = null;
        }
      }
    } else if (this.recordedChunks.length > 0) {
      resultBlob = new Blob(this.recordedChunks, { type: mimeType });
    }

    this.activeWritable = null;
    this.activeFileHandle = null;
    this.recordedChunks = [];
    this.recordedBytes = 0;
    this.currentSegmentBytes = 0;
    this.pendingQueueBytes = 0;
    this.recorder = null;
    this.activeTelemetryCb = null;

    return {
      blob: resultBlob,
      mimeType,
      totalBytes: resultBlob ? Math.max(totalBytes, resultBlob.size) : totalBytes,
      storageMode,
      segmentCount,
      savedPathHint,
      filename,
    };
  }

  public startReplayBuffer(canvas: HTMLCanvasElement, settings: StudioSettings): boolean {
    if (typeof MediaRecorder === 'undefined') return false;
    this.stopReplayBuffer();
    try {
      const stream = this.buildCompositeStream(canvas, Math.min(30, settings.fps));
      const mimeType = this.resolveSupportedMimeType(settings.format);
      this.replayMimeType = mimeType || 'video/webm';
      this.replayWindowMs = settings.replayBufferSeconds * 1000;
      this.replayChunks = [];

      const options: MediaRecorderOptions = {
        videoBitsPerSecond: Math.min(settings.videoBitrateKbps, 6000) * 1000,
        audioBitsPerSecond: STUDIO_AUDIO_BITRATE_BPS,
      };
      if (mimeType) options.mimeType = mimeType;

      const rec = new MediaRecorder(stream, options);
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          const now = Date.now();
          this.replayChunks.push({ blob: ev.data, timestamp: now });
          while (
            this.replayChunks.length > 2 &&
            now - this.replayChunks[1].timestamp > this.replayWindowMs
          ) {
            this.replayChunks.splice(1, 1);
          }
        }
      };
      rec.start(1000);
      this.replayRecorder = rec;
      return true;
    } catch {
      return false;
    }
  }

  public stopReplayBuffer() {
    if (this.replayRecorder) {
      if (this.replayRecorder.state !== 'inactive') {
        try {
          this.replayRecorder.stop();
        } catch {
          // ignore
        }
      }
      this.replayRecorder = null;
    }
    this.replayChunks = [];
  }

  public saveReplayClip(): { blob: Blob; mimeType: string; durationSec: number } | null {
    if (this.replayChunks.length === 0) return null;
    const blobs = this.replayChunks.map((c) => c.blob);
    const firstTs = this.replayChunks[0].timestamp;
    const lastTs = this.replayChunks[this.replayChunks.length - 1].timestamp;
    const durationSec = Math.max(1, Math.round((lastTs - firstTs) / 1000));
    return {
      blob: new Blob(blobs, { type: this.replayMimeType }),
      mimeType: this.replayMimeType,
      durationSec,
    };
  }

  public captureCanvasSnapshot(canvas: HTMLCanvasElement): Promise<{ blob: Blob; dataUrl: string } | null> {
    return new Promise((resolve) => {
      const dataUrl = canvas.toDataURL('image/png');
      canvas.toBlob((blob) => {
        if (!blob) {
          resolve(null);
          return;
        }
        resolve({ blob, dataUrl });
      }, 'image/png');
    });
  }

  public dispose() {
    this.stopDisplayCapture();
    this.stopCameraCapture();
    this.stopMicCapture();
    this.stopReplayBuffer();
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.recorder.stop();
      } catch {
        // ignore
      }
    }
    if (this.activeWritable) {
      this.activeWritable.close().catch(() => {});
      this.activeWritable = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }
}
