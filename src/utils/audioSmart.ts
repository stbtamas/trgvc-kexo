/**
 * Smart Broadcast Audio helpers:
 * - Voice Auto-Ducking: smoothly dips desktop/game audio whenever the creator speaks into the mic.
 * - Split Track Stem naming: saves an isolated Microphone-only stem alongside the main video file.
 */

export const DUCKING_MIC_THRESHOLD = 0.085;

/**
 * Returns the linear multiplier [0.1, 1.0] to apply to Desktop / Game Audio
 * based on live microphone peak level [0..1] and user ducking attenuation in dB (e.g., -9 dB).
 */
export function computeDuckingGainLinear(opts: {
  micPeak: number;
  enabled: boolean;
  duckAmountDb: number;
  micMuted?: boolean;
  threshold?: number;
}): number {
  if (!opts.enabled || opts.micMuted) return 1.0;
  const threshold = opts.threshold ?? DUCKING_MIC_THRESHOLD;
  if (!Number.isFinite(opts.micPeak) || opts.micPeak <= threshold) {
    return 1.0;
  }
  const clampedDb = Math.max(-24, Math.min(-2, opts.duckAmountDb || -9));
  const targetMinGain = Math.pow(10, clampedDb / 20);
  // Smooth knee between threshold and threshold + 0.16 so quiet breaths don't slam game audio
  const intensity = Math.min(1, (opts.micPeak - threshold) / 0.16);
  const gain = 1.0 - intensity * (1.0 - targetMinGain);
  return Number(Math.max(0.06, Math.min(1.0, gain)).toFixed(4));
}

export function buildIsolatedMicTrackFilename(videoFilename: string): string {
  const base = videoFilename.replace(/\.[^.]+$/, '');
  return `${base}_MicTrack.webm`;
}

export function formatAudioPipelineSummary(opts: {
  duckingEnabled: boolean;
  duckAmountDb: number;
  splitTracksEnabled: boolean;
}): string {
  const parts = ['48 kHz · 320 kbps'];
  if (opts.duckingEnabled) {
    parts.push(`Auto-Duck ${opts.duckAmountDb} dB`);
  }
  if (opts.splitTracksEnabled) {
    parts.push('Split Mic Stem');
  }
  return parts.join(' · ');
}
