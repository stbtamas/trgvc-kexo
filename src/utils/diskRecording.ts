import { RecordingFormatId, StoragePresetId } from '../types/studio';
import { computeEffectiveBitrateKbps } from './gameDetection';

export type RecordingStorageMode = 'direct-disk' | 'opfs' | 'memory';

export type SegmentStrategyId =
  | 'unlimited-single'
  | 'safe-10gb'
  | 'safe-25gb'
  | 'safe-50gb'
  | 'fat32-4gb';

export interface SegmentStrategySpec {
  id: SegmentStrategyId;
  label: string;
  shortLabel: string;
  /** 0 = unlimited single file (>100 GB supported on NTFS / exFAT / APFS / ext4) */
  maxSegmentBytes: number;
  summary: string;
}

const GIB = 1024 * 1024 * 1024;

export const SEGMENT_STRATEGIES: SegmentStrategySpec[] = [
  {
    id: 'unlimited-single',
    label: 'Single File (>100 GB Unlimited)',
    shortLabel: 'Single >100 GB',
    maxSegmentBytes: 0,
    summary: 'Streams directly to one continuous NTFS/exFAT/APFS file past 100 GB with ~0 MB RAM backlog.',
  },
  {
    id: 'safe-25gb',
    label: 'Crash-Safe 25 GB Segments',
    shortLabel: '25 GB Parts',
    maxSegmentBytes: 25 * GIB,
    summary: 'Finalizes & flushes a playable file every 25 GB so power outages never risk earlier hours.',
  },
  {
    id: 'safe-10gb',
    label: 'Crash-Safe 10 GB Segments',
    shortLabel: '10 GB Parts',
    maxSegmentBytes: 10 * GIB,
    summary: 'Ideal for marathon sessions — easy to edit, upload, and immune to sudden crashes.',
  },
  {
    id: 'safe-50gb',
    label: 'Archive 50 GB Segments',
    shortLabel: '50 GB Parts',
    maxSegmentBytes: 50 * GIB,
    summary: 'Long uninterrupted 50 GB master reels for multi-hour 4K/2K archives.',
  },
  {
    id: 'fat32-4gb',
    label: 'FAT32 / USB-Safe 4 GB Parts',
    shortLabel: '4 GB Parts',
    maxSegmentBytes: Math.floor(3.9 * GIB),
    summary: 'Compatible with legacy FAT32 USB drives and older capture workflows.',
  },
];

export function getSegmentStrategy(id: SegmentStrategyId | undefined): SegmentStrategySpec {
  return SEGMENT_STRATEGIES.find((s) => s.id === id) || SEGMENT_STRATEGIES[0];
}

export function formatLargeBytes(bytes: number): string {
  const safe = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  if (safe < 1024) return `${Math.round(safe)} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(1)} KB`;
  if (safe < GIB) return `${(safe / (1024 * 1024)).toFixed(1)} MB`;
  if (safe < 1024 * GIB) return `${(safe / GIB).toFixed(2)} GB`;
  return `${(safe / (1024 * GIB)).toFixed(2)} TB`;
}

/**
 * Generates clean sequential part filenames for crash-safe multi-segment recordings.
 * Part 1 keeps the clean base filename; Part 2+ appends `_Part02`, `_Part03`, etc.
 */
export function buildSegmentFilename(baseFilename: string, segmentIndex: number): string {
  const clean = (baseFilename || 'Kexo_Recording.webm').trim();
  if (segmentIndex <= 1) return clean;
  const partSuffix = `_Part${String(segmentIndex).padStart(2, '0')}`;
  const dotIdx = clean.lastIndexOf('.');
  if (dotIdx <= 0) return `${clean}${partSuffix}`;
  return `${clean.slice(0, dotIdx)}${partSuffix}${clean.slice(dotIdx)}`;
}

export interface MarathonCapacityEstimate {
  effectiveVideoKbps: number;
  audioKbps: number;
  totalKbps: number;
  mbPerMinute: number;
  gbPerHour: number;
  hoursPer100Gb: number;
  hoursPer1Tb: number;
  recommendedTimesliceMs: number;
}

/**
 * Calculates accurate multi-hour / >100 GB / 1 TB storage budgets for any codec,
 * storage efficiency preset, and studio audio bitrate (320 kbps default).
 */
export function calculateMarathonCapacity(opts: {
  baseBitrateKbps: number;
  formatId: RecordingFormatId;
  preset: StoragePresetId;
  audioBitrateKbps?: number;
}): MarathonCapacityEstimate {
  const effectiveVideoKbps = computeEffectiveBitrateKbps(
    opts.baseBitrateKbps,
    opts.formatId,
    opts.preset
  );
  const audioKbps = opts.audioBitrateKbps ?? 320;
  const totalKbps = effectiveVideoKbps + audioKbps;
  const bytesPerSec = (totalKbps * 1000) / 8;
  const mbPerMinute = (bytesPerSec * 60) / (1024 * 1024);
  const gbPerHour = (bytesPerSec * 3600) / GIB;
  const hoursPer100Gb = gbPerHour > 0 ? 100 / gbPerHour : 0;
  const hoursPer1Tb = gbPerHour > 0 ? 1024 / gbPerHour : 0;
  // 1000ms timeslice minimizes write syscall overhead while keeping per-chunk RAM < ~4 MB even at 32 Mbps
  const recommendedTimesliceMs = totalKbps >= 25000 ? 1000 : 1500;

  return {
    effectiveVideoKbps,
    audioKbps,
    totalKbps,
    mbPerMinute: Number(mbPerMinute.toFixed(1)),
    gbPerHour: Number(gbPerHour.toFixed(2)),
    hoursPer100Gb: Number(hoursPer100Gb.toFixed(1)),
    hoursPer1Tb: Number(hoursPer1Tb.toFixed(1)),
    recommendedTimesliceMs,
  };
}

export interface DiskWriteTelemetry {
  storageMode: RecordingStorageMode;
  destinationName: string;
  totalBytesWritten: number;
  currentSegmentBytes: number;
  segmentIndex: number;
  pendingQueueBytes: number;
  writeRateMBps: number;
  health: 'optimal' | 'buffering' | 'warning';
  healthNote: string;
}

/**
 * Hard RAM safety ceiling (512 MB) when a browser lacks File System Access and OPFS
 * and must fall back to memory chunks — guarantees the browser tab never OOM-crashes.
 */
export const MEMORY_FALLBACK_MAX_BYTES = 512 * 1024 * 1024;

export function evaluateDiskWriteHealth(input: {
  storageMode: RecordingStorageMode;
  pendingQueueBytes: number;
  totalBytesWritten: number;
  writeRateMBps: number;
}): { health: 'optimal' | 'buffering' | 'warning'; healthNote: string } {
  if (input.storageMode === 'memory') {
    if (input.totalBytesWritten >= MEMORY_FALLBACK_MAX_BYTES * 0.8) {
      return {
        health: 'warning',
        healthNote: 'Memory fallback near 512 MB cap — select a Disk Folder for 100GB+ recordings.',
      };
    }
    return {
      health: 'buffering',
      healthNote: 'Memory mode active — pick a Recording Folder for unlimited 100GB+ direct-to-disk.',
    };
  }

  // Direct-to-disk or OPFS streaming
  if (input.pendingQueueBytes > 64 * 1024 * 1024) {
    return {
      health: 'warning',
      healthNote: 'Disk write queue busy — check SSD speed or lower bitrate slightly.',
    };
  }
  if (input.pendingQueueBytes > 16 * 1024 * 1024) {
    return {
      health: 'buffering',
      healthNote: 'Flushing write buffer to disk…',
    };
  }
  return {
    health: 'optimal',
    healthNote:
      input.storageMode === 'direct-disk'
        ? 'Streaming straight to SSD/HDD · Zero RAM ceiling (100GB+ ready)'
        : 'Streaming to OPFS disk cache · Zero RAM leak',
  };
}

export interface StorageOptimizerProfile {
  id: string;
  label: string;
  badge: string;
  format: RecordingFormatId;
  storagePreset: StoragePresetId;
  videoBitrateKbps: number;
  segmentStrategy: SegmentStrategyId;
  description: string;
}

export const STORAGE_OPTIMIZER_PROFILES: StorageOptimizerProfile[] = [
  {
    id: 'marathon-compact-av1',
    label: 'Marathon Compact (AV1)',
    badge: '~4–6 GB/hr',
    format: 'av1-webm',
    storagePreset: 'ultra-efficiency',
    videoBitrateKbps: 14000,
    segmentStrategy: 'unlimited-single',
    description: 'Record 18+ hours inside 100 GB with crisp AV1 compression & 320 kbps stereo audio.',
  },
  {
    id: 'balanced-2k60-disk',
    label: 'Balanced 2K60 Studio',
    badge: '~7–9 GB/hr',
    format: 'av1-webm',
    storagePreset: 'balanced',
    videoBitrateKbps: 20000,
    segmentStrategy: 'safe-25gb',
    description: 'Sharp 2K60 gameplay with crash-safe 25 GB parts — 12+ hours per 100 GB.',
  },
  {
    id: 'master-archive-100gb',
    label: 'Master 100GB+ Archive',
    badge: '~18–24 GB/hr',
    format: 'hevc-mp4',
    storagePreset: 'archive-quality',
    videoBitrateKbps: 36000,
    segmentStrategy: 'unlimited-single',
    description: 'Zero-compromise single >100 GB master file streamed directly to NVMe/SSD.',
  },
];
