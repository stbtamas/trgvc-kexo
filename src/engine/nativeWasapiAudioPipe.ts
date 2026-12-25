import { buildRawDesktopAudioConstraints } from '../utils/captureStability';

export type NativeAudioPipeChannel = 'game' | 'mic';

interface ActivePipeStream {
  channel: NativeAudioPipeChannel;
  mediaStream: MediaStream;
  audioCtx: AudioContext;
  sourceNode: MediaStreamAudioSourceNode;
  processorNode: ScriptProcessorNode;
  silentGain: GainNode;
  ownsMediaStream: boolean;
}

/**
 * Streams untouched, bit-exact 48 kHz Stereo 16-bit PCM (`s16le`) from Electron's native
 * OS WASAPI desktop loopback (and optional microphone) directly into the native Electron
 * local TCP loopback socket feeding FFmpeg — giving Windows/macOS Native GPU Capture & Streaming
 * crystal-clear native game sound with ZERO virtual audio cables (no VB-Cable / Stereo Mix needed).
 */
export class NativeWasapiAudioPipe {
  private pipes = new Map<NativeAudioPipeChannel, ActivePipeStream>();
  private running = false;

  async start(opts: {
    captureGameAudio: boolean;
    captureMicAudio: boolean;
    existingGameStream?: MediaStream | null;
    existingMicStream?: MediaStream | null;
    micDeviceId?: string;
    primaryScreenSourceId?: string;
  }): Promise<{
    ok: boolean;
    gamePort: number | null;
    micPort: number | null;
    error?: string;
  }> {
    await this.stop();
    const api = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (!api?.isNativeDesktop || !api.openNativeAudioPipe || !api.writeNativeAudioPcm) {
      return { ok: false, gamePort: null, micPort: null, error: 'Native audio pipe unavailable.' };
    }

    let gamePort: number | null = null;
    let micPort: number | null = null;
    this.running = true;

    try {
      if (opts.captureGameAudio) {
        let gameStream: MediaStream | null = null;
        let ownsGameStream = false;

        if (opts.existingGameStream && opts.existingGameStream.getAudioTracks().length > 0) {
          gameStream = new MediaStream(opts.existingGameStream.getAudioTracks());
        } else {
          // Acquire raw Windows WASAPI loopback audio directly via Electron display-media loopback
          if (opts.primaryScreenSourceId && api.selectCaptureSource) {
            await api.selectCaptureSource(opts.primaryScreenSourceId).catch(() => {});
          }
          const rawAudioConstraints = buildRawDesktopAudioConstraints(true);
          const grabbed = await navigator.mediaDevices.getDisplayMedia({
            video: { width: { ideal: 64 }, height: { ideal: 64 }, frameRate: { ideal: 1, max: 5 } },
            audio: rawAudioConstraints,
          });
          // Immediately stop the tiny dummy video track — FFmpeg ddagrab captures video in GPU VRAM!
          for (const vt of grabbed.getVideoTracks()) {
            vt.stop();
          }
          if (grabbed.getAudioTracks().length > 0) {
            for (const at of grabbed.getAudioTracks()) {
              try {
                await at.applyConstraints(rawAudioConstraints);
              } catch {
                // ignore if driver locks loopback constraints
              }
            }
            gameStream = new MediaStream(grabbed.getAudioTracks());
            ownsGameStream = true;
          }
        }

        if (gameStream && gameStream.getAudioTracks().length > 0) {
          const pipeRes = await api.openNativeAudioPipe({ channel: 'game' });
          if (pipeRes?.ok && pipeRes.port) {
            gamePort = pipeRes.port;
            await this.attachPcmPump('game', gameStream, ownsGameStream);
          } else if (ownsGameStream) {
            gameStream.getTracks().forEach((t) => t.stop());
          }
        }
      }

      if (opts.captureMicAudio) {
        let micStream: MediaStream | null = null;
        let ownsMicStream = false;

        if (opts.existingMicStream && opts.existingMicStream.getAudioTracks().length > 0) {
          micStream = new MediaStream(opts.existingMicStream.getAudioTracks());
        } else {
          const grabbedMic = await navigator.mediaDevices.getUserMedia({
            audio: {
              deviceId: opts.micDeviceId ? { ideal: opts.micDeviceId } : undefined,
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: false,
              channelCount: { ideal: 2 },
              sampleRate: { ideal: 48000 },
            },
            video: false,
          });
          if (grabbedMic.getAudioTracks().length > 0) {
            micStream = grabbedMic;
            ownsMicStream = true;
          }
        }

        if (micStream && micStream.getAudioTracks().length > 0) {
          const pipeRes = await api.openNativeAudioPipe({ channel: 'mic' });
          if (pipeRes?.ok && pipeRes.port) {
            micPort = pipeRes.port;
            await this.attachPcmPump('mic', micStream, ownsMicStream, opts.micDeviceId);
          } else if (ownsMicStream) {
            micStream.getTracks().forEach((t) => t.stop());
          }
        }
      }

      return {
        ok: Boolean(gamePort || micPort || (!opts.captureGameAudio && !opts.captureMicAudio)),
        gamePort,
        micPort,
      };
    } catch (err) {
      await this.stop();
      return {
        ok: false,
        gamePort: null,
        micPort: null,
        error: err instanceof Error ? err.message : 'Unable to start native WASAPI audio pipe.',
      };
    }
  }

  private async attachPcmPump(
    channel: NativeAudioPipeChannel,
    mediaStream: MediaStream,
    ownsMediaStream: boolean,
    micDeviceId?: string
  ): Promise<void> {
    const api = window.kexoDesktop;
    if (!api?.writeNativeAudioPcm) return;

    const audioCtx = new AudioContext({
      sampleRate: 48000,
      latencyHint: 'playback',
    });
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume().catch(() => {});
    }

    let currentStream = mediaStream;
    let currentOwnsStream = ownsMediaStream;
    let sourceNode = audioCtx.createMediaStreamSource(currentStream);
    // 1024 frames @ 48 kHz = ~21.3 ms per packet (~4 KB IPC chunk, ultra-stable under DX12 load)
    const processorNode = audioCtx.createScriptProcessor(1024, 2, 2);
    const silentGain = audioCtx.createGain();
    silentGain.gain.value = 0;

    // Pre-allocate stereo s16le buffer once per channel to eliminate 47 allocs/sec GC jitter
    let pcmInt16 = new Int16Array(1024 * 2);
    let pcmBytes = new Uint8Array(pcmInt16.buffer, pcmInt16.byteOffset, pcmInt16.byteLength);

    processorNode.onaudioprocess = (event) => {
      if (!this.running) return;
      const input = event.inputBuffer;
      const frames = input.length;
      const neededSamples = frames * 2;
      if (pcmInt16.length !== neededSamples) {
        pcmInt16 = new Int16Array(neededSamples);
        pcmBytes = new Uint8Array(pcmInt16.buffer, pcmInt16.byteOffset, pcmInt16.byteLength);
      }
      const ch0 = input.getChannelData(0);
      const ch1 = input.numberOfChannels > 1 ? input.getChannelData(1) : ch0;
      for (let i = 0; i < frames; i++) {
        const rawL = ch0[i];
        const rawR = ch1[i];
        const l = Number.isFinite(rawL) ? Math.max(-1, Math.min(1, rawL)) : 0;
        const r = Number.isFinite(rawR) ? Math.max(-1, Math.min(1, rawR)) : 0;
        pcmInt16[i * 2] = l < 0 ? l * 0x8000 : l * 0x7fff;
        pcmInt16[i * 2 + 1] = r < 0 ? r * 0x8000 : r * 0x7fff;
      }
      api.writeNativeAudioPcm?.(channel, pcmBytes);
    };

    sourceNode.connect(processorNode);
    processorNode.connect(silentGain);
    silentGain.connect(audioCtx.destination);

    // Watchdog: auto-resume AudioContext if Windows suspends it on HDMI/DP audio endpoint switch
    const onStateChange = () => {
      if (this.running && audioCtx.state === 'suspended') {
        void audioCtx.resume().catch(() => {});
      }
    };
    audioCtx.addEventListener('statechange', onStateChange);

    // Hot-plug recovery: if a USB headset/mic briefly disconnects mid-recording, re-acquire default/target mic automatically
    const bindMicHotplug = (streamToWatch: MediaStream) => {
      if (channel !== 'mic') return;
      const track = streamToWatch.getAudioTracks()[0];
      if (!track) return;
      track.addEventListener(
        'ended',
        () => {
          if (!this.running) return;
          window.setTimeout(async () => {
            if (!this.running) return;
            try {
              const replacement = await navigator.mediaDevices.getUserMedia({
                audio: {
                  deviceId: micDeviceId ? { ideal: micDeviceId } : undefined,
                  echoCancellation: false,
                  noiseSuppression: false,
                  autoGainControl: false,
                  channelCount: { ideal: 2 },
                  sampleRate: { ideal: 48000 },
                },
                video: false,
              });
              if (!this.running) {
                replacement.getTracks().forEach((t) => t.stop());
                return;
              }
              if (replacement.getAudioTracks().length > 0) {
                try {
                  sourceNode.disconnect();
                } catch {
                  // ignore
                }
                if (currentOwnsStream) {
                  currentStream.getTracks().forEach((t) => t.stop());
                }
                currentStream = replacement;
                currentOwnsStream = true;
                sourceNode = audioCtx.createMediaStreamSource(currentStream);
                sourceNode.connect(processorNode);
                const pipeEntry = this.pipes.get(channel);
                if (pipeEntry) {
                  pipeEntry.mediaStream = currentStream;
                  pipeEntry.sourceNode = sourceNode;
                  pipeEntry.ownsMediaStream = true;
                }
                bindMicHotplug(currentStream);
              }
            } catch {
              // Main process comfort-silence watchdog keeps FFmpeg audio clock alive until mic returns
            }
          }, 850);
        },
        { once: true }
      );
    };
    bindMicHotplug(currentStream);

    this.pipes.set(channel, {
      channel,
      mediaStream: currentStream,
      audioCtx,
      sourceNode,
      processorNode,
      silentGain,
      ownsMediaStream: currentOwnsStream,
    });
  }

  async stop(): Promise<void> {
    this.running = false;
    for (const pipe of this.pipes.values()) {
      try {
        pipe.processorNode.onaudioprocess = null;
        pipe.sourceNode.disconnect();
        pipe.processorNode.disconnect();
        pipe.silentGain.disconnect();
        await pipe.audioCtx.close().catch(() => {});
        if (pipe.ownsMediaStream) {
          pipe.mediaStream.getTracks().forEach((t) => t.stop());
        }
      } catch {
        // ignore cleanup errors
      }
    }
    this.pipes.clear();
    const api = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (api?.closeNativeAudioPipes) {
      await api.closeNativeAudioPipes().catch(() => {});
    }
  }
}
