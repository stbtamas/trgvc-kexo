import { buildRawDesktopAudioConstraints } from '../utils/captureStability';

export type NativeAudioPipeChannel = 'game' | 'mic';

interface ActivePipeStream {
  channel: NativeAudioPipeChannel;
  mediaStream: MediaStream;
  audioCtx: AudioContext;
  sourceNode: MediaStreamAudioSourceNode;
  pumpNode: AudioNode;
  workletNode: AudioWorkletNode | null;
  legacyProcessorNode: ScriptProcessorNode | null;
  workletBlobUrl: string | null;
  silentGain: GainNode;
  ownsMediaStream: boolean;
}

const KEXO_PCM_WORKLET_NAME = 'kexo-wasapi-pcm-worklet';
const KEXO_PCM_WORKLET_SOURCE = `
class KexoWasapiPcmWorklet extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetFrames = 1024;
    this.writeIndex = 0;
    this.ring = new Int16Array(this.targetFrames * 2);
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0 || !input[0]) {
      return true;
    }
    const ch0 = input[0];
    const ch1 = input.length > 1 && input[1] ? input[1] : ch0;
    const frames = ch0.length;
    for (let i = 0; i < frames; i++) {
      const rawL = ch0[i];
      const rawR = ch1[i];
      const l = rawL === rawL ? (rawL < -1 ? -1 : rawL > 1 ? 1 : rawL) : 0;
      const r = rawR === rawR ? (rawR < -1 ? -1 : rawR > 1 ? 1 : rawR) : 0;
      this.ring[this.writeIndex++] = l < 0 ? l * 0x8000 : l * 0x7fff;
      this.ring[this.writeIndex++] = r < 0 ? r * 0x8000 : r * 0x7fff;
      if (this.writeIndex >= this.ring.length) {
        const out = new Int16Array(this.ring);
        this.port.postMessage(out.buffer, [out.buffer]);
        this.writeIndex = 0;
      }
    }
    return true;
  }
}
registerProcessor('${KEXO_PCM_WORKLET_NAME}', KexoWasapiPcmWorklet);
`;

/**
 * Streams untouched, bit-exact 48 kHz Stereo 16-bit PCM (`s16le`) from Electron's native
 * OS WASAPI desktop loopback (and optional microphone) directly into the native Electron
 * local TCP loopback socket feeding FFmpeg — giving Windows/macOS Native GPU Capture & Streaming
 * crystal-clear native game sound with ZERO virtual audio cables (no VB-Cable / Stereo Mix needed).
 *
 * Uses a real-time `AudioWorkletNode` on the dedicated WebAudio rendering thread so main-thread
 * UI renders or V8 GC cycles never introduce audio packet jitter or long-session A/V drift.
 */
export class NativeWasapiAudioPipe {
  private pipes = new Map<NativeAudioPipeChannel, ActivePipeStream>();
  private running = false;

  async start(opts: {
    captureGameAudio: boolean;
    captureMicAudio: boolean;
    existingGameStream?: MediaStream | null;
    ownsExistingGameStream?: boolean;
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

    const withTimeout = <T>(promise: Promise<T>, ms: number): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        const timer = window.setTimeout(() => reject(new Error('Audio loopback timeout')), ms);
        promise
          .then((val) => {
            window.clearTimeout(timer);
            resolve(val);
          })
          .catch((err) => {
            window.clearTimeout(timer);
            reject(err);
          });
      });

    try {
      if (opts.captureGameAudio) {
        let gameStream: MediaStream | null = null;
        let ownsGameStream = false;

        if (opts.existingGameStream && opts.existingGameStream.getAudioTracks().length > 0) {
          gameStream = new MediaStream(opts.existingGameStream.getAudioTracks());
          ownsGameStream = Boolean(opts.ownsExistingGameStream);
        } else {
          // Acquire raw Windows WASAPI loopback audio via Electron display-media loopback,
          // with automatic gesture-free `chromeMediaSource: 'desktop'` fallback when triggered
          // via F9 in-game global hotkey or after async IPC checks expire userActivation!
          const rawAudioConstraints = buildRawDesktopAudioConstraints(true);
          let grabbed: MediaStream | null = null;
          try {
            if (opts.primaryScreenSourceId && api.selectCaptureSource) {
              await api.selectCaptureSource(opts.primaryScreenSourceId).catch(() => {});
            } else if (api.prepareAudioLoopback) {
              await api.prepareAudioLoopback().catch(() => {});
            }
            grabbed = await withTimeout(
              navigator.mediaDevices.getDisplayMedia({
                video: { width: { ideal: 64 }, height: { ideal: 64 }, frameRate: { ideal: 1, max: 5 } },
                audio: rawAudioConstraints,
              }),
              2500
            );
          } catch {
            // Fallback for F9 hotkey / expired transient userActivation in Electron
            try {
              const legacyDesktopConstraints = {
                audio: {
                  mandatory: {
                    chromeMediaSource: 'desktop',
                  },
                },
                video: {
                  mandatory: {
                    chromeMediaSource: 'desktop',
                    maxWidth: 64,
                    maxHeight: 64,
                    maxFrameRate: 1,
                  },
                },
              } as unknown as MediaStreamConstraints;
              grabbed = await withTimeout(
                navigator.mediaDevices.getUserMedia(legacyDesktopConstraints),
                2500
              );
            } catch {
              grabbed = null;
            }
          }

          if (grabbed) {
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
        } else if (navigator.mediaDevices?.getUserMedia) {
          try {
            const grabbedMic = await new Promise<MediaStream>((resolve, reject) => {
              const timer = setTimeout(() => reject(new Error('Mic capture timeout')), 2000);
              navigator.mediaDevices
                .getUserMedia({
                  audio: {
                    deviceId: opts.micDeviceId ? { ideal: opts.micDeviceId } : undefined,
                    echoCancellation: false,
                    noiseSuppression: false,
                    autoGainControl: false,
                    channelCount: { ideal: 2 },
                    sampleRate: { ideal: 48000 },
                  },
                  video: false,
                })
                .then(
                  (stream) => {
                    clearTimeout(timer);
                    resolve(stream);
                  },
                  (err) => {
                    clearTimeout(timer);
                    reject(err);
                  }
                );
            });
            if (grabbedMic.getAudioTracks().length > 0) {
              micStream = grabbedMic;
              ownsMicStream = true;
            }
          } catch {
            // Do not abort desktop/game recording if microphone is unplugged or denied
            micStream = null;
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
      await Promise.race([
        audioCtx.resume().catch(() => {}),
        new Promise<void>((resolve) => setTimeout(resolve, 450)),
      ]);
    }

    let currentStream = mediaStream;
    let currentOwnsStream = ownsMediaStream;
    let sourceNode = audioCtx.createMediaStreamSource(currentStream);
    const silentGain = audioCtx.createGain();
    silentGain.gain.value = 0;

    let workletNode: AudioWorkletNode | null = null;
    let legacyProcessorNode: ScriptProcessorNode | null = null;
    let workletBlobUrl: string | null = null;
    let pumpNode: AudioNode;

    // Preferred path: dedicated off-main-thread AudioWorkletProcessor (~21.3ms 1024-frame chunks)
    if (
      typeof AudioWorkletNode !== 'undefined' &&
      audioCtx.audioWorklet &&
      typeof Blob !== 'undefined' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'
    ) {
      try {
        const blob = new Blob([KEXO_PCM_WORKLET_SOURCE], { type: 'application/javascript' });
        workletBlobUrl = URL.createObjectURL(blob);
        await Promise.race([
          audioCtx.audioWorklet.addModule(workletBlobUrl),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('AudioWorklet timeout')), 1200)
          ),
        ]);
        workletNode = new AudioWorkletNode(audioCtx, KEXO_PCM_WORKLET_NAME, {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [2],
          channelCount: 2,
          channelCountMode: 'explicit',
        });
        workletNode.port.onmessage = (ev: MessageEvent<ArrayBuffer>) => {
          if (!this.running || !ev.data) return;
          api.writeNativeAudioPcm?.(channel, new Uint8Array(ev.data));
        };
      } catch {
        if (workletBlobUrl) {
          try {
            URL.revokeObjectURL(workletBlobUrl);
          } catch {
            // ignore
          }
          workletBlobUrl = null;
        }
        workletNode = null;
      }
    }

    if (workletNode) {
      pumpNode = workletNode;
    } else {
      // Automatic fallback if AudioWorklet module loading is blocked by CSP or older runtime
      legacyProcessorNode = audioCtx.createScriptProcessor(1024, 2, 2);
      let pcmInt16 = new Int16Array(1024 * 2);
      let pcmBytes = new Uint8Array(pcmInt16.buffer, pcmInt16.byteOffset, pcmInt16.byteLength);
      legacyProcessorNode.onaudioprocess = (event) => {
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
      pumpNode = legacyProcessorNode;
    }

    sourceNode.connect(pumpNode);
    pumpNode.connect(silentGain);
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
                sourceNode.connect(pumpNode);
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
      pumpNode,
      workletNode,
      legacyProcessorNode,
      workletBlobUrl,
      silentGain,
      ownsMediaStream: currentOwnsStream,
    });
  }

  async stop(): Promise<void> {
    this.running = false;
    for (const pipe of this.pipes.values()) {
      try {
        if (pipe.workletNode) {
          pipe.workletNode.port.onmessage = null;
        }
        if (pipe.legacyProcessorNode) {
          pipe.legacyProcessorNode.onaudioprocess = null;
        }
        if (pipe.workletBlobUrl) {
          try {
            URL.revokeObjectURL(pipe.workletBlobUrl);
          } catch {
            // ignore
          }
        }
        pipe.sourceNode.disconnect();
        pipe.pumpNode.disconnect();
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
