import { AudioChannel, RecordingFormatId, StudioSettings } from '../types/studio';
import {
  computeEffectiveBitrateKbps,
  getFormatSpec,
  RECORDING_FORMATS,
} from '../utils/gameDetection';
import { dbToGain } from '../utils/studioLogic';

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

/**
 * Manages real browser MediaStreams (getDisplayMedia, getUserMedia),
 * Web Audio API mixing & live metering, multi-codec MediaRecorder recording
 * with live byte tracking, and a rolling OBS-style Replay Buffer.
 */
export class StudioMediaEngine {
  private displayStream: MediaStream | null = null;
  private cameraStream: MediaStream | null = null;
  private micStream: MediaStream | null = null;

  public displayVideo: HTMLVideoElement;
  public cameraVideo: HTMLVideoElement;

  private audioCtx: AudioContext | null = null;
  private mixDest: MediaStreamAudioDestinationNode | null = null;
  private channelNodes = new Map<string, ChannelAudioNodes>();

  private recorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private recordedBytes = 0;
  private currentMimeType = 'video/webm';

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

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.audioCtx = new Ctx();
      this.mixDest = this.audioCtx.createMediaStreamDestination();
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  private attachAudioStream(channelId: string, stream: MediaStream, channel?: AudioChannel) {
    const ctx = this.ensureAudioContext();
    if (!ctx || !this.mixDest) return;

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
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = channel?.filters.compressor ? -22 : 0;
    compressor.ratio.value = channel?.filters.compressor ? 4 : 1;

    const gain = ctx.createGain();
    gain.gain.value = channel ? dbToGain(channel.volumeDb, channel.muted) : 0.7;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    const dataArray = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

    source.connect(compressor);
    compressor.connect(gain);
    gain.connect(analyser);
    gain.connect(this.mixDest);

    this.channelNodes.set(channelId, { source, gain, compressor, analyser, dataArray });
  }

  public syncAudioChannels(channels: AudioChannel[]) {
    for (const ch of channels) {
      const nodes = this.channelNodes.get(ch.id);
      if (!nodes || !this.audioCtx) continue;
      nodes.gain.gain.setTargetAtTime(dbToGain(ch.volumeDb, ch.muted), this.audioCtx.currentTime, 0.02);
      nodes.compressor.threshold.setTargetAtTime(
        ch.filters.compressor ? -22 : 0,
        this.audioCtx.currentTime,
        0.02
      );
      nodes.compressor.ratio.setTargetAtTime(ch.filters.compressor ? 4 : 1, this.audioCtx.currentTime, 0.02);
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
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 60 }, width: { ideal: 3840 }, height: { ideal: 2160 } },
        audio: true,
      });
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
        audio: {
          echoCancellation: true,
          noiseSuppression: micChannel?.filters.noiseSuppression ?? true,
          autoGainControl: false,
        },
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
    // Cap captureStream rate at 60Hz for smooth browser encoding without saturating CPU
    const captureFps = Math.min(60, Math.max(24, fps));
    const videoStream = canvas.captureStream(captureFps);
    const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
    if (this.mixDest && this.mixDest.stream.getAudioTracks().length > 0) {
      tracks.push(...this.mixDest.stream.getAudioTracks());
    }
    return new MediaStream(tracks);
  }

  public startRecording(
    canvas: HTMLCanvasElement,
    settings: StudioSettings,
    onBytesRecorded?: (bytes: number) => void
  ): { ok: boolean; mimeType?: string; error?: string } {
    if (typeof MediaRecorder === 'undefined') {
      return { ok: false, error: 'MediaRecorder API is not supported in this browser.' };
    }
    try {
      const stream = this.buildCompositeStream(canvas, settings.fps);
      const mimeType = this.resolveSupportedMimeType(settings.format);
      this.currentMimeType = mimeType || 'video/webm';
      this.recordedChunks = [];
      this.recordedBytes = 0;

      const effBitrateKbps = computeEffectiveBitrateKbps(
        settings.videoBitrateKbps,
        settings.format,
        settings.storagePreset
      );

      const options: MediaRecorderOptions = {
        videoBitsPerSecond: Math.min(effBitrateKbps, 25000) * 1000,
      };
      if (mimeType) {
        options.mimeType = mimeType;
      }

      const recorder = new MediaRecorder(stream, options);
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          this.recordedChunks.push(ev.data);
          this.recordedBytes += ev.data.size;
          onBytesRecorded?.(this.recordedBytes);
        }
      };
      recorder.start(500);
      this.recorder = recorder;
      return { ok: true, mimeType: this.currentMimeType };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start canvas recorder.';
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

  public async stopRecording(): Promise<{ blob: Blob; mimeType: string } | null> {
    const recorder = this.recorder;
    if (!recorder) return null;

    return new Promise((resolve) => {
      const finalize = () => {
        const mimeType = this.currentMimeType || 'video/webm';
        const blob = new Blob(this.recordedChunks, { type: mimeType });
        this.recordedChunks = [];
        this.recordedBytes = 0;
        this.recorder = null;
        resolve({ blob, mimeType });
      };

      if (recorder.state === 'inactive') {
        finalize();
        return;
      }
      recorder.onstop = finalize;
      try {
        recorder.requestData();
      } catch {
        // ignore if unsupported
      }
      recorder.stop();
    });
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
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }
}
