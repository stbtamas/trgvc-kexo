import { RecordingChapter, StudioSettings } from '../types/studio';

export type SessionGradeId = 'flawless' | 'smooth' | 'minor-drops' | 'bottlenecked';

export interface SessionDebriefInput {
  recordingId: string;
  title: string;
  gameName: string;
  durationSec: number;
  sizeBytes: number;
  resolution: string;
  targetFps: number;
  averageFps: number;
  droppedFrames: number;
  encodedFrames: number;
  writeRateMBps: number;
  captureEngineLabel: string;
  savedPathHint: string;
  chapters: RecordingChapter[];
  lowOverheadPreview: boolean;
  captureMode: StudioSettings['recordingCaptureMode'];
}

export interface SessionDebriefAction {
  id: 'switch-direct-game' | 'enable-low-overhead' | 'lower-bitrate' | 'open-autoconfig';
  label: string;
  detail: string;
}

export interface SessionDebriefReport {
  recordingId: string;
  title: string;
  gameName: string;
  durationSec: number;
  sizeBytes: number;
  resolution: string;
  targetFps: number;
  averageFps: number;
  droppedFrames: number;
  dropPercent: number;
  writeRateMBps: number;
  captureEngineLabel: string;
  savedPathHint: string;
  chapters: RecordingChapter[];
  grade: SessionGradeId;
  gradeLabel: string;
  summary: string;
  suggestions: SessionDebriefAction[];
}

export function clampSyncOffsetMs(ms: number): number {
  if (!Number.isFinite(ms)) return 0;
  return Math.max(0, Math.min(500, Math.round(ms)));
}

export function peakLinearToDb(linear: number): number {
  if (!Number.isFinite(linear) || linear <= 0.0001) return -60;
  const db = 20 * Math.log10(Math.min(1, linear));
  return Math.max(-60, Math.min(0, Number(db.toFixed(1))));
}

export function buildSessionDebriefReport(input: SessionDebriefInput): SessionDebriefReport {
  const durationSec = Math.max(1, Math.round(input.durationSec || 1));
  const targetFps = Math.max(24, Math.round(input.targetFps || 60));
  const averageFps = Math.max(1, Math.min(targetFps, Math.round(input.averageFps || targetFps)));
  const totalFrames = Math.max(
    1,
    input.encodedFrames > 0 ? input.encodedFrames + input.droppedFrames : durationSec * targetFps
  );
  const droppedFrames = Math.max(0, Math.round(input.droppedFrames || 0));
  const dropPercent = Number(((droppedFrames / totalFrames) * 100).toFixed(2));
  const fpsRatio = averageFps / targetFps;

  let grade: SessionGradeId = 'flawless';
  let gradeLabel = 'Flawless Capture';
  let summary = `Locked ${averageFps}/${targetFps} FPS with ${dropPercent}% frame loss via ${input.captureEngineLabel}.`;

  if (dropPercent >= 3 || fpsRatio < 0.8) {
    grade = 'bottlenecked';
    gradeLabel = 'Encoder Bottleneck';
    summary = `Averaged ${averageFps}/${targetFps} FPS (${dropPercent}% drops). Optimizing capture mode or bitrate will recover full smoothness.`;
  } else if (dropPercent >= 0.8 || fpsRatio < 0.92) {
    grade = 'minor-drops';
    gradeLabel = 'Minor Frame Drops';
    summary = `Mostly smooth at ${averageFps}/${targetFps} FPS with ${droppedFrames} dropped frames (${dropPercent}%).`;
  } else if (dropPercent > 0 || fpsRatio < 0.98) {
    grade = 'smooth';
    gradeLabel = 'Smooth Session';
    summary = `Consistent ${averageFps}/${targetFps} FPS pacing (${dropPercent}% drops) written directly to storage.`;
  }

  const suggestions: SessionDebriefAction[] = [];
  if (grade === 'minor-drops' || grade === 'bottlenecked') {
    if (input.captureMode === 'scene-compositor') {
      suggestions.push({
        id: 'switch-direct-game',
        label: 'Switch to Direct Game Capture',
        detail: 'Bypasses 2D canvas compositing to reclaim GPU headroom during intense matches.',
      });
    }
    if (!input.lowOverheadPreview) {
      suggestions.push({
        id: 'enable-low-overhead',
        label: 'Enable Low-Overhead Preview',
        detail: 'Caps studio preview redraws while recording so your game keeps full FPS.',
      });
    }
    if (grade === 'bottlenecked') {
      suggestions.push({
        id: 'lower-bitrate',
        label: 'Reduce Recording Bitrate (-20%)',
        detail: 'Relieves encoder and SSD write pressure without noticeable clarity loss.',
      });
    }
    suggestions.push({
      id: 'open-autoconfig',
      label: 'Run Hardware Auto-Config',
      detail: 'Benchmark your GPU and SSD to pick the highest drop-free settings.',
    });
  }

  const computedWriteMBps =
    input.writeRateMBps > 0
      ? Number(input.writeRateMBps.toFixed(1))
      : Number(((input.sizeBytes / (1024 * 1024)) / durationSec).toFixed(1));

  return {
    recordingId: input.recordingId,
    title: input.title,
    gameName: input.gameName,
    durationSec,
    sizeBytes: Math.max(0, input.sizeBytes),
    resolution: input.resolution,
    targetFps,
    averageFps,
    droppedFrames,
    dropPercent,
    writeRateMBps: computedWriteMBps,
    captureEngineLabel: input.captureEngineLabel,
    savedPathHint: input.savedPathHint,
    chapters: input.chapters || [],
    grade,
    gradeLabel,
    summary,
    suggestions,
  };
}
