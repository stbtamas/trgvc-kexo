export type ReadinessStatus = 'pass' | 'warn' | 'fail';

export type ReadinessFixAction =
  | 'pick-source'
  | 'enable-audio'
  | 'pick-ssd'
  | 'enable-direct-mode'
  | 'select-ffmpeg-audio';

export interface ReadinessCheckItem {
  id: string;
  label: string;
  detail: string;
  status: ReadinessStatus;
  fixAction?: ReadinessFixAction;
  fixLabel?: string;
}

export interface RecordingReadinessReport {
  status: 'ready' | 'warning' | 'action-needed';
  passCount: number;
  totalCount: number;
  checks: ReadinessCheckItem[];
}

export interface EvaluateRecordingReadinessInput {
  displayLive: boolean;
  hasDesktopAudio: boolean;
  recordSystemAudio: boolean;
  recordMicAudio: boolean;
  micLive: boolean;
  captureMode: 'direct-game' | 'scene-compositor' | 'native-gpu-ffmpeg';
  isNativeDesktop: boolean;
  hasDiskFolderSelected: boolean;
  diskFolderLabel: string;
  selectedNativeAudioDevice?: string;
  supportsWebCodecs: boolean;
  lowOverheadPreview: boolean;
}

export function evaluateRecordingReadiness(
  input: EvaluateRecordingReadinessInput
): RecordingReadinessReport {
  const checks: ReadinessCheckItem[] = [];

  // 1. Video source
  if (input.captureMode === 'native-gpu-ffmpeg') {
    checks.push({
      id: 'video-source',
      label: 'Video Capture',
      detail: input.isNativeDesktop
        ? 'Native DXGI / FFmpeg direct desktop GPU capture armed'
        : 'Native FFmpeg GPU capture requires the Desktop app',
      status: input.isNativeDesktop ? 'pass' : 'fail',
      fixAction: input.isNativeDesktop ? undefined : 'enable-direct-mode',
      fixLabel: input.isNativeDesktop ? undefined : 'Switch to Direct Game',
    });
  } else if (input.displayLive) {
    checks.push({
      id: 'video-source',
      label: 'Video Source',
      detail: 'Live game / display feed connected',
      status: 'pass',
    });
  } else {
    checks.push({
      id: 'video-source',
      label: 'Video Source',
      detail: input.isNativeDesktop
        ? 'No game selected yet — will auto-attach on Record, or pick now'
        : 'Pick a game window or monitor before recording',
      status: input.isNativeDesktop ? 'warn' : 'fail',
      fixAction: 'pick-source',
      fixLabel: 'Pick Game',
    });
  }

  // 2. Game / System Audio
  if (input.captureMode === 'native-gpu-ffmpeg') {
    const hasDshow = Boolean(input.selectedNativeAudioDevice?.trim());
    checks.push({
      id: 'game-audio',
      label: 'Game & System Audio',
      detail: hasDshow
        ? `DirectShow audio: ${input.selectedNativeAudioDevice}`
        : 'No FFmpeg audio device selected (recording will be video-only)',
      status: hasDshow ? 'pass' : 'warn',
      fixAction: hasDshow ? undefined : 'select-ffmpeg-audio',
      fixLabel: hasDshow ? undefined : 'Auto-Pick Audio',
    });
  } else if (!input.recordSystemAudio) {
    checks.push({
      id: 'game-audio',
      label: 'Game & System Audio',
      detail: 'System audio recording is turned OFF',
      status: 'warn',
      fixAction: 'enable-audio',
      fixLabel: 'Enable Audio',
    });
  } else if (input.displayLive && !input.hasDesktopAudio) {
    checks.push({
      id: 'game-audio',
      label: 'Game & System Audio',
      detail: 'Active capture has no audio track — re-pick a screen/window with audio',
      status: 'fail',
      fixAction: 'pick-source',
      fixLabel: 'Re-pick with Audio',
    });
  } else {
    checks.push({
      id: 'game-audio',
      label: 'Game & System Audio',
      detail: input.displayLive
        ? 'Live game & desktop audio track active'
        : 'Armed — loopback audio will attach when capture starts',
      status: 'pass',
    });
  }

  // 3. SSD Destination
  checks.push({
    id: 'ssd-folder',
    label: 'SSD Save Folder',
    detail: input.hasDiskFolderSelected
      ? input.diskFolderLabel
      : 'No dedicated SSD folder selected yet',
    status: input.hasDiskFolderSelected ? 'pass' : 'warn',
    fixAction: input.hasDiskFolderSelected ? undefined : 'pick-ssd',
    fixLabel: input.hasDiskFolderSelected ? undefined : 'Choose SSD',
  });

  // 4. GPU Encoder & FPS Pacing
  const zeroCopyReady =
    input.captureMode === 'direct-game' || input.captureMode === 'native-gpu-ffmpeg';
  checks.push({
    id: 'gpu-engine',
    label: 'GPU & FPS Optimization',
    detail:
      zeroCopyReady && input.lowOverheadPreview
        ? input.supportsWebCodecs || input.captureMode === 'native-gpu-ffmpeg'
          ? 'Zero-copy GPU pipeline + Low-Overhead Preview active'
          : 'Zero-copy capture active (MediaRecorder fallback)'
        : 'Studio Scene compositor active — higher GPU/CPU usage than Direct Game mode',
    status: zeroCopyReady && input.lowOverheadPreview ? 'pass' : 'warn',
    fixAction: zeroCopyReady && input.lowOverheadPreview ? undefined : 'enable-direct-mode',
    fixLabel: zeroCopyReady && input.lowOverheadPreview ? undefined : 'Optimize FPS',
  });

  const passCount = checks.filter((c) => c.status === 'pass').length;
  const hasFail = checks.some((c) => c.status === 'fail');
  const hasWarn = checks.some((c) => c.status === 'warn');

  return {
    status: hasFail ? 'action-needed' : hasWarn ? 'warning' : 'ready',
    passCount,
    totalCount: checks.length,
    checks,
  };
}

export interface SsdBenchmarkVerdict {
  writeMBps: number;
  tier: 'nvme-ultra' | 'ssd-pro' | 'sata-solid' | 'slow-drive';
  maxProfile: string;
  summary: string;
}

export function evaluateSsdBenchmarkVerdict(writeMBps: number): SsdBenchmarkVerdict {
  const speed = Math.max(0, Number((writeMBps || 0).toFixed(1)));
  if (speed >= 350) {
    return {
      writeMBps: speed,
      tier: 'nvme-ultra',
      maxProfile: '8K 120 FPS / Dual-Canvas Ready',
      summary: `${speed} MB/s sustained write — zero disk bottleneck for 4K/8K high-bitrate capture.`,
    };
  }
  if (speed >= 120) {
    return {
      writeMBps: speed,
      tier: 'ssd-pro',
      maxProfile: '4K 60 FPS & 1440p 120 FPS Ready',
      summary: `${speed} MB/s sustained write — ideal for 1440p/4K 60-120 FPS gameplay.`,
    };
  }
  if (speed >= 45) {
    return {
      writeMBps: speed,
      tier: 'sata-solid',
      maxProfile: '1440p 60 FPS Ready',
      summary: `${speed} MB/s sustained write — handles up to 50 Mbps 1440p60 smoothly.`,
    };
  }
  return {
    writeMBps: speed,
    tier: 'slow-drive',
    maxProfile: '1080p 60 FPS Recommended',
    summary: `${speed} MB/s write speed — select an NVMe/SATA SSD folder for 1440p/4K recording.`,
  };
}

export interface StreamResilienceReport {
  grade: 'excellent' | 'good' | 'degraded' | 'critical';
  label: string;
  recommendedBitrateKbps: number | null;
  advice: string | null;
}

export function evaluateStreamResilience(input: {
  targetBitrateKbps: number;
  actualBitrateKbps: number;
  packetLossPct: number;
  rttMs: number;
  droppedFramesPct: number;
}): StreamResilienceReport {
  const target = Math.max(1500, input.targetBitrateKbps || 6000);
  const ratio = target > 0 ? input.actualBitrateKbps / target : 1;

  if (input.packetLossPct >= 5 || input.droppedFramesPct >= 5 || (input.actualBitrateKbps > 0 && ratio < 0.55)) {
    return {
      grade: 'critical',
      label: 'Congested',
      recommendedBitrateKbps: Math.max(2500, Math.round((target * 0.65) / 500) * 500),
      advice: 'Network or encoder congestion detected — drop bitrate by 35% to eliminate buffering.',
    };
  }
  if (input.packetLossPct >= 1.5 || input.rttMs >= 160 || input.droppedFramesPct >= 1.5 || (input.actualBitrateKbps > 0 && ratio < 0.8)) {
    return {
      grade: 'degraded',
      label: 'Unstable',
      recommendedBitrateKbps: Math.max(3000, Math.round((target * 0.8) / 500) * 500),
      advice: 'Minor upload jitter — stepping bitrate down 20% stabilizes stream pacing.',
    };
  }
  if (input.rttMs >= 80 || input.droppedFramesPct >= 0.3) {
    return {
      grade: 'good',
      label: 'Stable',
      recommendedBitrateKbps: null,
      advice: null,
    };
  }
  return {
    grade: 'excellent',
    label: 'Optimal',
    recommendedBitrateKbps: null,
    advice: null,
  };
}

/**
 * Picks the best Windows DirectShow loopback audio device (game/desktop audio) over raw microphones.
 */
export function selectPreferredWindowsAudioDevice(devices: string[]): string | null {
  if (!Array.isArray(devices) || devices.length === 0) return null;
  const cleaned = devices.map((d) => String(d || '').trim()).filter(Boolean);
  if (cleaned.length === 0) return null;

  const priorityPatterns = [
    /virtual-audio-capturer/i,
    /stereo mix/i,
    /what u hear/i,
    /wave link.*stream|wave link.*system/i,
    /steelseries sonar.*gaming|sonar.*stream/i,
    /voicemeeter.*output/i,
    /cable output/i,
    /loopback/i,
  ];

  for (const rx of priorityPatterns) {
    const match = cleaned.find((d) => rx.test(d));
    if (match) return match;
  }

  return cleaned[0];
}
