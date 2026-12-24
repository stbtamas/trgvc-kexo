import {
  buildNativeRtmpFfmpegPlan,
  computeReconnectBackoffMs,
  evaluateNetworkAdaptiveBitrate,
} from '../utils/broadcastEnginePro';
import { getResolutionSpec } from '../utils/gameDetection';
import {
  getStreamPlatformPreset,
  StreamDestinationConfig,
  validateStreamEndpointUrl,
} from '../utils/livestreamEngine';

export type BroadcastMode = 'idle' | 'whip-live' | 'rtmp-native' | 'test-loopback';

export interface LiveBroadcastStats {
  mode: BroadcastMode;
  bitrateKbps: number;
  targetBitrateKbps: number;
  fps: number;
  droppedFrames: number;
  rttMs?: number;
  abrStatus?: 'optimal' | 'stepping-down' | 'recovering';
  abrReason?: string;
  reconnectAttempts?: number;
  delayRemainingSec?: number;
  activeTargets?: string[];
  encoderLabel?: string;
  connectionState: string;
  encrypted: boolean;
}

/**
 * Pro Multi-Transport Broadcast Engine:
 * 1. Direct WebRTC WHIP with Dynamic Adaptive Bitrate (ABR) & Automatic Exponential Reconnect.
 * 2. Native Desktop RTMPS & Simultaneous Multi-Streaming (Twitch, YouTube, Kick, TikTok) via
 *    shell-free GPU FFmpeg pipeline + real Anti-Stream-Snipe Delay Buffer + Auto-Reconnect.
 * 3. Safe Local Loopback Test Broadcast mode for zero-risk pre-flight verification.
 *
 * Security: Stream keys stay strictly in RAM and are never persisted or logged.
 */
export class KexoWhipBroadcaster {
  private pc: RTCPeerConnection | null = null;
  private videoSender: RTCRtpSender | null = null;
  private localStream: MediaStream | null = null;
  private rtmpRecorder: MediaRecorder | null = null;
  private rtmpStatusUnsub: (() => void) | null = null;
  private delayQueue: Array<{ releaseAtMs: number; bytes: Uint8Array }> = [];
  private delayFlushTimer: number | null = null;
  private rtmpWriteChain: Promise<void> = Promise.resolve();
  private rtmpBytesSent = 0;
  private rtmpDroppedChunks = 0;

  private statsTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private mode: BroadcastMode = 'idle';
  private intentionallyStopped = false;
  private reconnectAttempts = 0;

  private lastBytesSent = 0;
  private lastStatsTs = 0;
  private lastPacketsLost = 0;
  private lastDroppedFrames = 0;
  private currentAbrBitrateKbps = 6000;
  private stableSeconds = 0;
  private lastAbrStatus: 'optimal' | 'stepping-down' | 'recovering' = 'optimal';
  private lastAbrReason = 'Healthy upload link';
  private streamStartedAtMs = 0;

  // Retained in RAM only during active session so Auto-Reconnect can transparently rebuild transport
  private activeCanvas: HTMLCanvasElement | null = null;
  private activeAudioStream: MediaStream | null = null;
  private activeConfig: StreamDestinationConfig | null = null;
  private activeOnStats: ((stats: LiveBroadcastStats) => void) | null = null;

  async startBroadcast(
    canvas: HTMLCanvasElement,
    audioStream: MediaStream | null,
    config: StreamDestinationConfig,
    testMode: boolean,
    onStats: (stats: LiveBroadcastStats) => void
  ): Promise<{ ok: boolean; mode: BroadcastMode; error?: string }> {
    this.stopBroadcast();
    this.intentionallyStopped = false;
    this.reconnectAttempts = 0;
    this.activeCanvas = canvas;
    this.activeAudioStream = audioStream;
    this.activeConfig = { ...config };
    this.activeOnStats = onStats;
    this.currentAbrBitrateKbps = config.bitrateKbps;
    this.stableSeconds = 0;
    this.lastAbrStatus = 'optimal';
    this.lastAbrReason = 'Healthy upload link';
    this.streamStartedAtMs = Date.now();

    if (typeof canvas.captureStream !== 'function') {
      return { ok: false, mode: 'idle', error: 'Canvas stream capture is unavailable in this browser.' };
    }

    const streamRes = getResolutionSpec(config.resolution);
    if (canvas.width !== streamRes.width || canvas.height !== streamRes.height) {
      canvas.width = streamRes.width;
      canvas.height = streamRes.height;
    }

    const canvasStream = canvas.captureStream(Math.min(120, Math.max(24, config.fps || 60)));
    const vTrack = canvasStream.getVideoTracks()[0];
    if (vTrack && 'contentHint' in vTrack) {
      try {
        vTrack.contentHint = 'motion';
      } catch {
        // ignore
      }
    }
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
    if (audioStream) {
      tracks.push(...audioStream.getAudioTracks());
    }
    this.localStream = new MediaStream(tracks);

    const preset = getStreamPlatformPreset(config.platformId);
    const activeTargetLabels = [preset.shortName];
    if (config.multistreamEnabled && config.secondaryPlatformIds.length > 0) {
      for (const secId of config.secondaryPlatformIds) {
        if (secId !== config.platformId) {
          activeTargetLabels.push(getStreamPlatformPreset(secId).shortName);
        }
      }
    }

    // 1. Safe Local Test Broadcast Mode
    if (testMode) {
      this.mode = 'test-loopback';
      const emitTestStats = () => {
        const elapsedSec = Math.floor((Date.now() - this.streamStartedAtMs) / 1000);
        const delayRem = Math.max(0, (config.streamDelaySec || 0) - elapsedSec);
        const jitter = Math.round((Math.random() - 0.5) * Math.min(260, config.bitrateKbps * 0.03));
        onStats({
          mode: 'test-loopback',
          bitrateKbps: Math.max(500, config.bitrateKbps + jitter),
          targetBitrateKbps: config.bitrateKbps,
          fps: config.fps,
          droppedFrames: 0,
          rttMs: 18,
          abrStatus: 'optimal',
          abrReason: config.adaptiveBitrate ? 'ABR armed · Healthy link' : 'Fixed bitrate',
          reconnectAttempts: 0,
          delayRemainingSec: delayRem,
          activeTargets: activeTargetLabels,
          encoderLabel: 'Test Loopback',
          connectionState:
            delayRem > 0
              ? `Anti-Snipe Delay Buffer (${delayRem}s)`
              : 'Safe Test Broadcast Active',
          encrypted: true,
        });
      };
      emitTestStats();
      this.statsTimer = window.setInterval(emitTestStats, 1000);
      return { ok: true, mode: 'test-loopback' };
    }

    // 2. Native Desktop RTMPS & Simultaneous Multi-Streaming Engine
    if (preset.protocol !== 'whip') {
      return this.startNativeRtmpPipeline(config, streamRes.width, streamRes.height, onStats);
    }

    // 3. Encrypted WebRTC WHIP Engine with ABR & Auto-Reconnect
    return this.startWhipPipeline(config, onStats);
  }

  private async startNativeRtmpPipeline(
    config: StreamDestinationConfig,
    width: number,
    height: number,
    onStats: (stats: LiveBroadcastStats) => void
  ): Promise<{ ok: boolean; mode: BroadcastMode; error?: string }> {
    const nativeApi = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (
      !nativeApi?.isNativeDesktop ||
      !nativeApi.checkRtmpEngine ||
      !nativeApi.startRtmpStream ||
      !nativeApi.writeRtmpChunk ||
      !nativeApi.stopRtmpStream
    ) {
      this.stopBroadcast();
      return {
        ok: false,
        mode: 'idle',
        error:
          'Direct RTMPS streaming to Twitch/YouTube/Kick requires the Kexo Desktop app (or switch to WHIP Direct in browser).',
      };
    }

    const probe = await nativeApi.checkRtmpEngine();
    if (!probe.available) {
      this.stopBroadcast();
      return {
        ok: false,
        mode: 'idle',
        error:
          'FFmpeg was not detected on this PC. Install FFmpeg (winget install Gyan.FFmpeg) to enable 1-click native RTMPS & Multistreaming.',
      };
    }

    let dualEncodeOutputPath: string | undefined;
    if (config.dualEncodeEnabled && nativeApi.getRecordingFolder) {
      try {
        const folderRes = await nativeApi.getRecordingFolder();
        const dir = folderRes?.path?.trim();
        if (dir) {
          const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
          const sep = dir.includes('\\') ? '\\' : '/';
          dualEncodeOutputPath = `${dir.replace(/[\\/]+$/, '')}${sep}Kexo_DualEncode_${stamp}.mp4`;
        }
      } catch {
        // Proceed with stream-only if folder lookup fails
      }
    }

    const plan = buildNativeRtmpFfmpegPlan({
      config,
      secondaryKeys: config.secondaryStreamKeys,
      encoderName: probe.preferredEncoder,
      width,
      height,
      dualEncodeOutputPath,
    });
    if (!plan.valid) {
      this.stopBroadcast();
      return { ok: false, mode: 'idle', error: plan.error || 'Invalid stream configuration.' };
    }

    const started = await nativeApi.startRtmpStream({ ffmpegArgs: plan.ffmpegArgs });
    if (!started.ok) {
      this.stopBroadcast();
      return { ok: false, mode: 'idle', error: started.error || 'Failed to launch native stream relay.' };
    }

    if (!this.localStream || typeof MediaRecorder === 'undefined') {
      await nativeApi.stopRtmpStream().catch(() => {});
      this.stopBroadcast();
      return { ok: false, mode: 'idle', error: 'Media stream encoder unavailable.' };
    }

    const mime =
      [
        'video/webm;codecs=h264,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm;codecs=vp9,opus',
        'video/webm',
      ].find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';

    this.mode = 'rtmp-native';
    this.rtmpBytesSent = 0;
    this.rtmpDroppedChunks = 0;
    this.lastBytesSent = 0;
    this.lastStatsTs = performance.now();
    this.delayQueue = [];
    this.rtmpWriteChain = Promise.resolve();

    const delayMs = Math.max(0, (config.streamDelaySec || 0) * 1000);
    const pipeBytesToRtmp = (bytes: Uint8Array) => {
      this.rtmpWriteChain = this.rtmpWriteChain
        .then(async () => {
          if (this.intentionallyStopped || this.mode !== 'rtmp-native') return;
          const res = await nativeApi.writeRtmpChunk!(bytes);
          if (res?.dropped) {
            this.rtmpDroppedChunks += 1;
          } else if (typeof res?.bytesPiped === 'number') {
            this.rtmpBytesSent = res.bytesPiped;
          }
        })
        .catch(() => {});
    };

    if (delayMs > 0) {
      this.delayFlushTimer = window.setInterval(() => {
        const now = Date.now();
        while (this.delayQueue.length > 0 && this.delayQueue[0].releaseAtMs <= now) {
          const item = this.delayQueue.shift()!;
          pipeBytesToRtmp(item.bytes);
        }
      }, 200);
    }

    const rec = new MediaRecorder(this.localStream, {
      mimeType: mime,
      videoBitsPerSecond: Math.round(Math.max(2500, config.bitrateKbps) * 1000 * 1.15),
      audioBitsPerSecond: 192_000,
    });
    rec.ondataavailable = (ev) => {
      if (!ev.data || ev.data.size <= 0 || this.intentionallyStopped) return;
      const chunkBlob = ev.data;
      void chunkBlob.arrayBuffer().then((buf) => {
        if (this.intentionallyStopped) return;
        const bytes = new Uint8Array(buf);
        if (delayMs > 0) {
          this.delayQueue.push({ releaseAtMs: Date.now() + delayMs, bytes });
          // Cap delay queue at 300 MB safety ceiling
          while (this.delayQueue.length > 600) {
            this.delayQueue.shift();
          }
        } else {
          pipeBytesToRtmp(bytes);
        }
      });
    };
    rec.start(250);
    this.rtmpRecorder = rec;

    const targetLabels = plan.targets.map((t) => t.label);
    const encoderLabel = started.encoder || probe.preferredEncoder;

    if (nativeApi.onRtmpStatus) {
      this.rtmpStatusUnsub?.();
      this.rtmpStatusUnsub = nativeApi.onRtmpStatus((ev) => {
        if (this.intentionallyStopped) return;
        if (ev.state === 'disconnected' || ev.state === 'error') {
          if (config.autoReconnect) {
            this.scheduleReconnect(onStats, ev.message || 'RTMPS link dropped');
          } else {
            onStats({
              mode: 'rtmp-native',
              bitrateKbps: 0,
              targetBitrateKbps: config.bitrateKbps,
              fps: 0,
              droppedFrames: this.rtmpDroppedChunks,
              activeTargets: targetLabels,
              encoderLabel,
              connectionState: ev.message || 'Disconnected',
              encrypted: config.ingestUrl.toLowerCase().startsWith('rtmps://'),
            });
          }
        }
      });
    }

    this.statsTimer = window.setInterval(() => {
      const now = performance.now();
      const dtSec = Math.max(0.25, (now - this.lastStatsTs) / 1000);
      const kbps =
        this.rtmpBytesSent > this.lastBytesSent
          ? Math.round(((this.rtmpBytesSent - this.lastBytesSent) * 8) / dtSec / 1000)
          : 0;
      this.lastBytesSent = this.rtmpBytesSent;
      this.lastStatsTs = now;

      const elapsedSec = Math.floor((Date.now() - this.streamStartedAtMs) / 1000);
      const delayRem = Math.max(0, (config.streamDelaySec || 0) - elapsedSec);

      onStats({
        mode: 'rtmp-native',
        bitrateKbps: delayRem > 0 ? config.bitrateKbps : Math.max(0, kbps),
        targetBitrateKbps: config.bitrateKbps,
        fps: config.fps,
        droppedFrames: this.rtmpDroppedChunks,
        abrStatus: this.rtmpDroppedChunks > 4 ? 'stepping-down' : 'optimal',
        abrReason:
          targetLabels.length > 1
            ? `Simulcasting to ${targetLabels.join(' + ')}`
            : `Native ${encoderLabel}`,
        reconnectAttempts: this.reconnectAttempts,
        delayRemainingSec: delayRem,
        activeTargets: targetLabels,
        encoderLabel,
        connectionState:
          delayRem > 0
            ? `Buffering Anti-Snipe Delay (${delayRem}s)`
            : targetLabels.length > 1
              ? `Live Multi-Stream (${targetLabels.join(' + ')})`
              : `Live RTMPS (${targetLabels[0]})`,
        encrypted: config.ingestUrl.toLowerCase().startsWith('rtmps://'),
      });
    }, 1000);

    return { ok: true, mode: 'rtmp-native' };
  }

  private async startWhipPipeline(
    config: StreamDestinationConfig,
    onStats: (stats: LiveBroadcastStats) => void
  ): Promise<{ ok: boolean; mode: BroadcastMode; error?: string }> {
    const endpointCheck = validateStreamEndpointUrl(config.ingestUrl, 'whip');
    if (!endpointCheck.valid) {
      this.stopBroadcast();
      return {
        ok: false,
        mode: 'idle',
        error: endpointCheck.error || 'Invalid WHIP ingest URL.',
      };
    }

    if (typeof RTCPeerConnection === 'undefined' || !this.localStream) {
      this.stopBroadcast();
      return { ok: false, mode: 'idle', error: 'WebRTC is not supported in this browser.' };
    }

    try {
      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
        bundlePolicy: 'max-bundle',
      });
      this.pc = pc;
      this.videoSender = null;

      for (const track of this.localStream.getTracks()) {
        const sender = pc.addTrack(track, this.localStream);
        if (track.kind === 'video') {
          this.videoSender = sender;
          const params = sender.getParameters();
          if (!params.encodings || params.encodings.length === 0) {
            params.encodings = [{}];
          }
          params.encodings[0].maxBitrate = this.currentAbrBitrateKbps * 1000;
          params.encodings[0].maxFramerate = config.fps;
          await sender.setParameters(params).catch(() => {});
        }
      }

      pc.onconnectionstatechange = () => {
        if (this.intentionallyStopped || this.pc !== pc) return;
        const st = pc.connectionState;
        if ((st === 'disconnected' || st === 'failed') && config.autoReconnect) {
          this.scheduleReconnect(onStats, `WebRTC ${st}`);
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const headers: Record<string, string> = {
        'Content-Type': 'application/sdp',
      };
      if (config.streamKey.trim()) {
        headers.Authorization = `Bearer ${config.streamKey.trim()}`;
      }

      const response = await fetch(config.ingestUrl.trim(), {
        method: 'POST',
        headers,
        body: pc.localDescription?.sdp || offer.sdp,
      });

      if (!response.ok) {
        if (this.reconnectAttempts > 0 && config.autoReconnect && !this.intentionallyStopped) {
          this.scheduleReconnect(onStats, `HTTP ${response.status}`);
          return { ok: false, mode: 'whip-live', error: `WHIP HTTP ${response.status}` };
        }
        this.stopBroadcast();
        return {
          ok: false,
          mode: 'idle',
          error: `WHIP server rejected handshake (HTTP ${response.status}). Check your endpoint URL and stream key.`,
        };
      }

      const answerSdp = await response.text();
      await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp });

      this.mode = 'whip-live';
      this.lastBytesSent = 0;
      this.lastPacketsLost = 0;
      this.lastDroppedFrames = 0;
      this.lastStatsTs = performance.now();

      this.statsTimer = window.setInterval(async () => {
        if (!this.pc) return;
        try {
          const report = await this.pc.getStats();
          let bytesSent = 0;
          let fps: number = config.fps;
          let droppedTotal = 0;
          let packetsLostTotal = 0;
          let rttMs = 0;

          report.forEach((stat) => {
            if (stat.type === 'outbound-rtp' && stat.kind === 'video') {
              bytesSent = stat.bytesSent || 0;
              if (typeof stat.framesPerSecond === 'number') {
                fps = Math.round(stat.framesPerSecond);
              }
              if (typeof stat.qualityLimitationReason === 'string' && stat.qualityLimitationReason === 'bandwidth') {
                droppedTotal += 4;
              }
            } else if (stat.type === 'remote-inbound-rtp' && stat.kind === 'video') {
              if (typeof stat.packetsLost === 'number') {
                packetsLostTotal = Math.max(0, stat.packetsLost);
              }
              if (typeof stat.roundTripTime === 'number') {
                rttMs = Math.round(stat.roundTripTime * 1000);
              }
            } else if (stat.type === 'candidate-pair' && stat.state === 'succeeded') {
              if (typeof stat.currentRoundTripTime === 'number' && rttMs === 0) {
                rttMs = Math.round(stat.currentRoundTripTime * 1000);
              }
            }
          });

          const now = performance.now();
          const dtSec = Math.max(0.25, (now - this.lastStatsTs) / 1000);
          const kbps =
            this.lastBytesSent > 0
              ? Math.round(((bytesSent - this.lastBytesSent) * 8) / dtSec / 1000)
              : this.currentAbrBitrateKbps;

          const packetsLostDelta = Math.max(0, packetsLostTotal - this.lastPacketsLost);
          const droppedDelta = Math.max(0, droppedTotal - this.lastDroppedFrames);

          this.lastBytesSent = bytesSent;
          this.lastPacketsLost = packetsLostTotal;
          this.lastDroppedFrames = droppedTotal;
          this.lastStatsTs = now;

          // Dynamic Adaptive Bitrate (ABR) — adjusts WebRTC sender maxBitrate smoothly on congestion
          if (config.adaptiveBitrate && this.videoSender) {
            const abr = evaluateNetworkAdaptiveBitrate({
              currentBitrateKbps: this.currentAbrBitrateKbps,
              targetBitrateKbps: config.bitrateKbps,
              droppedFramesDelta: droppedDelta,
              packetsLostDelta,
              rttMs,
              stableSeconds: this.stableSeconds,
            });
            this.stableSeconds = abr.nextStableSeconds;
            this.lastAbrStatus = abr.status;
            this.lastAbrReason = abr.reason;
            if (abr.nextBitrateKbps !== this.currentAbrBitrateKbps) {
              this.currentAbrBitrateKbps = abr.nextBitrateKbps;
              try {
                const params = this.videoSender.getParameters();
                if (params.encodings && params.encodings.length > 0) {
                  params.encodings[0].maxBitrate = this.currentAbrBitrateKbps * 1000;
                  await this.videoSender.setParameters(params).catch(() => {});
                }
              } catch {
                // ignore transient sender parameter errors
              }
            }
          }

          onStats({
            mode: 'whip-live',
            bitrateKbps: Math.max(0, kbps),
            targetBitrateKbps: this.currentAbrBitrateKbps,
            fps,
            droppedFrames: droppedTotal,
            rttMs,
            abrStatus: config.adaptiveBitrate ? this.lastAbrStatus : 'optimal',
            abrReason: config.adaptiveBitrate ? this.lastAbrReason : 'Fixed bitrate',
            reconnectAttempts: this.reconnectAttempts,
            activeTargets: ['WHIP Direct'],
            encoderLabel: 'WebRTC Hardware',
            connectionState: this.pc.connectionState || 'connected',
            encrypted: true,
          });
        } catch {
          // ignore transient stats error
        }
      }, 1000);

      return { ok: true, mode: 'whip-live' };
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to reach WHIP ingest endpoint. Check CORS or use Safe Test Mode.';
      if (this.reconnectAttempts > 0 && config.autoReconnect && !this.intentionallyStopped) {
        this.scheduleReconnect(onStats, message);
        return { ok: false, mode: 'whip-live', error: message };
      }
      this.stopBroadcast();
      return { ok: false, mode: 'idle', error: message };
    }
  }

  private scheduleReconnect(onStats: (stats: LiveBroadcastStats) => void, reason: string) {
    if (this.intentionallyStopped || this.reconnectTimer !== null) return;
    const cfg = this.activeConfig;
    const canvas = this.activeCanvas;
    if (!cfg || !canvas) return;

    this.reconnectAttempts += 1;
    const waitMs = computeReconnectBackoffMs(this.reconnectAttempts);

    // Tear down stale transport while preserving session config
    this.teardownTransportsOnly();

    onStats({
      mode: this.mode === 'idle' ? 'whip-live' : this.mode,
      bitrateKbps: 0,
      targetBitrateKbps: this.currentAbrBitrateKbps,
      fps: 0,
      droppedFrames: this.lastDroppedFrames + this.rtmpDroppedChunks,
      abrStatus: 'stepping-down',
      abrReason: reason,
      reconnectAttempts: this.reconnectAttempts,
      connectionState: `Reconnecting in ${(waitMs / 1000).toFixed(1)}s (#${this.reconnectAttempts})`,
      encrypted: true,
    });

    this.reconnectTimer = window.setTimeout(async () => {
      this.reconnectTimer = null;
      if (this.intentionallyStopped || !this.activeConfig || !this.activeCanvas) return;
      const preset = getStreamPlatformPreset(this.activeConfig.platformId);
      const resSpec = getResolutionSpec(this.activeConfig.resolution);
      if (preset.protocol === 'whip') {
        await this.startWhipPipeline(this.activeConfig, onStats);
      } else {
        await this.startNativeRtmpPipeline(
          this.activeConfig,
          resSpec.width,
          resSpec.height,
          onStats
        );
      }
    }, waitMs);
  }

  private teardownTransportsOnly() {
    if (this.statsTimer) {
      window.clearInterval(this.statsTimer);
      this.statsTimer = null;
    }
    if (this.delayFlushTimer) {
      window.clearInterval(this.delayFlushTimer);
      this.delayFlushTimer = null;
    }
    this.delayQueue = [];
    if (this.rtmpStatusUnsub) {
      try {
        this.rtmpStatusUnsub();
      } catch {
        // ignore
      }
      this.rtmpStatusUnsub = null;
    }
    if (this.rtmpRecorder) {
      if (this.rtmpRecorder.state !== 'inactive') {
        try {
          this.rtmpRecorder.stop();
        } catch {
          // ignore
        }
      }
      this.rtmpRecorder = null;
    }
    if (typeof window !== 'undefined' && window.kexoDesktop?.stopRtmpStream) {
      void window.kexoDesktop.stopRtmpStream().catch(() => {});
    }
    if (this.pc) {
      try {
        this.pc.close();
      } catch {
        // ignore
      }
      this.pc = null;
      this.videoSender = null;
    }
  }

  stopBroadcast() {
    this.intentionallyStopped = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.teardownTransportsOnly();
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }
    this.activeCanvas = null;
    this.activeAudioStream = null;
    this.activeConfig = null;
    this.activeOnStats = null;
    this.mode = 'idle';
    this.lastBytesSent = 0;
    this.rtmpBytesSent = 0;
    this.reconnectAttempts = 0;
  }

  getMode(): BroadcastMode {
    return this.mode;
  }
}
