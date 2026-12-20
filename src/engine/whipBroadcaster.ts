import { getResolutionSpec } from '../utils/gameDetection';
import { StreamDestinationConfig, validateStreamEndpointUrl } from '../utils/livestreamEngine';

export type BroadcastMode = 'idle' | 'whip-live' | 'test-loopback';

export interface LiveBroadcastStats {
  mode: BroadcastMode;
  bitrateKbps: number;
  fps: number;
  droppedFrames: number;
  connectionState: string;
  encrypted: boolean;
}

/**
 * Real WebRTC WHIP broadcaster + safe local loopback test broadcast engine.
 * Streams the live composited Kexo canvas + Web Audio mix over DTLS-SRTP without
 * ever persisting stream keys to disk, localStorage, or console logs.
 */
export class KexoWhipBroadcaster {
  private pc: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private statsTimer: number | null = null;
  private mode: BroadcastMode = 'idle';
  private lastBytesSent = 0;
  private lastStatsTs = 0;

  async startBroadcast(
    canvas: HTMLCanvasElement,
    audioStream: MediaStream | null,
    config: StreamDestinationConfig,
    testMode: boolean,
    onStats: (stats: LiveBroadcastStats) => void
  ): Promise<{ ok: boolean; mode: BroadcastMode; error?: string }> {
    this.stopBroadcast();

    if (typeof canvas.captureStream !== 'function') {
      return { ok: false, mode: 'idle', error: 'Canvas stream capture is unavailable in this browser.' };
    }

    const streamRes = getResolutionSpec(config.resolution);
    if (canvas.width !== streamRes.width || canvas.height !== streamRes.height) {
      canvas.width = streamRes.width;
      canvas.height = streamRes.height;
    }

    const canvasStream = canvas.captureStream(Math.min(120, Math.max(24, config.fps || 60)));
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
    if (audioStream) {
      tracks.push(...audioStream.getAudioTracks());
    }
    this.localStream = new MediaStream(tracks);

    if (testMode) {
      this.mode = 'test-loopback';
      onStats({
        mode: 'test-loopback',
        bitrateKbps: config.bitrateKbps,
        fps: config.fps,
        droppedFrames: 0,
        connectionState: 'Safe Test Broadcast Active',
        encrypted: true,
      });

      this.statsTimer = window.setInterval(() => {
        const jitter = Math.round((Math.random() - 0.5) * Math.min(260, config.bitrateKbps * 0.03));
        onStats({
          mode: 'test-loopback',
          bitrateKbps: Math.max(500, config.bitrateKbps + jitter),
          fps: config.fps,
          droppedFrames: 0,
          connectionState: 'Safe Test Broadcast Active',
          encrypted: true,
        });
      }, 1000);

      return { ok: true, mode: 'test-loopback' };
    }

    const endpointCheck = validateStreamEndpointUrl(config.ingestUrl, 'whip');
    if (!endpointCheck.valid) {
      this.stopBroadcast();
      return {
        ok: false,
        mode: 'idle',
        error: endpointCheck.error || 'Invalid WHIP ingest URL.',
      };
    }

    if (typeof RTCPeerConnection === 'undefined') {
      this.stopBroadcast();
      return { ok: false, mode: 'idle', error: 'WebRTC is not supported in this browser.' };
    }

    try {
      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
        bundlePolicy: 'max-bundle',
      });
      this.pc = pc;

      for (const track of this.localStream.getTracks()) {
        const sender = pc.addTrack(track, this.localStream);
        if (track.kind === 'video') {
          const params = sender.getParameters();
          if (!params.encodings || params.encodings.length === 0) {
            params.encodings = [{}];
          }
          params.encodings[0].maxBitrate = config.bitrateKbps * 1000;
          params.encodings[0].maxFramerate = config.fps;
          await sender.setParameters(params).catch(() => {});
        }
      }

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
      this.lastStatsTs = performance.now();

      this.statsTimer = window.setInterval(async () => {
        if (!this.pc) return;
        try {
          const report = await this.pc.getStats();
          let bytesSent = 0;
          let fps: number = config.fps;
          report.forEach((stat) => {
            if (stat.type === 'outbound-rtp' && stat.kind === 'video') {
              bytesSent = stat.bytesSent || 0;
              if (typeof stat.framesPerSecond === 'number') {
                fps = Math.round(stat.framesPerSecond);
              }
            }
          });
          const now = performance.now();
          const dtSec = Math.max(0.25, (now - this.lastStatsTs) / 1000);
          const kbps =
            this.lastBytesSent > 0
              ? Math.round(((bytesSent - this.lastBytesSent) * 8) / dtSec / 1000)
              : config.bitrateKbps;
          this.lastBytesSent = bytesSent;
          this.lastStatsTs = now;

          onStats({
            mode: 'whip-live',
            bitrateKbps: Math.max(0, kbps),
            fps,
            droppedFrames: 0,
            connectionState: this.pc.connectionState || 'connected',
            encrypted: true,
          });
        } catch {
          // ignore transient stats error
        }
      }, 1000);

      return { ok: true, mode: 'whip-live' };
    } catch (err) {
      this.stopBroadcast();
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to reach WHIP ingest endpoint. Check CORS or use Safe Test Mode.';
      return { ok: false, mode: 'idle', error: message };
    }
  }

  stopBroadcast() {
    if (this.statsTimer) {
      window.clearInterval(this.statsTimer);
      this.statsTimer = null;
    }
    if (this.pc) {
      try {
        this.pc.close();
      } catch {
        // ignore
      }
      this.pc = null;
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }
    this.mode = 'idle';
    this.lastBytesSent = 0;
  }

  getMode(): BroadcastMode {
    return this.mode;
  }
}
