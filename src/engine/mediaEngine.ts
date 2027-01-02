import { AudioChannel, RecordingFormatId, SoundboardPad, StudioSettings, VocalChainConfig } from '../types/studio';
import { buildIsolatedMicTrackFilename, computeDuckingGainLinear } from '../utils/audioSmart';
import {
  buildIsolatedGameTrackFilename,
  computeMicNoiseGateGain,
} from '../utils/broadcastEnginePro';
import { resolveVocalChainConfig } from '../utils/ultimateSuite';
import { computeClipDrawPlan } from '../utils/clipTrimmer';
import {
  buildStudioAudioConstraints,
  computeProgramBackingSize,
  detectSoftwareCanvasRenderer,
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
  getFormatSpec,
  RECORDING_FORMATS,
  resolveOutputResolution,
} from '../utils/gameDetection';
import {
  loadPersistedNativeDirPath,
  loadPersistedWebDirHandle,
  savePersistedNativeDirPath,
  savePersistedWebDirHandle,
} from '../utils/diskHandleStore';
import { formatRecoveredOpfsName, RecoverableOpfsRecording } from '../utils/marathonSafety';
import {
  buildHardenedMediaRecorderFallback,
  buildNativeRecordingPlaybackUrl,
  computeProVideoBitrateBps,
} from '../utils/recordingPipeline';
import { dbToGain } from '../utils/studioLogic';
import { clampSyncOffsetMs } from '../utils/sessionReport';
import {
  buildRawDesktopAudioConstraints,
  shouldBypassWebAudioForGameTrack,
} from '../utils/captureStability';
import { PositionalDiskSink, WebCodecsEncodingMetrics, WebCodecsProRecorder } from './webCodecsRecorder';

const ACTIVE_OPFS_MARKER_KEY = 'kexo_active_opfs_recording_v1';

type FsWriteChunkData = Blob | ArrayBufferView | ArrayBuffer | string;

interface FsWriteParams {
  type: 'write';
  position?: number;
  data: FsWriteChunkData;
}

function isFsWriteParams(v: FsWriteChunkData | FsWriteParams): v is FsWriteParams {
  return typeof v === 'object' && v !== null && 'type' in v && v.type === 'write' && 'data' in v;
}

// Minimal TypeScript declarations for File System Access API (Chrome/Edge/Brave/Opera)
interface FsWritableStream {
  write(data: FsWriteChunkData | FsWriteParams): Promise<void>;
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
  entries?: () => AsyncIterableIterator<[string, FsFileHandle & { kind?: string }]>;
  queryPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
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
  delay: DelayNode;
  gain: GainNode;
  compressor: DynamicsCompressorNode;
  monitorGain: GainNode;
  vodSendGain?: GainNode;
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
  nativeFilePath?: string;
  playbackUrl?: string;
  encoderLabel?: string;
  micTrackBlob?: Blob | null;
  micTrackFilename?: string;
  gameTrackBlob?: Blob | null;
  gameTrackFilename?: string;
  verticalBlob?: Blob | null;
  verticalFilename?: string;
  verticalMimeType?: string;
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
  private secondaryCameraStream: MediaStream | null = null;
  private guestStream: MediaStream | null = null;
  private micStream: MediaStream | null = null;

  public displayVideo: HTMLVideoElement;
  public cameraVideo: HTMLVideoElement;
  public secondaryCameraVideo: HTMLVideoElement;
  public guestVideo: HTMLVideoElement;

  private audioCtx: AudioContext | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private vodSafeLimiter: DynamicsCompressorNode | null = null;
  private mixDest: MediaStreamAudioDestinationNode | null = null;
  private vodSafeMixDest: MediaStreamAudioDestinationNode | null = null;
  private micOnlyDest: MediaStreamAudioDestinationNode | null = null;
  private gameOnlyDest: MediaStreamAudioDestinationNode | null = null;
  private desktopDuckingGain: GainNode | null = null;
  private desktopVodSendGain: GainNode | null = null;
  private micNoiseGateGain: GainNode | null = null;
  private micVodSendGain: GainNode | null = null;
  private micNoiseGateEnabled = true;
  private micNoiseGateThresholdLinear = Math.pow(10, -44 / 20);
  private micNoiseGateOpen = true;
  private vocalHighPass: BiquadFilterNode | null = null;
  private vocalEqLow: BiquadFilterNode | null = null;
  private vocalEqMid: BiquadFilterNode | null = null;
  private vocalEqHigh: BiquadFilterNode | null = null;
  private vocalDeEsser: BiquadFilterNode | null = null;
  private vocalLimiter: DynamicsCompressorNode | null = null;
  private activeVocalChain: VocalChainConfig = resolveVocalChainConfig('broadcast');
  private duckingTimer: number | null = null;
  private duckingEnabled = true;
  private duckingAmountDb = -9;
  private micMutedForDucking = false;
  private channelNodes = new Map<string, ChannelAudioNodes>();

  // Direct-to-Disk 100GB+ streaming target handles (persisted across restarts!)
  private selectedDirHandle: FsDirectoryHandle | null = null;
  private selectedFileHandle: FsFileHandle | null = null;
  private nativeDiskDirPath: string | null = loadPersistedNativeDirPath();
  private nativeDiskStreamId: string | null = null;
  private nativeDiskFilePath: string | null = null;

  // Active recording state
  private recorder: MediaRecorder | null = null;
  private webCodecsRecorder: WebCodecsProRecorder | null = null;
  private displayFrameTimestamps: number[] = [];
  private displayRvfcHandle: number | null = null;
  private lastPlaybackQualitySample: { frames: number; tsMs: number; fps: number } | null = null;
  private activeDirectPassthrough = false;
  private activeRawGameAudioBypass = false;
  private lastDesktopChannelState: AudioChannel | null = null;
  private activeEncoderLabel = 'H.264 GPU';
  private activePositionalSink: PositionalDiskSink | null = null;
  private micSplitRecorder: MediaRecorder | null = null;
  private micSplitChunks: Blob[] = [];
  private micSplitNativeStreamId: string | null = null;
  private micSplitWriteChain: Promise<void> = Promise.resolve();
  private gameSplitRecorder: MediaRecorder | null = null;
  private gameSplitChunks: Blob[] = [];
  private gameSplitNativeStreamId: string | null = null;
  private gameSplitWriteChain: Promise<void> = Promise.resolve();
  // Simultaneous Dual-Canvas 9:16 vertical recorder state
  private verticalRecorder: MediaRecorder | null = null;
  private verticalChunks: Blob[] = [];
  private verticalNativeStreamId: string | null = null;
  private verticalWriteChain: Promise<void> = Promise.resolve();
  private verticalRafId: number | null = null;
  private verticalMimeType = 'video/webm';
  private soundBufferCache = new Map<string, AudioBuffer>();
  private activeStorageMode: RecordingStorageMode = 'memory';
  private activeDestinationName = 'Browser Storage';
  private activeBaseFilename = 'Kexo_Recording.mp4';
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
  private currentMimeType = 'video/mp4';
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

    this.secondaryCameraVideo = document.createElement('video');
    this.secondaryCameraVideo.muted = true;
    this.secondaryCameraVideo.playsInline = true;
    this.secondaryCameraVideo.autoplay = true;

    this.guestVideo = document.createElement('video');
    this.guestVideo.muted = true;
    this.guestVideo.playsInline = true;
    this.guestVideo.autoplay = true;
  }

  public getDiskTargetInfo(): DiskTargetInfo {
    const win = typeof window !== 'undefined' ? (window as WindowWithFsAccess) : null;
    const hasNativeFs = Boolean(typeof window !== 'undefined' && window.kexoDesktop?.isNativeDesktop);
    const supportsDirectDiskPicker = Boolean(
      hasNativeFs ||
        (win &&
          (typeof win.showDirectoryPicker === 'function' ||
            typeof win.showSaveFilePicker === 'function'))
    );
    const supportsOpfs = Boolean(
      typeof navigator !== 'undefined' &&
        navigator.storage &&
        typeof navigator.storage.getDirectory === 'function'
    );

    if (this.nativeDiskDirPath) {
      return {
        mode: 'direct-disk',
        label: `Native Folder: ${this.nativeDiskDirPath}`,
        supportsDirectDiskPicker,
        supportsOpfs,
      };
    }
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
    if (hasNativeFs) {
      return {
        mode: 'direct-disk',
        label: 'Native Disk (Videos/Kexo Recordings)',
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

  public async hydratePersistedDiskTarget(): Promise<DiskTargetInfo> {
    if (!this.nativeDiskDirPath) {
      const savedNative = loadPersistedNativeDirPath();
      if (savedNative) {
        this.nativeDiskDirPath = savedNative;
      }
    }
    if (!this.selectedDirHandle && !(typeof window !== 'undefined' && window.kexoDesktop?.isNativeDesktop)) {
      const handle = await loadPersistedWebDirHandle<FsDirectoryHandle>();
      if (handle) {
        try {
          const perm = typeof handle.queryPermission === 'function'
            ? await handle.queryPermission({ mode: 'readwrite' })
            : 'granted';
          if (perm === 'granted' || perm === 'prompt') {
            this.selectedDirHandle = handle;
          }
        } catch {
          // ignore stale handle
        }
      }
    }
    return this.getDiskTargetInfo();
  }

  public getNativeDiskDirectoryPath(): string | null {
    return this.nativeDiskDirPath;
  }

  public setNativeDiskDirectoryPath(dirPath: string | null | undefined) {
    const clean = dirPath && dirPath.trim().length > 0 ? dirPath.trim() : null;
    this.nativeDiskDirPath = clean;
    savePersistedNativeDirPath(clean);
  }

  public getActiveEncodedFps(): number {
    if (this.webCodecsRecorder) {
      return this.webCodecsRecorder.getCurrentEncodedFps();
    }
    return 0;
  }

  public getActiveDroppedFrames(): number {
    if (this.webCodecsRecorder) {
      return this.webCodecsRecorder.getDroppedFrames();
    }
    return 0;
  }

  public getActiveWebCodecsMetrics(): WebCodecsEncodingMetrics | null {
    if (this.webCodecsRecorder) {
      return this.webCodecsRecorder.getEncodingMetrics();
    }
    return null;
  }

  public isUsingDirectPassthrough(): boolean {
    return this.activeDirectPassthrough;
  }

  public isUsingRawGameAudioBypass(): boolean {
    return this.activeRawGameAudioBypass;
  }

  public async pickRecordingDirectory(): Promise<{ ok: boolean; name?: string; error?: string }> {
    if (typeof window !== 'undefined' && window.kexoDesktop?.pickRecordingFolder) {
      const picked = await window.kexoDesktop.pickRecordingFolder();
      if (picked?.ok && picked.path) {
        this.nativeDiskDirPath = picked.path;
        savePersistedNativeDirPath(picked.path);
        this.selectedDirHandle = null;
        this.selectedFileHandle = null;
        return { ok: true, name: picked.path };
      }
      return { ok: false, error: 'Folder selection cancelled.' };
    }
    const win = typeof window !== 'undefined' ? (window as WindowWithFsAccess) : null;
    if (!win || typeof win.showDirectoryPicker !== 'function') {
      return {
        ok: false,
        error:
          'Direct Folder Picker requires Chrome, Edge, Brave, or the Native Kexo Desktop App (OPFS Zero-RAM disk streaming is still active automatically).',
      };
    }
    try {
      const handle = await win.showDirectoryPicker({ mode: 'readwrite', id: 'kexo-recordings' });
      this.selectedDirHandle = handle;
      this.selectedFileHandle = null;
      this.nativeDiskDirPath = null;
      await savePersistedWebDirHandle(handle);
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
      const ext = extension.replace(/^\./, '').toLowerCase() || 'mp4';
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
    this.nativeDiskDirPath = null;
    savePersistedNativeDirPath(null);
    void savePersistedWebDirHandle(null);
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      try {
        // Use 'playback' latencyHint so Windows WASAPI gives generous glitch-free buffers under heavy DX12 game load!
        // ('interactive' forces tiny 128-sample buffers that crackle and underrun while gaming.)
        this.audioCtx = new Ctx({
          sampleRate: STUDIO_AUDIO_SAMPLE_RATE,
          latencyHint: 'playback',
        });
      } catch {
        this.audioCtx = new Ctx({ latencyHint: 'playback' });
      }
      // Transparent true-peak safety ceiling (-0.3 dBFS): preserves full native game dynamics without pumping
      const limiter = this.audioCtx.createDynamicsCompressor();
      limiter.threshold.value = -0.3;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.001;
      limiter.release.value = 0.05;
      this.masterLimiter = limiter;

      // Secondary VOD-Safe limiter (isolates Twitch/YouTube VOD mix from copyrighted ch-media music!)
      const vodLimiter = this.audioCtx.createDynamicsCompressor();
      vodLimiter.threshold.value = -0.3;
      vodLimiter.knee.value = 0;
      vodLimiter.ratio.value = 20;
      vodLimiter.attack.value = 0.001;
      vodLimiter.release.value = 0.05;
      this.vodSafeLimiter = vodLimiter;

      this.mixDest = this.audioCtx.createMediaStreamDestination();
      this.vodSafeMixDest = this.audioCtx.createMediaStreamDestination();
      this.micOnlyDest = this.audioCtx.createMediaStreamDestination();
      this.gameOnlyDest = this.audioCtx.createMediaStreamDestination();

      this.desktopDuckingGain = this.audioCtx.createGain();
      this.desktopDuckingGain.gain.value = 1.0;
      this.desktopDuckingGain.connect(limiter);
      this.desktopVodSendGain = this.audioCtx.createGain();
      this.desktopVodSendGain.gain.value = 1.0;
      this.desktopDuckingGain.connect(this.desktopVodSendGain);
      this.desktopVodSendGain.connect(vodLimiter);

      this.micNoiseGateGain = this.audioCtx.createGain();
      this.micNoiseGateGain.gain.value = 1.0;

      // Pro Broadcast Vocal Chain: High-Pass -> 3-Band EQ -> De-Esser -> Brickwall Vocal Limiter
      const vHpf = this.audioCtx.createBiquadFilter();
      vHpf.type = 'highpass';
      vHpf.Q.value = 0.707;

      const vLow = this.audioCtx.createBiquadFilter();
      vLow.type = 'lowshelf';
      vLow.frequency.value = 120;

      const vMid = this.audioCtx.createBiquadFilter();
      vMid.type = 'peaking';
      vMid.frequency.value = 2500;
      vMid.Q.value = 1.1;

      const vHigh = this.audioCtx.createBiquadFilter();
      vHigh.type = 'highshelf';
      vHigh.frequency.value = 8000;

      const vDeEss = this.audioCtx.createBiquadFilter();
      vDeEss.type = 'peaking';
      vDeEss.frequency.value = 6500;
      vDeEss.Q.value = 3.2;

      const vLim = this.audioCtx.createDynamicsCompressor();
      vLim.knee.value = 2;
      vLim.ratio.value = 20;
      vLim.attack.value = 0.0015;
      vLim.release.value = 0.065;

      this.vocalHighPass = vHpf;
      this.vocalEqLow = vLow;
      this.vocalEqMid = vMid;
      this.vocalEqHigh = vHigh;
      this.vocalDeEsser = vDeEss;
      this.vocalLimiter = vLim;

      this.micNoiseGateGain.connect(vHpf);
      vHpf.connect(vLow);
      vLow.connect(vMid);
      vMid.connect(vHigh);
      vHigh.connect(vDeEss);
      vDeEss.connect(vLim);
      vLim.connect(limiter);
      this.micVodSendGain = this.audioCtx.createGain();
      this.micVodSendGain.gain.value = 1.0;
      vLim.connect(this.micVodSendGain);
      this.micVodSendGain.connect(vodLimiter);
      vLim.connect(this.micOnlyDest);

      this.applyVocalChainToNodes();

      limiter.connect(this.mixDest);
      vodLimiter.connect(this.vodSafeMixDest);

      // Keep the MediaStreamAudioDestinationNode clock ticking continuously even during silence
      // so WebCodecs AudioEncoder & mp4-muxer never starve or stall on quiet game menus.
      try {
        const keepAlive = this.audioCtx.createConstantSource();
        keepAlive.offset.value = 0;
        const silentGain = this.audioCtx.createGain();
        silentGain.gain.value = 0;
        keepAlive.connect(silentGain);
        silentGain.connect(limiter);
        keepAlive.start();
      } catch {
        // ignore if unsupported
      }

      this.startDuckingMonitor();
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  public async resumeAudioContext(): Promise<AudioContext | null> {
    const ctx = this.ensureAudioContext();
    if (!ctx) return null;
    if (ctx.state === 'suspended') {
      try {
        // Never allow AudioContext.resume() to block recording startup when triggered via F9 / global hotkeys without userActivation
        await Promise.race([
          ctx.resume().catch(() => {}),
          new Promise<void>((resolve) => setTimeout(resolve, 450)),
        ]);
      } catch {
        // ignore autoplay restriction
      }
    }
    return ctx;
  }

  private startDuckingMonitor() {
    if (typeof window === 'undefined' || this.duckingTimer !== null) return;
    this.duckingTimer = window.setInterval(() => {
      if (!this.audioCtx) return;
      const micPeak = this.getLivePeakLevel('ch-mic') ?? 0;

      // 1. Auto-Ducking for Desktop/Game Audio while speaking
      if (this.desktopDuckingGain) {
        const targetGain = computeDuckingGainLinear({
          micPeak,
          enabled: this.duckingEnabled,
          duckAmountDb: this.duckingAmountDb,
          micMuted: this.micMutedForDucking,
        });
        const currentGain = this.desktopDuckingGain.gain.value;
        const timeConst = targetGain < currentGain ? 0.045 : 0.28;
        this.desktopDuckingGain.gain.setTargetAtTime(targetGain, this.audioCtx.currentTime, timeConst);
      }

      // 2. Smooth Real-Time Mic Noise Gate (suppresses mechanical keyboard clicks & PC fan noise)
      if (this.micNoiseGateGain) {
        const gateRes = computeMicNoiseGateGain({
          micPeakLinear: micPeak,
          thresholdLinear: this.micNoiseGateThresholdLinear,
          enabled: this.micNoiseGateEnabled && !this.micMutedForDucking,
          isGateOpen: this.micNoiseGateOpen,
        });
        this.micNoiseGateOpen = gateRes.nextGateOpen;
        const curGate = this.micNoiseGateGain.gain.value;
        const gateTimeConst = gateRes.gain > curGate ? 0.012 : 0.14;
        this.micNoiseGateGain.gain.setTargetAtTime(gateRes.gain, this.audioCtx.currentTime, gateTimeConst);
      }
    }, 35);
  }

  public configureAudioDucking(enabled: boolean, amountDb: number) {
    this.duckingEnabled = enabled;
    this.duckingAmountDb = amountDb;
    if (!enabled && this.audioCtx && this.desktopDuckingGain) {
      this.desktopDuckingGain.gain.setTargetAtTime(1.0, this.audioCtx.currentTime, 0.08);
    }
  }

  public configureMicNoiseGate(enabled: boolean, thresholdDb: number) {
    this.micNoiseGateEnabled = enabled;
    const clampedDb = Math.max(-70, Math.min(-15, Number(thresholdDb) || -44));
    this.micNoiseGateThresholdLinear = Math.pow(10, clampedDb / 20);
    if (!enabled && this.audioCtx && this.micNoiseGateGain) {
      this.micNoiseGateOpen = true;
      this.micNoiseGateGain.gain.setTargetAtTime(1.0, this.audioCtx.currentTime, 0.03);
    }
  }

  public configureVocalChain(config: Partial<VocalChainConfig>) {
    this.activeVocalChain = resolveVocalChainConfig(config);
    this.applyVocalChainToNodes();
  }

  private applyVocalChainToNodes() {
    if (!this.audioCtx) return;
    const now = this.audioCtx.currentTime;
    const cfg = this.activeVocalChain;
    const isBypass = cfg.preset === 'off';
    if (this.vocalHighPass) {
      this.vocalHighPass.frequency.setTargetAtTime(isBypass ? 10 : cfg.highPassHz, now, 0.02);
    }
    if (this.vocalEqLow) {
      this.vocalEqLow.gain.setTargetAtTime(isBypass ? 0 : cfg.eqLowGainDb, now, 0.02);
    }
    if (this.vocalEqMid) {
      this.vocalEqMid.gain.setTargetAtTime(isBypass ? 0 : cfg.eqMidGainDb, now, 0.02);
    }
    if (this.vocalEqHigh) {
      this.vocalEqHigh.gain.setTargetAtTime(isBypass ? 0 : cfg.eqHighGainDb, now, 0.02);
    }
    if (this.vocalDeEsser) {
      this.vocalDeEsser.gain.setTargetAtTime(isBypass ? 0 : cfg.deEsserGainDb, now, 0.02);
    }
    if (this.vocalLimiter) {
      this.vocalLimiter.threshold.setTargetAtTime(isBypass ? -0.2 : cfg.limiterThresholdDb, now, 0.02);
      this.vocalLimiter.ratio.setTargetAtTime(isBypass ? 1 : 20, now, 0.02);
    }
  }

  public getDiskHealthSnapshot(): { pendingQueueBytes: number; writeRateMBps: number } {
    const wcPending = this.webCodecsRecorder?.getEncodingMetrics().pendingWriteBytes ?? 0;
    return {
      pendingQueueBytes: Math.max(this.pendingQueueBytes, wcPending),
      writeRateMBps: this.currentWriteRateMBps,
    };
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

    // Millisecond lip-sync / capture-card alignment DelayNode (0–500 ms)
    const delay = ctx.createDelay(0.5);
    delay.delayTime.value = clampSyncOffsetMs(channel?.syncOffsetMs ?? 0) / 1000;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = channel?.filters.compressor ? -20 : 0;
    compressor.knee.value = 12;
    compressor.ratio.value = channel?.filters.compressor ? 3.5 : 1;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.14;

    const gain = ctx.createGain();
    gain.gain.value = channel ? dbToGain(channel.volumeDb, channel.muted) : 0.85;

    const monitorGain = ctx.createGain();
    monitorGain.gain.value = channel?.monitoring ? 1 : 0;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    const dataArray = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

    source.connect(highPass);
    highPass.connect(delay);
    delay.connect(compressor);
    compressor.connect(gain);
    gain.connect(analyser);
    gain.connect(monitorGain);
    monitorGain.connect(ctx.destination);

    let vodSendGain: GainNode | undefined;

    // Route Desktop/Game Audio through Ducking + Isolated Game Stem; Mic through Noise Gate + Mic Stem; Media to Master + optional VOD bus
    if (channelId === 'ch-desktop' && this.desktopDuckingGain) {
      gain.connect(this.desktopDuckingGain);
      if (this.gameOnlyDest) {
        gain.connect(this.gameOnlyDest);
      }
    } else if (channelId === 'ch-mic' && this.micNoiseGateGain) {
      gain.connect(this.micNoiseGateGain);
    } else {
      gain.connect(this.masterLimiter);
      if (this.vodSafeLimiter) {
        vodSendGain = ctx.createGain();
        const vodAllowed = channel?.trackRouting ? channel.trackRouting.vod : false;
        vodSendGain.gain.value = vodAllowed ? 1 : 0;
        gain.connect(vodSendGain);
        vodSendGain.connect(this.vodSafeLimiter);
      }
    }

    this.channelNodes.set(channelId, {
      source,
      highPass,
      delay,
      gain,
      compressor,
      monitorGain,
      vodSendGain,
      analyser,
      dataArray,
    });
  }

  public syncAudioChannels(channels: AudioChannel[]) {
    for (const ch of channels) {
      if (ch.id === 'ch-desktop') {
        this.lastDesktopChannelState = ch;
      }
      if (ch.id === 'ch-mic') {
        this.micMutedForDucking = ch.muted;
      }
      if (this.audioCtx) {
        const now = this.audioCtx.currentTime;
        const vodAllowed = ch.trackRouting
          ? ch.trackRouting.vod
          : ch.kind !== 'media';
        if (ch.id === 'ch-desktop' && this.desktopVodSendGain) {
          this.desktopVodSendGain.gain.setTargetAtTime(vodAllowed ? 1 : 0, now, 0.02);
        } else if (ch.id === 'ch-mic' && this.micVodSendGain) {
          this.micVodSendGain.gain.setTargetAtTime(vodAllowed ? 1 : 0, now, 0.02);
        }
      }
      const nodes = this.channelNodes.get(ch.id);
      if (!nodes || !this.audioCtx) continue;
      const now = this.audioCtx.currentTime;
      const routeAudible =
        !ch.trackRouting || ch.trackRouting.stream || ch.trackRouting.record || ch.trackRouting.vod;
      nodes.gain.gain.setTargetAtTime(
        routeAudible ? dbToGain(ch.volumeDb, ch.muted) : 0,
        now,
        0.02
      );
      nodes.delay.delayTime.setTargetAtTime(
        clampSyncOffsetMs(ch.syncOffsetMs ?? 0) / 1000,
        now,
        0.015
      );
      nodes.monitorGain.gain.setTargetAtTime(ch.monitoring ? 1 : 0, now, 0.02);
      if (nodes.vodSendGain) {
        const vodAllowed = ch.trackRouting ? ch.trackRouting.vod : ch.kind !== 'media';
        nodes.vodSendGain.gain.setTargetAtTime(vodAllowed ? 1 : 0, now, 0.02);
      }
      nodes.highPass.frequency.setTargetAtTime(
        ch.filters.highPassFilter ? 80 : 10,
        now,
        0.02
      );
      nodes.compressor.threshold.setTargetAtTime(
        ch.filters.compressor ? -20 : 0,
        now,
        0.02
      );
      nodes.compressor.ratio.setTargetAtTime(
        ch.filters.compressor ? 3.5 : 1,
        now,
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

  /**
   * Plays a Soundboard SFX pad (built-in Web Audio synthesizer or uploaded custom audio)
   * directly into BOTH the recorded/broadcast master mix bus and local studio speakers.
   */
  public async playSoundboardPad(pad: SoundboardPad): Promise<boolean> {
    const ctx = this.ensureAudioContext();
    if (!ctx || !this.masterLimiter) return false;
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
    } catch {
      // ignore resume errors in autoplay-restricted contexts
    }

    const outGain = ctx.createGain();
    const vol = Math.max(0.05, Math.min(1, Number(pad.volume ?? 0.8)));
    outGain.gain.value = vol;
    outGain.connect(this.masterLimiter);
    outGain.connect(ctx.destination);

    if (pad.synthPreset === 'custom' && pad.customAudioUrl) {
      try {
        let buffer = this.soundBufferCache.get(pad.id);
        if (!buffer) {
          const resp = await fetch(pad.customAudioUrl);
          const arr = await resp.arrayBuffer();
          buffer = await ctx.decodeAudioData(arr);
          this.soundBufferCache.set(pad.id, buffer);
        }
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(outGain);
        src.start();
        return true;
      } catch {
        // Fallback to clean chime if custom file decode fails
      }
    }

    const now = ctx.currentTime;
    const preset = pad.synthPreset;

    if (preset === 'airhorn') {
      // Classic 3-voice detuned broadcast stadium horn
      const freqs = [440, 554.37, 659.25];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f * 0.94, now);
        osc.frequency.exponentialRampToValueAtTime(f, now + 0.06);
        osc.frequency.setValueAtTime(f, now + 0.42);
        osc.detune.value = (idx - 1) * 14;

        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.24, now + 0.03);
        g.gain.setValueAtTime(0.22, now + 0.45);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.72);

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 2600;

        osc.connect(lp);
        lp.connect(g);
        g.connect(outGain);
        osc.start(now);
        osc.stop(now + 0.74);
      });
    } else if (preset === 'clutch-fanfare') {
      // Triumphant brassy 4-note rising arpeggio
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, i) => {
        const start = now + i * 0.085;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(n, start);
        g.gain.setValueAtTime(0.001, start);
        g.gain.linearRampToValueAtTime(0.32, start + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, start + 0.42);
        osc.connect(g);
        g.connect(outGain);
        osc.start(start);
        osc.stop(start + 0.45);
      });
    } else if (preset === 'bass-drop') {
      // Deep cinematic sub-bass drop
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.85);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.65, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.92);
      osc.connect(g);
      g.connect(outGain);
      osc.start(now);
      osc.stop(now + 0.95);
    } else if (preset === 'glitch-stinger') {
      // Crisp cyberpunk sweep + digital chirp
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(1480, now + 0.14);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.28);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.18, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1400;
      osc.connect(bp);
      bp.connect(g);
      g.connect(outGain);
      osc.start(now);
      osc.stop(now + 0.36);
    } else if (preset === 'crowd-cheer') {
      // Filtered stereo noise swell simulating stadium applause/cheer
      const dur = 1.1;
      const sampleCount = Math.floor(ctx.sampleRate * dur);
      const noiseBuf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) {
        data[i] = (Math.random() * 2 - 1) * 0.7;
      }
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(900, now);
      bp.frequency.exponentialRampToValueAtTime(2100, now + 0.45);
      bp.Q.value = 0.9;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.38, now + 0.18);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      src.connect(bp);
      bp.connect(g);
      g.connect(outGain);
      src.start(now);
      src.stop(now + dur);
    } else {
      // victory-chime default: clean shimmering broadcast bell chord
      const chord = [587.33, 880, 1174.66];
      chord.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + idx * 0.04);
        g.gain.setValueAtTime(0.001, now + idx * 0.04);
        g.gain.linearRampToValueAtTime(0.24, now + idx * 0.04 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.04 + 0.65);
        osc.connect(g);
        g.connect(outGain);
        osc.start(now + idx * 0.04);
        osc.stop(now + idx * 0.04 + 0.7);
      });
    }

    return true;
  }

  public async startDisplayCapture(
    desktopChannel?: AudioChannel,
    onEnded?: () => void,
    targetCapture?: {
      width?: number;
      height?: number;
      fps?: number;
      sourceId?: string;
      sourceLabel?: string;
    }
  ): Promise<{ ok: boolean; label?: string; hasAudio?: boolean; error?: string }> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      return { ok: false, error: 'Screen capture is not supported in this browser environment.' };
    }
    try {
      this.stopDisplayCapture();
      const targetW = Math.min(7680, Math.max(1280, Math.round(targetCapture?.width || 3840)));
      const targetH = Math.min(4320, Math.max(720, Math.round(targetCapture?.height || 2160)));
      const targetFps = Math.min(120, Math.max(30, Math.round(targetCapture?.fps || 60)));

      const desktopBridge =
        typeof window !== 'undefined'
          ? (window as Window & {
              kexoDesktop?: {
                isNativeDesktop?: boolean;
                selectCaptureSource?: (id: string | null) => Promise<{ ok: boolean }>;
              };
            }).kexoDesktop
          : undefined;

      const selectDesktopSourceIfNeeded = async () => {
        if (targetCapture?.sourceId && desktopBridge?.selectCaptureSource) {
          await desktopBridge.selectCaptureSource(targetCapture.sourceId).catch(() => {});
        }
      };

      // CRITICAL AUDIO FIX: NEVER pass `audio: true` on Electron/Chromium!
      // Passing `audio: true` enables WebRTC echoCancellation + noiseSuppression + AGC over Windows WASAPI
      // loopback, destroying native stereo game audio into muffled, pumping voice-call sound.
      const isNativeDesktop = Boolean(desktopBridge?.isNativeDesktop);
      const rawAudioConstraints = buildRawDesktopAudioConstraints(isNativeDesktop);
      // Allow OS Windows Graphics Capture / ScreenCaptureKit to deliver up to the game's true high-refresh rate
      // (120–240 Hz) so the In-Game HUD measures real gameplay FPS while WebCodecs paces output cleanly to targetFps.
      const captureIdealFps = Math.max(targetFps, 120);
      const captureMaxFps = Math.max(targetFps, 240);
      const displayOpts = {
        video: {
          frameRate: { ideal: captureIdealFps, max: captureMaxFps },
          width: { ideal: targetW, max: Math.max(3840, targetW) },
          height: { ideal: targetH, max: Math.max(2160, targetH) },
        },
        audio: rawAudioConstraints,
        surfaceSwitching: 'exclude',
        selfBrowserSurface: 'exclude',
        preferCurrentTab: false,
      } as DisplayMediaStreamOptions;

      let stream: MediaStream;
      try {
        await selectDesktopSourceIfNeeded();
        stream = await navigator.mediaDevices.getDisplayMedia(displayOpts);
      } catch (firstErr) {
        const errName = firstErr instanceof DOMException ? firstErr.name : '';
        if (errName === 'NotAllowedError' || errName === 'AbortError') {
          throw firstErr;
        }
        // Retry 1: Relax dimension max constraints while keeping high-Hz frame delivery + raw unprocessed stereo game audio!
        try {
          await selectDesktopSourceIfNeeded();
          stream = await navigator.mediaDevices.getDisplayMedia({
            video: { frameRate: { ideal: captureIdealFps, max: captureMaxFps } },
            audio: rawAudioConstraints,
          });
        } catch (secondErr) {
          const secondName = secondErr instanceof DOMException ? secondErr.name : '';
          if (secondName === 'NotAllowedError' || secondName === 'AbortError') {
            throw secondErr;
          }
          // Retry 2: Video-only last resort if the OS refuses audio loopback
          await selectDesktopSourceIfNeeded();
          stream = await navigator.mediaDevices.getDisplayMedia({
            video: { frameRate: { ideal: captureIdealFps, max: captureMaxFps } },
            audio: false,
          });
        }
      }

      this.displayStream = stream;
      this.displayVideo.srcObject = stream;
      await this.displayVideo.play().catch(() => {});

      const audioTracks = stream.getAudioTracks();
      const hasAudio = audioTracks.length > 0;
      if (hasAudio) {
        // Reinforce APM bypass directly on the captured OS loopback track so game audio stays 100% native
        for (const aTrack of audioTracks) {
          if (typeof aTrack.applyConstraints === 'function') {
            await aTrack.applyConstraints(rawAudioConstraints).catch(() => {});
          }
        }
        if (desktopChannel) {
          this.lastDesktopChannelState = desktopChannel;
        }
        await this.resumeAudioContext();
        this.attachAudioStream('ch-desktop', stream, desktopChannel);
      }

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        // Tell Chromium WGC/DXGI capturer to prioritize smooth 60/120fps gameplay motion over static text mode
        if ('contentHint' in videoTrack) {
          try {
            videoTrack.contentHint = 'motion';
          } catch {
            // ignore
          }
        }
        videoTrack.onended = () => {
          this.stopDisplayCapture();
          onEnded?.();
        };
      }
      this.startDisplayFpsMonitor();
      return {
        ok: true,
        label: targetCapture?.sourceLabel || videoTrack?.label || 'Live Display',
        hasAudio,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Screen capture permission denied.';
      return { ok: false, error: msg };
    }
  }

  private startDisplayFpsMonitor() {
    this.stopDisplayFpsMonitor();
    this.displayFrameTimestamps = [];
    const vid = this.displayVideo as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: (now: number) => void) => number;
    };
    if (typeof vid.requestVideoFrameCallback !== 'function') return;
    const onFrame = () => {
      if (!this.displayStream) return;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this.displayFrameTimestamps.push(now);
      const cutoff = now - 1250;
      while (this.displayFrameTimestamps.length > 0 && this.displayFrameTimestamps[0] < cutoff) {
        this.displayFrameTimestamps.shift();
      }
      if (typeof vid.requestVideoFrameCallback === 'function') {
        this.displayRvfcHandle = vid.requestVideoFrameCallback(onFrame);
      }
    };
    this.displayRvfcHandle = vid.requestVideoFrameCallback(onFrame);
  }

  private stopDisplayFpsMonitor() {
    const vid = this.displayVideo as HTMLVideoElement & {
      cancelVideoFrameCallback?: (id: number) => void;
    };
    if (this.displayRvfcHandle !== null && typeof vid.cancelVideoFrameCallback === 'function') {
      try {
        vid.cancelVideoFrameCallback(this.displayRvfcHandle);
      } catch {
        // ignore
      }
    }
    this.displayRvfcHandle = null;
    this.displayFrameTimestamps = [];
    this.lastPlaybackQualitySample = null;
  }

  public getLiveCaptureFps(): number {
    // 1. If WebCodecs Direct Capture is actively pumping frames from the game track, its reader sees EVERY incoming frame even when unfocused!
    const wcSourceFps = this.webCodecsRecorder?.getCurrentSourceFps() || 0;
    if (wcSourceFps > 0) {
      return wcSourceFps;
    }

    const track = this.displayStream?.getVideoTracks()[0];
    if (!track || track.readyState !== 'live') return 0;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const cutoff = now - 900;
    while (this.displayFrameTimestamps.length > 0 && this.displayFrameTimestamps[0] < cutoff) {
      this.displayFrameTimestamps.shift();
    }
    if (this.displayFrameTimestamps.length >= 3) {
      const first = this.displayFrameTimestamps[0];
      const last = this.displayFrameTimestamps[this.displayFrameTimestamps.length - 1];
      const spanMs = last - first;
      if (spanMs >= 100) {
        return Math.min(360, Math.round(((this.displayFrameTimestamps.length - 1) * 1000) / spanMs));
      }
    }

    // 2. Background-safe fallback when Studio window is minimized/behind a fullscreen game and Chromium throttles requestVideoFrameCallback:
    if (typeof this.displayVideo.getVideoPlaybackQuality === 'function') {
      try {
        const q = this.displayVideo.getVideoPlaybackQuality();
        const totalFrames = q?.totalVideoFrames ?? 0;
        if (totalFrames > 0) {
          const prev = this.lastPlaybackQualitySample;
          if (!prev) {
            this.lastPlaybackQualitySample = { frames: totalFrames, tsMs: now, fps: 0 };
          } else {
            const dtMs = now - prev.tsMs;
            if (dtMs >= 350) {
              const df = Math.max(0, totalFrames - prev.frames);
              const computed = df > 0 ? Math.min(360, Math.round((df * 1000) / dtMs)) : 0;
              this.lastPlaybackQualitySample = { frames: totalFrames, tsMs: now, fps: computed };
              if (computed > 0) return computed;
            } else if (prev.fps > 0) {
              return prev.fps;
            }
          }
        }
      } catch {
        // ignore
      }
    }

    const reportedRate = Number(track.getSettings?.().frameRate || 0);
    return Number.isFinite(reportedRate) && reportedRate >= 1 ? Math.min(360, Math.round(reportedRate)) : 0;
  }

  public stopDisplayCapture() {
    this.stopDisplayFpsMonitor();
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

  public async listVideoInputDevices(): Promise<{ deviceId: string; label: string }[]> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      return [];
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Camera ${idx + 1}`,
        }));
    } catch {
      return [];
    }
  }

  public async startSecondaryCameraCapture(
    preferredDeviceId?: string
  ): Promise<{ ok: boolean; label?: string; error?: string }> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return { ok: false, error: 'Secondary camera capture is unavailable in this browser.' };
    }
    try {
      this.stopSecondaryCameraCapture();
      let deviceId = preferredDeviceId;
      if (!deviceId) {
        const primaryId = this.cameraStream?.getVideoTracks()[0]?.getSettings?.().deviceId;
        const cams = await this.listVideoInputDevices();
        const other = cams.find((c) => c.deviceId && c.deviceId !== primaryId);
        if (other) deviceId = other.deviceId;
      }

      const videoConstraints: MediaTrackConstraints = deviceId
        ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
        : { width: { ideal: 1280 }, height: { ideal: 720 } };

      const stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: false,
      });
      this.secondaryCameraStream = stream;
      this.secondaryCameraVideo.srcObject = stream;
      await this.secondaryCameraVideo.play().catch(() => {});
      const label = stream.getVideoTracks()[0]?.label || 'Secondary / Hand Cam';
      return { ok: true, label };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Secondary camera access denied or unavailable.';
      return { ok: false, error: msg };
    }
  }

  public stopSecondaryCameraCapture() {
    if (this.secondaryCameraStream) {
      this.secondaryCameraStream.getTracks().forEach((t) => t.stop());
      this.secondaryCameraStream = null;
      this.secondaryCameraVideo.srcObject = null;
    }
  }

  public setGuestStream(stream: MediaStream | null) {
    if (this.guestStream && this.guestStream !== stream) {
      const existing = this.channelNodes.get('ch-guest');
      if (existing?.source) {
        try {
          existing.source.disconnect();
        } catch {
          // ignore
        }
      }
      this.channelNodes.delete('ch-guest');
    }
    this.guestStream = stream;
    this.guestVideo.srcObject = stream;
    if (stream) {
      this.guestVideo.play().catch(() => {});
      if (stream.getAudioTracks().length > 0) {
        this.attachAudioStream('ch-guest', stream);
      }
    }
  }

  public stopGuestStream() {
    this.setGuestStream(null);
  }

  public async listAudioInputDevices(): Promise<{ deviceId: string; label: string }[]> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      return [];
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices
        .filter((d) => d.kind === 'audioinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || (d.deviceId === 'default' ? 'System Default Microphone' : `Microphone ${idx + 1}`),
        }));
    } catch {
      return [];
    }
  }

  public async startMicCapture(
    micChannel?: AudioChannel,
    preferredDeviceId?: string
  ): Promise<{ ok: boolean; label?: string; error?: string }> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return { ok: false, error: 'Microphone capture is unavailable in this browser.' };
    }
    try {
      this.stopMicCapture();
      const baseAudio = buildStudioAudioConstraints('mic', micChannel?.filters.noiseSuppression ?? true);
      const audioConstraint: MediaTrackConstraints =
        preferredDeviceId && preferredDeviceId !== 'default'
          ? { ...baseAudio, deviceId: { ideal: preferredDeviceId } }
          : baseAudio;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraint,
        video: false,
      });
      this.micStream = stream;
      await this.resumeAudioContext();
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

  public hasDesktopAudioTrack(): boolean {
    return Boolean(this.displayStream?.getAudioTracks().some((t) => t.readyState === 'live'));
  }

  public getDisplayStream(): MediaStream | null {
    return this.displayStream;
  }

  public getMicStream(): MediaStream | null {
    return this.micStream;
  }

  public isMicLive(): boolean {
    return Boolean(this.micStream?.getAudioTracks().some((t) => t.readyState === 'live'));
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

  public isSecondaryCameraLive(): boolean {
    return Boolean(
      this.secondaryCameraStream &&
        this.secondaryCameraVideo.readyState >= 2 &&
        this.secondaryCameraStream.getVideoTracks().some((t) => t.readyState === 'live')
    );
  }

  public isGuestLive(): boolean {
    return Boolean(
      this.guestStream &&
        this.guestVideo.readyState >= 2 &&
        this.guestStream.getVideoTracks().some((t) => t.readyState === 'live')
    );
  }

  public getMixedAudioStream(): MediaStream | null {
    if (this.mixDest && this.mixDest.stream.getAudioTracks().length > 0) {
      return this.mixDest.stream;
    }
    return null;
  }

  /**
   * Returns the DMCA-isolated broadcast audio stream (omits ch-media music when Twitch VOD exclusion is enabled).
   */
  public getBroadcastAudioStream(excludeMusicForVod: boolean): MediaStream | null {
    if (
      excludeMusicForVod &&
      this.vodSafeMixDest &&
      this.vodSafeMixDest.stream.getAudioTracks().length > 0
    ) {
      return this.vodSafeMixDest.stream;
    }
    return this.getMixedAudioStream();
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
    const captureFps = Math.min(120, Math.max(24, Math.round(fps || 60)));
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
    this.activePositionalSink = null;
    this.opfsFileName = null;
    this.nativeDiskStreamId = null;
    this.nativeDiskFilePath = null;

    // Tier 0: Native Electron Desktop App direct Node.js FileHandle writer (0 MB RAM, positional + sequential, fsynced every 5s!)
    const nativeApi = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (nativeApi?.isNativeDesktop && nativeApi.openDiskStream && nativeApi.writeDiskChunk && nativeApi.closeDiskStream) {
      try {
        const partName = buildSegmentFilename(baseFilename, this.segmentIndex);
        const opened = await nativeApi.openDiskStream({
          filename: partName,
          directoryPath: this.nativeDiskDirPath || undefined,
        });
        if (opened?.ok && opened.streamId) {
          this.nativeDiskStreamId = opened.streamId;
          this.nativeDiskFilePath = opened.filePath || partName;
          const streamId = opened.streamId;
          this.activeWritable = {
            write: async (data) => {
              const raw = isFsWriteParams(data) ? data.data : data;
              const pos = isFsWriteParams(data) ? data.position : undefined;
              const bytes =
                raw instanceof Blob
                  ? new Uint8Array(await raw.arrayBuffer())
                  : raw instanceof ArrayBuffer
                    ? new Uint8Array(raw)
                    : ArrayBuffer.isView(raw)
                      ? new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)
                      : new TextEncoder().encode(String(raw));
              const writeRes = await nativeApi.writeDiskChunk!(streamId, bytes, pos);
              if (!writeRes?.ok) {
                throw new Error(writeRes?.error || 'Native disk chunk write failed');
              }
            },
            close: async () => {
              await nativeApi.closeDiskStream!(streamId);
            },
          };
          this.activePositionalSink = {
            writeAt: async (bytes: Uint8Array, position: number) => {
              const writeRes = await nativeApi.writeDiskChunk!(streamId, bytes, position);
              if (!writeRes?.ok) {
                throw new Error(writeRes?.error || 'Native positional SSD write failed');
              }
            },
            close: async () => {
              await nativeApi.closeDiskStream!(streamId);
            },
          };
          this.activeStorageMode = 'direct-disk';
          this.activeDestinationName = opened.filePath || partName;
          return;
        }
      } catch {
        // Fall through cleanly if native stream fails
      }
    }

    const withFsTimeout = <T>(promise: Promise<T>, ms: number): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Disk open timeout')), ms);
        promise.then(
          (v) => {
            clearTimeout(timer);
            resolve(v);
          },
          (e) => {
            clearTimeout(timer);
            reject(e);
          }
        );
      });

    // Tier 1a: User-selected local disk folder (supports unlimited >100 GB + positional SSD writes!)
    if (this.selectedDirHandle) {
      try {
        const hasGesture = Boolean(
          typeof navigator !== 'undefined' &&
            (navigator as Navigator & { userActivation?: { isActive?: boolean } }).userActivation?.isActive
        );
        const dirHandle = this.selectedDirHandle;
        const openedDir = await withFsTimeout(
          (async () => {
            if (typeof dirHandle.queryPermission === 'function') {
              let perm = await dirHandle.queryPermission({ mode: 'readwrite' });
              if (perm === 'prompt' && hasGesture && typeof dirHandle.requestPermission === 'function') {
                perm = await dirHandle.requestPermission({ mode: 'readwrite' });
              }
              if (perm !== 'granted') {
                throw new Error('Folder permission not granted');
              }
            }
            const partName = buildSegmentFilename(baseFilename, this.segmentIndex);
            const fh = await dirHandle.getFileHandle(partName, { create: true });
            const writable = await fh.createWritable();
            return { partName, fh, writable };
          })(),
          1500
        );
        this.activeFileHandle = openedDir.fh;
        this.activeWritable = openedDir.writable;
        this.activePositionalSink = {
          writeAt: async (bytes: Uint8Array, position: number) => {
            await openedDir.writable.write({ type: 'write', position, data: bytes });
          },
          close: async () => {
            await openedDir.writable.close();
          },
        };
        this.activeStorageMode = 'direct-disk';
        this.activeDestinationName = `${this.selectedDirHandle.name}/${openedDir.partName}`;
        return;
      } catch {
        // Permission revoked, no user gesture on F9, or folder moved — fall through to OPFS safely
      }
    }

    // Tier 1b: User-selected single local disk file handle (supports unlimited >100 GB single file)
    if (this.selectedFileHandle) {
      try {
        const fileHandle = this.selectedFileHandle;
        const writable = await withFsTimeout(fileHandle.createWritable(), 1500);
        this.activeFileHandle = fileHandle;
        this.activeWritable = writable;
        this.activePositionalSink = {
          writeAt: async (bytes: Uint8Array, position: number) => {
            await writable.write({ type: 'write', position, data: bytes });
          },
          close: async () => {
            await writable.close();
          },
        };
        this.activeStorageMode = 'direct-disk';
        this.activeDestinationName = fileHandle.name;
        return;
      } catch {
        // Stale or locked handle — fall through cleanly to OPFS
      }
    }

    // Tier 2: Origin Private File System (OPFS) zero-RAM disk cache
    if (
      typeof navigator !== 'undefined' &&
      navigator.storage &&
      typeof navigator.storage.getDirectory === 'function'
    ) {
      try {
        const openedOpfs = await withFsTimeout(
          (async () => {
            const root = (await navigator.storage.getDirectory()) as unknown as FsDirectoryHandle;
            const safeName = `kexo_live_${Date.now().toString(36)}_${baseFilename.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
            const fh = await root.getFileHandle(safeName, { create: true });
            if (typeof fh.createWritable !== 'function') {
              return null;
            }
            const writable = await fh.createWritable();
            return { safeName, fh, writable };
          })(),
          1500
        );
        if (openedOpfs) {
          this.activeFileHandle = openedOpfs.fh;
          this.activeWritable = openedOpfs.writable;
          this.activePositionalSink = {
            writeAt: async (bytes: Uint8Array, position: number) => {
              await openedOpfs.writable.write({ type: 'write', position, data: bytes });
            },
            close: async () => {
              await openedOpfs.writable.close();
            },
          };
          this.opfsFileName = openedOpfs.safeName;
          this.activeStorageMode = 'opfs';
          this.activeDestinationName = 'OPFS Zero-RAM Disk';
          try {
            window.localStorage.setItem(ACTIVE_OPFS_MARKER_KEY, openedOpfs.safeName);
          } catch {
            // ignore
          }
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
      !this.activeWritable
    ) {
      return;
    }

    // Native Electron direct-disk segment rotation
    const nativeApi = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (
      this.nativeDiskStreamId &&
      nativeApi?.isNativeDesktop &&
      nativeApi.openDiskStream &&
      nativeApi.writeDiskChunk &&
      nativeApi.closeDiskStream
    ) {
      try {
        await this.activeWritable.close();
      } catch {
        // ignore close error
      }
      this.segmentIndex += 1;
      this.currentSegmentBytes = 0;
      const nextName = buildSegmentFilename(this.activeBaseFilename, this.segmentIndex);
      const opened = await nativeApi.openDiskStream({
        filename: nextName,
        directoryPath: this.nativeDiskDirPath || undefined,
      });
      if (opened?.ok && opened.streamId) {
        const nextStreamId = opened.streamId;
        this.nativeDiskStreamId = nextStreamId;
        this.nativeDiskFilePath = opened.filePath || nextName;
        this.activeWritable = {
          write: async (data: Blob | BufferSource | string) => {
            const bytes =
              data instanceof Blob
                ? new Uint8Array(await data.arrayBuffer())
                : data instanceof ArrayBuffer
                  ? new Uint8Array(data)
                  : ArrayBuffer.isView(data)
                    ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
                    : new TextEncoder().encode(String(data));
            const writeRes = await nativeApi.writeDiskChunk!(nextStreamId, bytes);
            if (!writeRes?.ok) {
              throw new Error(writeRes?.error || 'Native disk segment write failed');
            }
          },
          close: async () => {
            await nativeApi.closeDiskStream!(nextStreamId);
          },
        };
        this.activeDestinationName = opened.filePath || nextName;
      }
      return;
    }

    if (!this.selectedDirHandle) {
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
   * Starts a crystal-clear 60/120fps GPU-accelerated recording streaming straight to SSD.
   *
   * Primary engine: WebCodecs VideoEncoder (`latencyMode: 'quality'`, `prefer-hardware`,
   * forced 2s I-frames, OBS-grade bitrate floors) + mp4-muxer StreamTarget (0 MB RAM!).
   * When pure gameplay capture is active, uses Zero-Copy Direct Display Passthrough
   * bypassing the 2D canvas completely for locked 60/120fps behind fullscreen DX12 games.
   */
  public async startRecording(
    canvas: HTMLCanvasElement,
    settings: StudioSettings,
    callbacks?: {
      onBytesRecorded?: (bytes: number) => void;
      onTelemetry?: (telemetry: DiskWriteTelemetry) => void;
      onMemorySafetyLimit?: () => void;
      directPassthrough?: boolean;
    }
  ): Promise<{
    ok: boolean;
    mimeType?: string;
    storageMode?: RecordingStorageMode;
    destinationName?: string;
    filename?: string;
    encoderLabel?: string;
    directPassthrough?: boolean;
    error?: string;
  }> {
    try {
      const outRes = resolveOutputResolution(settings);
      const canvasBacking = computeProgramBackingSize({
        targetWidth: outRes.width,
        targetHeight: outRes.height,
        isRecording: true,
        isLive: false,
        isSoftwareCanvasRenderer: detectSoftwareCanvasRenderer(),
      });
      // Guarantee canvas backing resolution matches the active recording backing resolution BEFORE captureStream()
      if (canvas.width !== canvasBacking.width || canvas.height !== canvasBacking.height) {
        canvas.width = canvasBacking.width;
        canvas.height = canvasBacking.height;
      }

      const canUseWebCodecs = WebCodecsProRecorder.isSupported();
      const fmt = getFormatSpec(settings.format);
      const initialExt = canUseWebCodecs ? 'mp4' : fmt.extension;
      const named = buildRecordingFilename(
        settings.activeGameName.trim() || 'Gameplay',
        new Date(),
        initialExt
      );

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
      this.webCodecsRecorder = null;
      this.recorder = null;
      this.activeDirectPassthrough = false;
      this.activeEncoderLabel = fmt.codecLabel;

      const segSpec = getSegmentStrategy(settings.diskSegmentStrategy);
      this.maxSegmentBytes = segSpec.maxSegmentBytes;

      // Ensure user's chosen SSD folder path is synced immediately before opening the file stream
      if (settings.recordingFolderPath && !this.nativeDiskDirPath) {
        this.nativeDiskDirPath = settings.recordingFolderPath;
      }

      // Guarantee Web Audio context is running & game/desktop audio is connected before recording starts
      const audioCtx = await this.resumeAudioContext();
      if (
        this.displayStream &&
        this.displayStream.getAudioTracks().some((t) => t.readyState === 'live') &&
        !this.channelNodes.has('ch-desktop')
      ) {
        this.attachAudioStream('ch-desktop', this.displayStream);
      }

      await this.openDiskWritableForSession(named.filename);

      const requestedKbps = Math.min(
        120000,
        Math.max(2000, Math.round(settings.videoBitrateKbps || outRes.recommendedBitrateKbps))
      );

      // PRIMARY PATH: WebCodecs GPU VideoEncoder + mp4-muxer StreamTarget (direct positional SSD writes!)
      let startedWebCodecs = false;
      if (canUseWebCodecs && this.activePositionalSink) {
        const displayTrack = this.displayStream?.getVideoTracks().find((t) => t.readyState === 'live') || null;
        const useDirect = Boolean(callbacks?.directPassthrough && displayTrack && this.isDisplayLive());

        let videoTrack: MediaStreamTrack | null = null;
        let encW = useDirect ? outRes.width : canvasBacking.width;
        let encH = useDirect ? outRes.height : canvasBacking.height;

        if (useDirect && displayTrack) {
          videoTrack = displayTrack;
          const trackSettings = displayTrack.getSettings?.() || {};
          if (
            trackSettings.width &&
            trackSettings.height &&
            trackSettings.width >= 1280 &&
            trackSettings.height >= 720
          ) {
            encW = Math.min(outRes.width, trackSettings.width);
            encH = Math.min(outRes.height, trackSettings.height);
          }
        } else {
          const canvasStream = canvas.captureStream(Math.min(120, Math.max(24, Math.round(settings.fps || 60))));
          videoTrack = canvasStream.getVideoTracks()[0] || null;
          if (videoTrack && 'contentHint' in videoTrack) {
            try {
              videoTrack.contentHint = 'motion';
            } catch {
              // ignore
            }
          }
        }

        if (videoTrack) {
          const wantAnyAudio =
            settings.recordSystemAudio !== false || Boolean(settings.recordMicAudio) || Boolean(this.micStream);
          const displayAudioTrack =
            this.displayStream?.getAudioTracks().find((t) => t.readyState === 'live') || null;
          const desktopState = this.lastDesktopChannelState;
          const useRawGameAudio = shouldBypassWebAudioForGameTrack({
            hasLiveDisplayAudioTrack: Boolean(displayAudioTrack),
            recordSystemAudio: settings.recordSystemAudio !== false,
            micActive: Boolean(this.micStream && this.micStream.getAudioTracks().some((t) => t.readyState === 'live')),
            recordMicAudio: Boolean(settings.recordMicAudio),
            desktopMuted: Boolean(desktopState?.muted),
            desktopVolumeDb: desktopState?.volumeDb ?? 0,
            desktopHasFilters: Boolean(
              desktopState?.filters?.compressor ||
                desktopState?.filters?.highPassFilter ||
                desktopState?.filters?.noiseSuppression
            ),
            desktopSyncOffsetMs: desktopState?.syncOffsetMs ?? 0,
            mediaChannelActive: this.channelNodes.has('ch-media'),
          });

          // Direct Bit-Exact Native Game Audio Bypass: feeds raw OS WASAPI loopback directly into 320 kbps AAC
          // with ZERO Web Audio resampling, ZERO compressor pumping, and ZERO AudioContext buffer underruns!
          const audioTrack = !wantAnyAudio
            ? null
            : useRawGameAudio && displayAudioTrack
              ? displayAudioTrack
              : this.mixDest && this.mixDest.stream.getAudioTracks().length > 0
                ? this.mixDest.stream.getAudioTracks()[0]
                : displayAudioTrack;
          const resolvedSampleRate =
            useRawGameAudio && displayAudioTrack
              ? displayAudioTrack.getSettings?.().sampleRate || audioCtx?.sampleRate || 48000
              : audioCtx?.sampleRate || 48000;

          const proRec = new WebCodecsProRecorder();
          const startRes = await proRec.start({
            videoTrack,
            audioTrack,
            audioSampleRate: resolvedSampleRate,
            width: encW,
            height: encH,
            fps: settings.fps || 60,
            requestedBitrateKbps: requestedKbps,
            formatId: settings.format,
            storagePreset: settings.storagePreset,
            audioBitrateBps: STUDIO_AUDIO_BITRATE_BPS,
            crashSafeFragmented: settings.crashSafeFragmentedMp4 !== false,
            matchTrackResolution: useDirect,
            sink: this.activePositionalSink,
            onBytesWritten: (totalBytes) => {
              this.recordedBytes = totalBytes;
              this.currentSegmentBytes = totalBytes;
              callbacks?.onBytesRecorded?.(this.recordedBytes);
              this.emitTelemetry();
            },
            onError: () => {
              this.emitTelemetry();
            },
          });

          if (startRes.ok) {
            this.webCodecsRecorder = proRec;
            this.activeDirectPassthrough = useDirect;
            this.activeRawGameAudioBypass = Boolean(useRawGameAudio && displayAudioTrack);
            this.activeEncoderLabel = startRes.codecLabel || 'H.264 High GPU';
            this.currentMimeType = startRes.mimeType || 'video/mp4';
            startedWebCodecs = true;
          }
        }
      }

      // FALLBACK PATH: Hardened MediaRecorder (used only if WebCodecs is unavailable or no positional sink exists)
      if (!startedWebCodecs) {
        if (typeof MediaRecorder === 'undefined') {
          return { ok: false, error: 'Recording is not supported in this browser environment.' };
        }
        const proBitrateBps = computeProVideoBitrateBps({
          width: outRes.width,
          height: outRes.height,
          fps: settings.fps || 60,
          requestedBitrateKbps: requestedKbps,
          formatId: settings.format,
          storagePreset: settings.storagePreset,
        });
        const fallbackCfg = buildHardenedMediaRecorderFallback(
          settings.format,
          proBitrateBps,
          STUDIO_AUDIO_BITRATE_BPS,
          (m) => MediaRecorder.isTypeSupported(m)
        );
        const stream = this.buildCompositeStream(canvas, settings.fps);
        const vTrack = stream.getVideoTracks()[0];
        if (vTrack && 'contentHint' in vTrack) {
          try {
            vTrack.contentHint = 'motion';
          } catch {
            // ignore
          }
        }
        this.currentMimeType = fallbackCfg.mimeType;
        this.activeEncoderLabel = `${fmt.codecLabel} (Fallback)`;

        const capacity = calculateMarathonCapacity({
          baseBitrateKbps: Math.round(proBitrateBps / 1000),
          formatId: settings.format,
          preset: settings.storagePreset,
          audioBitrateKbps: STUDIO_AUDIO_BITRATE_BPS / 1000,
        });

        const options: MediaRecorderOptions & { videoKeyFrameIntervalDuration?: number } = {
          videoBitsPerSecond: fallbackCfg.videoBitsPerSecond,
          audioBitsPerSecond: fallbackCfg.audioBitsPerSecond,
          videoKeyFrameIntervalDuration: fallbackCfg.videoKeyFrameIntervalDuration,
          mimeType: fallbackCfg.mimeType,
        };

        const recorder = new MediaRecorder(stream, options);
        let diskErrorNotified = false;
        recorder.onerror = () => {
          if (!diskErrorNotified) {
            diskErrorNotified = true;
            callbacks?.onMemorySafetyLimit?.();
          }
        };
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
                if (!diskErrorNotified) {
                  diskErrorNotified = true;
                  this.emitTelemetry();
                }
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
      }

      const nativeApi = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
      const canUseNativeSecondaryDisk = Boolean(
        nativeApi?.isNativeDesktop &&
          nativeApi.openDiskStream &&
          nativeApi.writeDiskChunk &&
          nativeApi.closeDiskStream
      );

      // Optional Split Audio Track: record an isolated 320 kbps Microphone-only stem (streams directly to disk on Native!)
      this.micSplitChunks = [];
      this.micSplitRecorder = null;
      this.micSplitNativeStreamId = null;
      this.micSplitWriteChain = Promise.resolve();
      if (
        settings.splitAudioTracksEnabled &&
        this.micOnlyDest &&
        this.micOnlyDest.stream.getAudioTracks().length > 0 &&
        this.micStream
      ) {
        try {
          const micMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
            ? 'audio/webm;codecs=opus'
            : 'audio/webm';
          if (canUseNativeSecondaryDisk) {
            const micOpened = await nativeApi!.openDiskStream!({
              filename: buildIsolatedMicTrackFilename(named.filename),
              directoryPath: this.nativeDiskDirPath || undefined,
            });
            if (micOpened?.ok && micOpened.streamId) {
              this.micSplitNativeStreamId = micOpened.streamId;
            }
          }
          const micRec = new MediaRecorder(this.micOnlyDest.stream, {
            mimeType: micMime,
            audioBitsPerSecond: STUDIO_AUDIO_BITRATE_BPS,
          });
          let micRamBytes = 0;
          micRec.ondataavailable = (ev) => {
            if (!ev.data || ev.data.size <= 0) return;
            const sid = this.micSplitNativeStreamId;
            if (sid && nativeApi?.writeDiskChunk) {
              const d = ev.data;
              this.micSplitWriteChain = this.micSplitWriteChain
                .then(async () => {
                  const bytes = new Uint8Array(await d.arrayBuffer());
                  await nativeApi.writeDiskChunk!(sid, bytes);
                })
                .catch(() => {});
            } else if (micRamBytes < 192 * 1024 * 1024) {
              micRamBytes += ev.data.size;
              this.micSplitChunks.push(ev.data);
            }
          };
          micRec.start(1000);
          this.micSplitRecorder = micRec;
        } catch {
          this.micSplitRecorder = null;
        }
      }

      // Optional Multi-Track Game Audio Stem: isolated 320 kbps Game/Desktop Audio stem (streams directly to SSD on Native!)
      this.gameSplitChunks = [];
      this.gameSplitRecorder = null;
      this.gameSplitNativeStreamId = null;
      this.gameSplitWriteChain = Promise.resolve();
      if (
        settings.splitAudioTracksEnabled &&
        this.gameOnlyDest &&
        this.gameOnlyDest.stream.getAudioTracks().length > 0 &&
        this.displayStream &&
        this.displayStream.getAudioTracks().length > 0
      ) {
        try {
          const gameMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
            ? 'audio/webm;codecs=opus'
            : 'audio/webm';
          if (canUseNativeSecondaryDisk) {
            const gameOpened = await nativeApi!.openDiskStream!({
              filename: buildIsolatedGameTrackFilename(named.filename),
              directoryPath: this.nativeDiskDirPath || undefined,
            });
            if (gameOpened?.ok && gameOpened.streamId) {
              this.gameSplitNativeStreamId = gameOpened.streamId;
            }
          }
          const gameRec = new MediaRecorder(this.gameOnlyDest.stream, {
            mimeType: gameMime,
            audioBitsPerSecond: STUDIO_AUDIO_BITRATE_BPS,
          });
          let gameRamBytes = 0;
          gameRec.ondataavailable = (ev) => {
            if (!ev.data || ev.data.size <= 0) return;
            const sid = this.gameSplitNativeStreamId;
            if (sid && nativeApi?.writeDiskChunk) {
              const d = ev.data;
              this.gameSplitWriteChain = this.gameSplitWriteChain
                .then(async () => {
                  const bytes = new Uint8Array(await d.arrayBuffer());
                  await nativeApi.writeDiskChunk!(sid, bytes);
                })
                .catch(() => {});
            } else if (gameRamBytes < 192 * 1024 * 1024) {
              gameRamBytes += ev.data.size;
              this.gameSplitChunks.push(ev.data);
            }
          };
          gameRec.start(1000);
          this.gameSplitRecorder = gameRec;
        } catch {
          this.gameSplitRecorder = null;
        }
      }

      // Optional Simultaneous Dual-Canvas 9:16 Vertical Recorder (streams directly to disk on Native — 0 RAM leak!)
      this.stopVerticalDualRecorderCleanup();
      this.verticalNativeStreamId = null;
      this.verticalWriteChain = Promise.resolve();
      if (settings.dualCanvasVerticalEnabled && canvas.width >= canvas.height) {
        try {
          const vCanvas = document.createElement('canvas');
          vCanvas.width = 720;
          vCanvas.height = 1280;
          const vCtx = vCanvas.getContext('2d', { alpha: false });
          if (vCtx) {
            const framing = settings.dualCanvasFraming || 'split-cam';
            const drawVerticalFrame = () => {
              if (!this.verticalRecorder || this.verticalRecorder.state === 'inactive') return;
              const plan = computeClipDrawPlan(
                canvas.width || 1280,
                canvas.height || 720,
                'vertical-9-16',
                framing
              );
              vCtx.fillStyle = '#09090B';
              vCtx.fillRect(0, 0, vCanvas.width, vCanvas.height);
              for (const layer of plan.layers) {
                vCtx.drawImage(
                  canvas,
                  layer.sx,
                  layer.sy,
                  layer.sw,
                  layer.sh,
                  layer.dx,
                  layer.dy,
                  layer.dw,
                  layer.dh
                );
              }
              this.verticalRafId = window.requestAnimationFrame(drawVerticalFrame);
            };

            if (canUseNativeSecondaryDisk) {
              const baseNoExt = named.filename.replace(/\.[^.]+$/, '');
              const vOpened = await nativeApi!.openDiskStream!({
                filename: `${baseNoExt}_9x16_Dual.webm`,
                directoryPath: this.nativeDiskDirPath || undefined,
              });
              if (vOpened?.ok && vOpened.streamId) {
                this.verticalNativeStreamId = vOpened.streamId;
              }
            }

            const vStream = this.buildCompositeStream(vCanvas, Math.min(30, settings.fps));
            const vMime =
              ['video/webm;codecs=h264,opus', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm'].find((m) =>
                MediaRecorder.isTypeSupported(m)
              ) || 'video/webm';
            this.verticalMimeType = vMime;
            const vRec = new MediaRecorder(vStream, {
              mimeType: vMime,
              videoBitsPerSecond: 6_500_000,
              audioBitsPerSecond: STUDIO_AUDIO_BITRATE_BPS,
            });
            let verticalRamBytes = 0;
            vRec.ondataavailable = (ev) => {
              if (!ev.data || ev.data.size <= 0) return;
              const sid = this.verticalNativeStreamId;
              if (sid && nativeApi?.writeDiskChunk) {
                const d = ev.data;
                this.verticalWriteChain = this.verticalWriteChain
                  .then(async () => {
                    const bytes = new Uint8Array(await d.arrayBuffer());
                    await nativeApi.writeDiskChunk!(sid, bytes);
                  })
                  .catch(() => {});
              } else if (verticalRamBytes < 256 * 1024 * 1024) {
                verticalRamBytes += ev.data.size;
                this.verticalChunks.push(ev.data);
              }
            };
            this.verticalRecorder = vRec;
            vRec.start(1000);
            this.verticalRafId = window.requestAnimationFrame(drawVerticalFrame);
          }
        } catch {
          this.stopVerticalDualRecorderCleanup();
        }
      }

      this.emitTelemetry();

      return {
        ok: true,
        mimeType: this.currentMimeType,
        storageMode: this.activeStorageMode,
        destinationName: this.activeDestinationName,
        filename: named.filename,
        encoderLabel: this.activeEncoderLabel,
        directPassthrough: this.activeDirectPassthrough,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start disk-streaming recorder.';
      return { ok: false, error: msg };
    }
  }

  public pauseRecording() {
    if (this.webCodecsRecorder) {
      this.webCodecsRecorder.pause();
    }
    if (this.recorder && this.recorder.state === 'recording') {
      this.recorder.pause();
    }
    if (this.micSplitRecorder && this.micSplitRecorder.state === 'recording') {
      try {
        this.micSplitRecorder.pause();
      } catch {
        // ignore
      }
    }
    if (this.gameSplitRecorder && this.gameSplitRecorder.state === 'recording') {
      try {
        this.gameSplitRecorder.pause();
      } catch {
        // ignore
      }
    }
    if (this.verticalRecorder && this.verticalRecorder.state === 'recording') {
      try {
        this.verticalRecorder.pause();
      } catch {
        // ignore
      }
    }
  }

  public resumeRecording() {
    if (this.webCodecsRecorder) {
      this.webCodecsRecorder.resume();
    }
    if (this.recorder && this.recorder.state === 'paused') {
      this.recorder.resume();
    }
    if (this.micSplitRecorder && this.micSplitRecorder.state === 'paused') {
      try {
        this.micSplitRecorder.resume();
      } catch {
        // ignore
      }
    }
    if (this.gameSplitRecorder && this.gameSplitRecorder.state === 'paused') {
      try {
        this.gameSplitRecorder.resume();
      } catch {
        // ignore
      }
    }
    if (this.verticalRecorder && this.verticalRecorder.state === 'paused') {
      try {
        this.verticalRecorder.resume();
      } catch {
        // ignore
      }
    }
  }

  private stopVerticalDualRecorderCleanup() {
    if (this.verticalRafId !== null) {
      window.cancelAnimationFrame(this.verticalRafId);
      this.verticalRafId = null;
    }
    this.verticalRecorder = null;
    this.verticalChunks = [];
  }

  public async stopRecording(): Promise<StopRecordingResult | null> {
    const proRec = this.webCodecsRecorder;
    const recorder = this.recorder;
    if (!proRec && !recorder) return null;

    let totalBytes = this.recordedBytes;
    let mimeType = this.currentMimeType || 'video/mp4';
    let encoderLabel = this.activeEncoderLabel;
    let resultBlob: Blob | null = null;
    const nativeFilePath = this.nativeDiskFilePath || undefined;

    if (proRec) {
      const stats = await proRec.stop();
      totalBytes = Math.max(totalBytes, stats.totalBytes);
      mimeType = stats.mimeType || 'video/mp4';
      encoderLabel = stats.codecLabel || encoderLabel;
      this.webCodecsRecorder = null;
      this.activePositionalSink = null;
      this.activeWritable = null; // sink.close() already closed & flushed the underlying SSD file
      if (this.activeFileHandle) {
        try {
          resultBlob = await this.activeFileHandle.getFile();
        } catch {
          resultBlob = null;
        }
      }
    } else if (recorder) {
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

      try {
        await this.writeChain;
      } catch {
        // ignore flush error
      }
      totalBytes = this.recordedBytes;

      if (this.activeWritable) {
        try {
          await this.activeWritable.close();
        } catch {
          // ignore close error
        }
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
    }

    const storageMode = this.activeStorageMode;
    const segmentCount = this.segmentIndex;
    const savedPathHint = this.activeDestinationName;
    const filename = this.activeBaseFilename;

    // Build instant local HTTP Range-streaming URL for Native Desktop SSD recordings (zero RAM, no download needed!)
    const playbackUrl =
      nativeFilePath && typeof window !== 'undefined' && window.kexoDesktop?.isNativeDesktop
        ? buildNativeRecordingPlaybackUrl(window.location.origin, nativeFilePath)
        : undefined;

    // Stop optional isolated mic stem recorder cleanly
    let micTrackBlob: Blob | null = null;
    if (this.micSplitRecorder) {
      const mRec = this.micSplitRecorder;
      await new Promise<void>((resolve) => {
        if (mRec.state === 'inactive') {
          resolve();
          return;
        }
        mRec.onstop = () => resolve();
        try {
          mRec.stop();
        } catch {
          resolve();
        }
      });
      await this.micSplitWriteChain.catch(() => {});
      if (this.micSplitNativeStreamId && window.kexoDesktop?.closeDiskStream) {
        await window.kexoDesktop.closeDiskStream(this.micSplitNativeStreamId).catch(() => {});
        this.micSplitNativeStreamId = null;
      }
      if (this.micSplitChunks.length > 0) {
        micTrackBlob = new Blob(this.micSplitChunks, { type: 'audio/webm;codecs=opus' });
      }
      this.micSplitRecorder = null;
      this.micSplitChunks = [];
    }

    // Stop optional isolated Game Audio stem recorder cleanly
    let gameTrackBlob: Blob | null = null;
    if (this.gameSplitRecorder) {
      const gRec = this.gameSplitRecorder;
      await new Promise<void>((resolve) => {
        if (gRec.state === 'inactive') {
          resolve();
          return;
        }
        gRec.onstop = () => resolve();
        try {
          gRec.stop();
        } catch {
          resolve();
        }
      });
      await this.gameSplitWriteChain.catch(() => {});
      if (this.gameSplitNativeStreamId && window.kexoDesktop?.closeDiskStream) {
        await window.kexoDesktop.closeDiskStream(this.gameSplitNativeStreamId).catch(() => {});
        this.gameSplitNativeStreamId = null;
      }
      if (this.gameSplitChunks.length > 0) {
        gameTrackBlob = new Blob(this.gameSplitChunks, { type: 'audio/webm;codecs=opus' });
      }
      this.gameSplitRecorder = null;
      this.gameSplitChunks = [];
    }

    // Stop optional simultaneous 9:16 Vertical Dual-Canvas recorder cleanly
    let verticalBlob: Blob | null = null;
    const verticalMimeType = this.verticalMimeType || 'video/webm';
    if (this.verticalRecorder) {
      const vRec = this.verticalRecorder;
      if (this.verticalRafId !== null) {
        window.cancelAnimationFrame(this.verticalRafId);
        this.verticalRafId = null;
      }
      await new Promise<void>((resolve) => {
        if (vRec.state === 'inactive') {
          resolve();
          return;
        }
        vRec.onstop = () => resolve();
        try {
          vRec.requestData();
        } catch {
          // ignore
        }
        try {
          vRec.stop();
        } catch {
          resolve();
        }
      });
      await this.verticalWriteChain.catch(() => {});
      if (this.verticalNativeStreamId && window.kexoDesktop?.closeDiskStream) {
        await window.kexoDesktop.closeDiskStream(this.verticalNativeStreamId).catch(() => {});
        this.verticalNativeStreamId = null;
      }
      if (this.verticalChunks.length > 0) {
        verticalBlob = new Blob(this.verticalChunks, { type: verticalMimeType });
      }
      this.verticalRecorder = null;
      this.verticalChunks = [];
    }

    // Clear active crash-recovery marker since recording finalized cleanly
    try {
      window.localStorage.removeItem(ACTIVE_OPFS_MARKER_KEY);
    } catch {
      // ignore
    }

    this.activeWritable = null;
    this.activePositionalSink = null;
    this.activeFileHandle = null;
    this.nativeDiskStreamId = null;
    this.nativeDiskFilePath = null;
    this.recordedChunks = [];
    this.recordedBytes = 0;
    this.currentSegmentBytes = 0;
    this.pendingQueueBytes = 0;
    this.recorder = null;
    this.webCodecsRecorder = null;
    this.activeDirectPassthrough = false;
    this.activeTelemetryCb = null;

    const baseWithoutExt = filename.replace(/\.[^.]+$/, '');
    return {
      blob: resultBlob,
      mimeType,
      totalBytes: resultBlob ? Math.max(totalBytes, resultBlob.size) : totalBytes,
      storageMode,
      segmentCount,
      savedPathHint,
      filename,
      nativeFilePath,
      playbackUrl,
      encoderLabel,
      micTrackBlob,
      micTrackFilename: micTrackBlob ? buildIsolatedMicTrackFilename(filename) : undefined,
      gameTrackBlob,
      gameTrackFilename: gameTrackBlob ? buildIsolatedGameTrackFilename(filename) : undefined,
      verticalBlob,
      verticalFilename: verticalBlob ? `${baseWithoutExt}_9x16_Dual.webm` : undefined,
      verticalMimeType: verticalBlob ? verticalMimeType : undefined,
    };
  }

  /**
   * Scans OPFS for any interrupted/unfinalized recording sessions left over from a crash or tab close.
   */
  public async scanRecoverableOpfsSessions(): Promise<RecoverableOpfsRecording[]> {
    if (
      typeof navigator === 'undefined' ||
      !navigator.storage ||
      typeof navigator.storage.getDirectory !== 'function'
    ) {
      return [];
    }
    try {
      const pendingMarker = window.localStorage.getItem(ACTIVE_OPFS_MARKER_KEY);
      if (!pendingMarker) return [];
      const root = (await navigator.storage.getDirectory()) as unknown as FsDirectoryHandle;
      const fh = await root.getFileHandle(pendingMarker, { create: false });
      const file = await fh.getFile();
      if (!file || file.size <= 0) {
        window.localStorage.removeItem(ACTIVE_OPFS_MARKER_KEY);
        return [];
      }
      return [
        {
          opfsFilename: pendingMarker,
          displayName: formatRecoveredOpfsName(pendingMarker),
          sizeBytes: file.size,
          lastModified: file.lastModified || Date.now(),
        },
      ];
    } catch {
      try {
        window.localStorage.removeItem(ACTIVE_OPFS_MARKER_KEY);
      } catch {
        // ignore
      }
      return [];
    }
  }

  public async recoverOpfsSession(opfsFilename: string): Promise<File | null> {
    if (
      typeof navigator === 'undefined' ||
      !navigator.storage ||
      typeof navigator.storage.getDirectory !== 'function'
    ) {
      return null;
    }
    try {
      const root = (await navigator.storage.getDirectory()) as unknown as FsDirectoryHandle;
      const fh = await root.getFileHandle(opfsFilename, { create: false });
      const file = await fh.getFile();
      window.localStorage.removeItem(ACTIVE_OPFS_MARKER_KEY);
      return file;
    } catch {
      return null;
    }
  }

  public async discardOpfsSession(opfsFilename: string): Promise<void> {
    try {
      window.localStorage.removeItem(ACTIVE_OPFS_MARKER_KEY);
      if (navigator.storage && typeof navigator.storage.getDirectory === 'function') {
        const root = (await navigator.storage.getDirectory()) as unknown as FsDirectoryHandle;
        if (typeof root.removeEntry === 'function') {
          await root.removeEntry(opfsFilename);
        }
      }
    } catch {
      // ignore
    }
  }

  public getRecordingMetrics(): {
    encodedFps: number;
    encodedFrames: number;
    droppedFrames: number;
    dropRatePct: number;
    encodeQueueSize: number;
    isDirectPassthrough: boolean;
    encoderLabel: string;
    writeRateMBps: number;
  } {
    const wc = this.webCodecsRecorder?.getEncodingMetrics();
    return {
      encodedFps: wc?.encodedFps ?? 0,
      encodedFrames: wc?.encodedFrames ?? 0,
      droppedFrames: wc?.droppedFrames ?? 0,
      dropRatePct: wc?.dropRatePct ?? 0,
      encodeQueueSize: wc?.encodeQueueSize ?? 0,
      isDirectPassthrough: this.activeDirectPassthrough,
      encoderLabel: wc?.codecLabel ?? this.activeEncoderLabel,
      writeRateMBps: this.currentWriteRateMBps,
    };
  }

  public startReplayBuffer(canvas: HTMLCanvasElement, settings: StudioSettings): boolean {
    if (typeof MediaRecorder === 'undefined') return false;
    this.stopReplayBuffer();
    try {
      void this.resumeAudioContext();
      const replayFps = Math.min(120, Math.max(30, settings.fps || 60));

      // True ShadowPlay Zero-Copy Replay Buffer: bypass 2D canvas whenever live display capture is active in Direct mode!
      const displayTrack =
        this.displayStream?.getVideoTracks().find((t) => t.readyState === 'live') || null;
      const preferDirectReplay =
        Boolean(displayTrack && this.isDisplayLive()) &&
        settings.recordingCaptureMode !== 'scene-compositor';

      let stream: MediaStream;
      if (preferDirectReplay && displayTrack) {
        const tracks: MediaStreamTrack[] = [displayTrack];
        if (this.mixDest && this.mixDest.stream.getAudioTracks().length > 0) {
          tracks.push(...this.mixDest.stream.getAudioTracks());
        }
        stream = new MediaStream(tracks);
      } else {
        stream = this.buildCompositeStream(canvas, Math.min(60, replayFps));
      }

      const vTrack = stream.getVideoTracks()[0];
      if (vTrack && 'contentHint' in vTrack) {
        try {
          vTrack.contentHint = 'motion';
        } catch {
          // ignore
        }
      }
      const mimeType = this.resolveSupportedMimeType(settings.format);
      this.replayMimeType = mimeType || 'video/webm';
      this.replayWindowMs = Math.min(300, Math.max(15, settings.replayBufferSeconds || 30)) * 1000;
      this.replayChunks = [];

      const outRes = resolveOutputResolution(settings);
      const replayBps = Math.min(
        32_000_000,
        computeProVideoBitrateBps({
          width: outRes.width,
          height: outRes.height,
          fps: Math.min(60, replayFps),
          requestedBitrateKbps: Math.min(28000, settings.videoBitrateKbps || 20000),
          formatId: settings.format,
          storagePreset: settings.storagePreset,
        })
      );

      const options: MediaRecorderOptions & { videoKeyFrameIntervalDuration?: number } = {
        videoBitsPerSecond: replayBps,
        audioBitsPerSecond: STUDIO_AUDIO_BITRATE_BPS,
        videoKeyFrameIntervalDuration: 2000,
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

  /**
   * Saves the rolling ShadowPlay Replay Buffer clip directly to the user's SSD folder on Native Desktop.
   */
  public async saveReplayClipToNativeDisk(
    filename: string
  ): Promise<{ nativeFilePath?: string; playbackUrl?: string } | null> {
    const clip = this.saveReplayClip();
    if (!clip) return null;
    const nativeApi = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (
      !nativeApi?.isNativeDesktop ||
      !nativeApi.openDiskStream ||
      !nativeApi.writeDiskChunk ||
      !nativeApi.closeDiskStream
    ) {
      return null;
    }
    try {
      const opened = await nativeApi.openDiskStream({
        filename,
        directoryPath: this.nativeDiskDirPath || undefined,
      });
      if (!opened?.ok || !opened.streamId) return null;
      const bytes = new Uint8Array(await clip.blob.arrayBuffer());
      await nativeApi.writeDiskChunk(opened.streamId, bytes);
      const closed = await nativeApi.closeDiskStream(opened.streamId);
      const nativeFilePath = closed?.filePath || opened.filePath;
      const playbackUrl = nativeFilePath
        ? buildNativeRecordingPlaybackUrl(window.location.origin, nativeFilePath)
        : undefined;
      return { nativeFilePath, playbackUrl };
    } catch {
      return null;
    }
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
    if (this.duckingTimer !== null) {
      window.clearInterval(this.duckingTimer);
      this.duckingTimer = null;
    }
    if (this.micSplitRecorder && this.micSplitRecorder.state !== 'inactive') {
      try {
        this.micSplitRecorder.stop();
      } catch {
        // ignore
      }
    }
    if (this.gameSplitRecorder && this.gameSplitRecorder.state !== 'inactive') {
      try {
        this.gameSplitRecorder.stop();
      } catch {
        // ignore
      }
    }
    if (this.verticalRecorder && this.verticalRecorder.state !== 'inactive') {
      try {
        this.verticalRecorder.stop();
      } catch {
        // ignore
      }
    }
    this.stopVerticalDualRecorderCleanup();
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
