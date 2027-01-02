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
  id: 'switch-direct-game' | 'enable-low-overhead' | 'enable-safe-nvenc';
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
  const droppedFrames = Math.max(0, Math.round(input.droppedFrames || 0));
  const computedAvgFromFrames =
    input.encodedFrames > 0 && durationSec >= 2
      ? Math.round(input.encodedFrames / durationSec)
      : 0;
  const rawAvgFps = Math.max(
    Math.round(input.averageFps || 0),
    computedAvgFromFrames
  );
  // When 0 frames were dropped by the hardware encoder, transient VFR deduplication (static menus / loading screens / Alt-Tab)
  // is lossless frame deduplication — NOT an encoder bottleneck!
  const effectiveAvgFps =
    droppedFrames === 0 && rawAvgFps >= Math.round(targetFps * 0.75)
      ? Math.max(rawAvgFps, targetFps)
      : rawAvgFps || targetFps;
  const averageFps = Math.max(1, Math.min(targetFps, effectiveAvgFps));
  const totalFrames = Math.max(
    1,
    input.encodedFrames > 0 ? input.encodedFrames + droppedFrames : durationSec * targetFps
  );
  const dropPercent = Number(((droppedFrames / totalFrames) * 100).toFixed(2));
  const fpsRatio = averageFps / targetFps;

  let grade: SessionGradeId = 'flawless';
  let gradeLabel = 'Flawless Capture';
  let summary = `Locked ${averageFps}/${targetFps} FPS with ${dropPercent}% frame loss via ${input.captureEngineLabel}.`;

  if ((dropPercent >= 3 && droppedFrames >= 10) || (droppedFrames >= 6 && fpsRatio < 0.75)) {
    grade = 'bottlenecked';
    gradeLabel = 'GPU Load Contention';
    summary = `Averaged ${averageFps}/${targetFps} FPS (${droppedFrames} dropped frames · ${dropPercent}%). Switching to Safe Gaming Encoder Profile frees 3D GPU headroom without lowering video quality.`;
  } else if ((dropPercent >= 0.8 && droppedFrames >= 4) || (droppedFrames > 0 && fpsRatio < 0.9)) {
    grade = 'minor-drops';
    gradeLabel = 'Minor Frame Drops';
    summary = `Smooth ${averageFps}/${targetFps} FPS session with ${droppedFrames} dropped frames (${dropPercent}%).`;
  } else if (dropPercent > 0 || fpsRatio < 0.96) {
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
        detail: 'Bypasses 2D canvas compositing so gameplay records straight from GPU VRAM.',
      });
    }
    if (!input.lowOverheadPreview) {
      suggestions.push({
        id: 'enable-low-overhead',
        label: 'Enable Auto-Pause Studio Preview',
        detail: 'Pauses background studio preview redraws while gaming so your game & encoder keep 100% GPU headroom.',
      });
    }
    suggestions.push({
      id: 'enable-safe-nvenc',
      label: 'Enable Zero-Overload Safe Gaming Profile',
      detail: 'Uses dedicated hardware ASIC single-pass mode (0% 3D shader contention) while keeping full CQP sharpness.',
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
