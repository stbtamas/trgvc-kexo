import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileText,
  Film,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Mic,
  Pencil,
  Play,
  Scissors,
  Search,
  Share2,
  Sparkles,
  Star,
  Subtitles,
  Trash2,
  X,
} from 'lucide-react';
import { RecordingItem, StreamTickerItem } from '../types/studio';
import { SQUAD_CLIP_MAX_POSTER_CHARS } from '../utils/broadcastFx';
import {
  AutoClipJob,
  buildAutoClipQueue,
  DiskQuotaConfig,
  planDiskAutoCleanup,
} from '../utils/nextGenSuite';
import { formatBytes, formatTimecode } from '../utils/studioLogic';
import {
  buildFullYouTubeDescription,
  buildYouTubeChaptersBlock,
} from '../utils/studioV26Features';
import { buildNativeRecordingPlaybackUrl } from '../utils/recordingPipeline';
import { ClipAspectMode } from '../utils/clipTrimmer';
import { getDestinationExportOptions } from '../utils/creatorAutopilot';
import { computeDiscordCompressionPlan } from '../utils/ultimateSuite';
import { ClipTrimmerModal } from './ClipTrimmerModal';
import { MontageStitcherModal } from './MontageStitcherModal';
import { ThumbnailStudioModal } from './ThumbnailStudioModal';

interface RecordingsViewProps {
  recordings: RecordingItem[];
  streamMeta?: {
    streamTitle?: string;
    streamCategory?: string;
    streamTags?: string;
    tickerItems?: StreamTickerItem[];
  };
  diskQuota?: DiskQuotaConfig;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  onToggleStar?: (id: string) => void;
  onRunDiskCleanup?: () => void;
  onAddExportedClip: (clip: RecordingItem) => void;
  onShareToSquad?: (item: RecordingItem, posterDataUrl: string) => Promise<void> | void;
  sharingClipId?: string | null;
  onNotice?: (message: string) => void;
  onBackToStudio: () => void;
}

async function captureClipPosterDataUrl(item: RecordingItem): Promise<string> {
  if (!item.url) return '';
  const isVertical = item.clipAspect === '9:16';
  const targetW = isVertical ? 180 : 320;
  const targetH = isVertical ? 320 : 180;

  try {
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    if (item.kind === 'screenshot') {
      const img = await new Promise<HTMLImageElement | null>((resolve) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => resolve(null);
        el.src = item.url;
      });
      if (!img) return '';
      ctx.fillStyle = '#09090B';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);
    } else {
      const video = document.createElement('video');
      video.src = item.url;
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';

      const ready = await new Promise<boolean>((resolve) => {
        let settled = false;
        const finish = (ok: boolean) => {
          if (settled) return;
          settled = true;
          resolve(ok);
        };
        const timer = window.setTimeout(() => finish(false), 1800);
        video.onloadeddata = () => {
          window.clearTimeout(timer);
          finish(true);
        };
        video.onerror = () => {
          window.clearTimeout(timer);
          finish(false);
        };
      });
      if (!ready || video.videoWidth <= 0) return '';
      ctx.fillStyle = '#09090B';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(video, 0, 0, targetW, targetH);
    }

    let dataUrl = canvas.toDataURL('image/jpeg', 0.55);
    if (dataUrl.length > SQUAD_CLIP_MAX_POSTER_CHARS) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.35);
    }
    return dataUrl.length <= SQUAD_CLIP_MAX_POSTER_CHARS ? dataUrl : '';
  } catch {
    return '';
  }
}

export function RecordingsView({
  recordings,
  streamMeta,
  diskQuota,
  onRename,
  onDelete,
  onToggleStar,
  onRunDiskCleanup,
  onAddExportedClip,
  onShareToSquad,
  sharingClipId,
  onNotice,
  onBackToStudio,
}: RecordingsViewProps) {
  const [filter, setFilter] = useState<'all' | RecordingItem['kind']>('all');
  const [gameFilter, setGameFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [trimmingItem, setTrimmingItem] = useState<RecordingItem | null>(null);
  const [trimDefaultAspect, setTrimDefaultAspect] = useState<ClipAspectMode>('vertical-9-16');
  const [trimDefaultDiscord, setTrimDefaultDiscord] = useState(false);
  const [trimInitialRange, setTrimInitialRange] = useState<{
    startSec: number;
    endSec: number;
    label?: string;
  } | null>(null);
  const [compressingDiscordId, setCompressingDiscordId] = useState<string | null>(null);
  const [autoClippingId, setAutoClippingId] = useState<string | null>(null);
  const [thumbnailItem, setThumbnailItem] = useState<RecordingItem | null>(null);
  const [ytPackItem, setYtPackItem] = useState<RecordingItem | null>(null);
  const [copiedYtBlock, setCopiedYtBlock] = useState<'chapters' | 'full' | null>(null);
  const [montageOpen, setMontageOpen] = useState(false);
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const [failedVideoIds, setFailedVideoIds] = useState<Record<string, boolean>>({});
  const [theaterItemId, setTheaterItemId] = useState<string | null>(null);
  const [playbackRate, setPlaybackRate] = useState<0.5 | 1 | 1.5 | 2>(1);
  const [theaterTimeSec, setTheaterTimeSec] = useState<number>(0);
  const [decodedDimsById, setDecodedDimsById] = useState<
    Record<string, { width: number; height: number }>
  >({});
  const theaterVideoRef = useRef<HTMLVideoElement | null>(null);

  const diskCleanupPlan = useMemo(
    () => (diskQuota ? planDiskAutoCleanup(recordings, diskQuota) : null),
    [diskQuota, recordings]
  );

  const uniqueGames = useMemo(() => {
    const set = new Set<string>();
    for (const r of recordings) {
      if (r.gameName.trim()) set.add(r.gameName.trim());
    }
    return Array.from(set).sort();
  }, [recordings]);

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return recordings.filter((item) => {
      if (filter !== 'all' && item.kind !== filter) return false;
      if (gameFilter !== 'all' && item.gameName.trim() !== gameFilter) return false;
      if (q) {
        const hay = [
          item.title,
          item.filename,
          item.gameName,
          ...item.chapters.map((c) => c.label),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [filter, gameFilter, recordings, searchQuery]);

  const theaterItem = useMemo(
    () =>
      theaterItemId
        ? recordings.find((r) => r.id === theaterItemId && r.kind !== 'screenshot') ?? null
        : null,
    [recordings, theaterItemId]
  );

  const primaryActiveVideoId = useMemo(() => {
    if (theaterItem) return null;
    return activeVideoId ?? visibleItems.find((i) => i.kind !== 'screenshot')?.id ?? null;
  }, [activeVideoId, theaterItem, visibleItems]);

  const handleDownload = (url: string, filename: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
  };

  const handleTheaterSpeedChange = (rate: 0.5 | 1 | 1.5 | 2) => {
    setPlaybackRate(rate);
    if (theaterVideoRef.current) {
      theaterVideoRef.current.playbackRate = rate;
    }
  };

  const handleTheaterFrameStep = (deltaFrames: -1 | 1, fps: number) => {
    const video = theaterVideoRef.current;
    if (!video) return;
    video.pause();
    const safeFps = Math.max(24, fps || 60);
    const next = Math.max(
      0,
      Math.min(
        Number.isFinite(video.duration) && video.duration > 0 ? video.duration : Infinity,
        video.currentTime + deltaFrames / safeFps
      )
    );
    video.currentTime = next;
    setTheaterTimeSec(next);
  };

  const handleGrabFramePng = (item: RecordingItem, videoEl: HTMLVideoElement | null) => {
    if (!videoEl || videoEl.videoWidth <= 0 || videoEl.videoHeight <= 0) {
      onNotice?.('Load or play a frame in the Theater Player first to capture a PNG still.');
      return;
    }
    try {
      const w = videoEl.videoWidth;
      const h = videoEl.videoHeight;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(videoEl, 0, 0, w, h);
      const dataUrl = canvas.toDataURL('image/png');
      const approxBytes = Math.max(1024, Math.round(((dataUrl.length - 22) * 3) / 4));
      const stamp = formatTimecode(Math.floor(videoEl.currentTime || 0)).replace(/:/g, '-');
      const baseTitle = item.title.replace(/\.[a-z0-9]+$/i, '').trim() || 'Gameplay';
      const filename = `${baseTitle.replace(/[^a-z0-9_-]+/gi, '_')}_${stamp}_${w}x${h}.png`;

      const frameItem: RecordingItem = {
        id: `frame-${Date.now().toString(36)}`,
        title: `${baseTitle} · Frame ${formatTimecode(Math.floor(videoEl.currentTime || 0))}`,
        filename,
        gameName: item.gameName,
        createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        durationSec: 0,
        sizeBytes: approxBytes,
        resolution: `${w}x${h}`,
        fps: 0,
        codecLabel: 'PNG Still',
        mimeType: 'image/png',
        kind: 'screenshot',
        url: dataUrl,
        chapters: [],
      };
      onAddExportedClip(frameItem);
      handleDownload(dataUrl, filename);
      onNotice?.(`Captured ${w}×${h} PNG frame (${formatBytes(approxBytes)}) and added to Library.`);
    } catch {
      onNotice?.('Could not capture PNG frame from this video source.');
    }
  };

  const startRename = (item: RecordingItem) => {
    setEditingId(item.id);
    setDraftTitle(item.title);
  };

  const commitRename = (id: string) => {
    if (draftTitle.trim()) {
      onRename(id, draftTitle.trim());
    }
    setEditingId(null);
  };

  const handleCompressForDiscord = async (item: RecordingItem) => {
    const desk = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (item.nativeFilePath && desk?.compressForDiscord) {
      setCompressingDiscordId(item.id);
      try {
        const [rw, rh] = (item.resolution || '1920x1080').split('x').map((n) => Number(n) || 0);
        const plan = computeDiscordCompressionPlan(item.durationSec || 20, rw || 1920, rh || 1080);
        const res = await desk.compressForDiscord({
          inputPath: item.nativeFilePath,
          videoBitrateKbps: plan.videoBitrateKbps,
          audioBitrateKbps: plan.audioBitrateKbps,
          targetWidth: plan.targetWidth,
          targetHeight: plan.targetHeight,
          targetFps: plan.targetFps,
        });
        if (res?.ok && res.filePath) {
          const playbackUrl = buildNativeRecordingPlaybackUrl(
            typeof window !== 'undefined' ? window.location.origin : '',
            res.filePath
          );
          const newClip: RecordingItem = {
            id: `discord-${Date.now().toString(36)}`,
            title: `${item.title} (Discord <10 MB)`,
            filename: res.filename || 'Discord_Clip.mp4',
            gameName: item.gameName,
            createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            durationSec: item.durationSec,
            sizeBytes: res.sizeBytes || plan.estimatedOutputBytes,
            resolution: `${plan.targetWidth}x${plan.targetHeight}`,
            fps: plan.targetFps,
            codecLabel: 'MP4 · Discord <10 MB',
            mimeType: 'video/mp4',
            kind: 'replay',
            url: playbackUrl,
            nativeFilePath: res.filePath,
            storageMode: 'direct-disk',
            savedPathHint: res.filePath,
            chapters: [],
            isClip: true,
            clipAspect: item.clipAspect || '16:9',
          };
          onAddExportedClip(newClip);
          onNotice?.(
            `Compressed for Discord (${formatBytes(newClip.sizeBytes)}) and saved straight to your SSD!`
          );
        } else {
          setTrimDefaultDiscord(true);
          setTrimmingItem(item);
          onNotice?.(res?.error || 'Opened Clip Trimmer in Discord <10 MB mode.');
        }
      } finally {
        setCompressingDiscordId(null);
      }
      return;
    }

    // Browser / Web Studio path: launch Clip Trimmer pre-armed for Discord <10 MB!
    setTrimDefaultDiscord(true);
    setTrimInitialRange(null);
    setTrimmingItem(item);
  };

  const handleAutoClipBatch = async (item: RecordingItem, jobs: AutoClipJob[]) => {
    if (jobs.length === 0) return;
    const desk = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (item.nativeFilePath && desk?.trimAutoClip) {
      setAutoClippingId(item.id);
      let exportedCount = 0;
      try {
        for (const job of jobs) {
          const res = await desk.trimAutoClip({
            inputPath: item.nativeFilePath,
            startSec: job.startSec,
            endSec: job.endSec,
            label: job.title,
          });
          if (res?.ok && res.filePath) {
            exportedCount += 1;
            const playbackUrl = buildNativeRecordingPlaybackUrl(
              typeof window !== 'undefined' ? window.location.origin : '',
              res.filePath
            );
            onAddExportedClip({
              id: `autoclip-${Date.now().toString(36)}-${exportedCount}`,
              title: `${job.title} (${item.gameName || 'Match'})`,
              filename: res.filename || `${job.eventKind}_clip.mp4`,
              gameName: item.gameName,
              createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              durationSec: res.durationSec || job.durationSec,
              sizeBytes: res.sizeBytes || 0,
              resolution: item.resolution,
              fps: item.fps,
              codecLabel: 'MP4 · Auto-Clip',
              mimeType: 'video/mp4',
              kind: 'replay',
              url: playbackUrl,
              nativeFilePath: res.filePath,
              storageMode: 'direct-disk',
              savedPathHint: res.filePath,
              chapters: [],
              isClip: true,
              clipAspect: '16:9',
              starred: true,
            });
          }
        }
        if (exportedCount > 0) {
          onNotice?.(`Auto-Clipper exported ${exportedCount} match highlight clip(s) straight to SSD.`);
        } else {
          setTrimDefaultDiscord(false);
          setTrimInitialRange({ startSec: jobs[0].startSec, endSec: jobs[0].endSec, label: jobs[0].title });
          setTrimmingItem(item);
          onNotice?.('Opened Clip Trimmer at your first match highlight (install FFmpeg in Settings for 1-click batch SSD export).');
        }
      } finally {
        setAutoClippingId(null);
      }
      return;
    }

    // Web Studio: launch Clip Trimmer pre-targeted to the first highlight event
    setTrimDefaultDiscord(false);
    setTrimInitialRange({ startSec: jobs[0].startSec, endSec: jobs[0].endSec, label: jobs[0].title });
    setTrimmingItem(item);
  };

  const destinationOptions = useMemo(() => getDestinationExportOptions(), []);

  const handleDestinationExport = (
    item: RecordingItem,
    destinationId: 'youtube-16x9' | 'discord-10mb' | 'shorts-9x16'
  ) => {
    if (destinationId === 'youtube-16x9') {
      if (item.nativeFilePath && typeof window !== 'undefined' && window.kexoDesktop?.showInFolder) {
        void window.kexoDesktop.showInFolder(item.nativeFilePath).then((res) => {
          if (res?.ok) {
            onNotice?.(`Ready for YouTube 16:9 upload: revealed ${item.filename} on SSD.`);
          } else if (res?.error) {
            onNotice?.(res.error);
          }
        });
      } else if (item.url) {
        handleDownload(item.url, item.filename);
        onNotice?.(`Exported full-quality YouTube 16:9 master: ${item.filename}`);
      }
      return;
    }

    if (destinationId === 'discord-10mb') {
      void handleCompressForDiscord(item);
      return;
    }

    setTrimDefaultAspect('vertical-9-16');
    setTrimDefaultDiscord(false);
    setTrimInitialRange(null);
    setTrimmingItem(item);
  };

  return (
    <main className="flex-1 overflow-y-auto kexo-ambient-stage">
      <div className="max-w-6xl mx-auto px-5 md:px-8 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.06] pb-6">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#FAFAFA] tracking-tight">
              Recordings &amp; Clips
            </h1>
            <p className="mt-1 text-sm text-[#A1A1AA]">
              1-click exports for YouTube 16:9, Discord &lt;10 MB, and Shorts / TikTok 9:16—backed by direct SSD recording.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
            {typeof window !== 'undefined' && window.kexoDesktop?.openRecordingsFolder && (
              <button
                type="button"
                data-testid="open-recordings-folder-btn"
                onClick={() => {
                  void window.kexoDesktop?.openRecordingsFolder?.().then((res) => {
                    if (res?.ok) {
                      onNotice?.(`Opened recordings folder: ${res.path || 'Videos/Kexo Recordings'}`);
                    }
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#16161B] hover:bg-[#222229] border border-[#10B981]/30 text-xs font-medium text-[#34D399] transition-colors whitespace-nowrap shrink-0"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Open Folder</span>
              </button>
            )}

            <button
              type="button"
              data-testid="open-montage-btn"
              onClick={() => setMontageOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#16161B] hover:bg-[#222229] border border-white/[0.1] text-xs font-medium text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
            >
              <Layers className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>Stitch Montage</span>
            </button>

            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#111114] border border-white/[0.07] shrink-0">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'recording', label: 'Recordings' },
                  { id: 'replay', label: 'Clips & Replays' },
                  { id: 'screenshot', label: 'Screenshots' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    filter === tab.id
                      ? 'bg-white/[0.12] text-[#FAFAFA]'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Smart SSD Quota & Auto-Cleanup Summary Strip */}
        {diskQuota?.enabled && diskCleanupPlan && (
          <div
            data-testid="recordings-ssd-quota-bar"
            className="rounded-xl bg-[#111116] border border-white/[0.08] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <HardDrive className="w-4 h-4 text-[#34D399] shrink-0" />
              <div className="text-xs text-[#D4D4D8] truncate">
                <span className="font-semibold text-[#FAFAFA]">Smart SSD Quota:</span>{' '}
                <span className="font-mono">
                  {formatBytes(diskCleanupPlan.totalBytes)} / {diskQuota.maxBudgetGb} GB
                </span>
                <span className="text-[#71717A] ml-2">
                  · {diskCleanupPlan.protectedCount} protected (starred/clips)
                </span>
              </div>
            </div>
            {onRunDiskCleanup && (
              <button
                type="button"
                data-testid="run-ssd-cleanup-btn"
                onClick={onRunDiskCleanup}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  diskCleanupPlan.toDeleteIds.length > 0
                    ? 'bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200'
                    : 'bg-[#18181D] hover:bg-[#222229] border border-white/[0.1] text-[#A1A1AA]'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {diskCleanupPlan.toDeleteIds.length > 0
                    ? `Auto-Cleanup (${diskCleanupPlan.toDeleteIds.length} old)`
                    : 'Quota Healthy'}
                </span>
              </button>
            )}
          </div>
        )}

        {/* Search & Game Filter Bar */}
        {recordings.length > 0 && (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by title, game, filename, or chapter marker..."
                data-testid="recordings-search-input"
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#111114] border border-white/[0.08] text-xs text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-white/25"
              />
            </div>
            {uniqueGames.length > 1 && (
              <select
                value={gameFilter}
                onChange={(e) => setGameFilter(e.target.value)}
                aria-label="Filter by game"
                className="px-3 py-2 rounded-xl bg-[#111114] border border-white/[0.08] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/25"
              >
                <option value="all">All Games ({recordings.length})</option>
                {uniqueGames.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {/* Expandable Cinema Theater Player & Frame Inspector */}
        {theaterItem && (
          <section
            aria-label="Theater Player and Frame Inspector"
            data-testid="recordings-theater-player"
            className="rounded-2xl kexo-panel overflow-hidden"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-white/[0.06]">
              <div className="min-w-0">
                <h2 className="font-display text-sm font-semibold text-[#FAFAFA] truncate">
                  {theaterItem.title}
                </h2>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums text-[#A1A1AA]">
                  <span>
                    {decodedDimsById[theaterItem.id]
                      ? `Verified ${decodedDimsById[theaterItem.id].width}×${decodedDimsById[theaterItem.id].height}`
                      : theaterItem.resolution}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{theaterItem.fps || 60} FPS</span>
                  <span aria-hidden="true">·</span>
                  <span>{theaterItem.codecLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {formatTimecode(Math.floor(theaterTimeSec))} /{' '}
                    {formatTimecode(theaterItem.durationSec)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                data-testid="close-theater-player-btn"
                onClick={() => setTheaterItemId(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.1] text-xs font-medium text-[#E4E4E7] transition-colors whitespace-nowrap shrink-0"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Close Theater</span>
              </button>
            </div>

            <div className="aspect-video max-h-[62vh] w-full bg-black border-b border-white/[0.06] relative">
              <video
                key={theaterItem.id}
                ref={theaterVideoRef}
                src={theaterItem.url}
                controls
                autoPlay
                playsInline
                onLoadedMetadata={(e) => {
                  const el = e.currentTarget;
                  el.playbackRate = playbackRate;
                  if (el.videoWidth > 0 && el.videoHeight > 0) {
                    setDecodedDimsById((prev) => ({
                      ...prev,
                      [theaterItem.id]: { width: el.videoWidth, height: el.videoHeight },
                    }));
                  }
                }}
                onTimeUpdate={(e) => setTheaterTimeSec(e.currentTarget.currentTime)}
                className="w-full h-full object-contain"
              />
            </div>

            <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {/* Segmented Playback Speed Control */}
                <div
                  role="group"
                  aria-label="Playback speed"
                  className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#111114] border border-white/[0.08]"
                >
                  {([0.5, 1, 1.5, 2] as const).map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      data-testid={`theater-speed-${rate}`}
                      onClick={() => handleTheaterSpeedChange(rate)}
                      className={`px-2.5 py-1 rounded-md text-xs font-mono tabular-nums font-medium transition-colors whitespace-nowrap shrink-0 ${
                        playbackRate === rate
                          ? 'bg-white/[0.14] text-white'
                          : 'text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      {rate}×
                    </button>
                  ))}
                </div>

                {/* Frame-by-frame step buttons */}
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    data-testid="theater-prev-frame-btn"
                    onClick={() => handleTheaterFrameStep(-1, theaterItem.fps)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.09] text-xs font-mono tabular-nums text-[#E4E4E7] transition-colors whitespace-nowrap shrink-0"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>-1f</span>
                  </button>
                  <button
                    type="button"
                    data-testid="theater-next-frame-btn"
                    onClick={() => handleTheaterFrameStep(1, theaterItem.fps)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.09] text-xs font-mono tabular-nums text-[#E4E4E7] transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>+1f</span>
                    <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                {/* Chapter Seek Buttons */}
                {theaterItem.chapters.slice(0, 5).map((ch, idx) => (
                  <button
                    key={`${ch.timeSec}-${idx}`}
                    type="button"
                    onClick={() => {
                      if (theaterVideoRef.current) {
                        theaterVideoRef.current.currentTime = ch.timeSec;
                        setTheaterTimeSec(ch.timeSec);
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.08] text-xs font-mono tabular-nums text-[#D4D4D8] transition-colors whitespace-nowrap shrink-0"
                  >
                    {formatTimecode(ch.timeSec)} {ch.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="theater-export-youtube-btn"
                  onClick={() => handleDestinationExport(theaterItem, 'youtube-16x9')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.1] text-xs font-medium text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  <span>YouTube 16:9</span>
                </button>
                <button
                  type="button"
                  data-testid="theater-export-discord-btn"
                  onClick={() => handleDestinationExport(theaterItem, 'discord-10mb')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5865F2]/15 hover:bg-[#5865F2]/25 border border-[#5865F2]/35 text-xs font-medium text-[#C7D2FE] transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Discord &lt;10 MB</span>
                </button>
                <button
                  type="button"
                  data-testid="theater-export-shorts-btn"
                  onClick={() => handleDestinationExport(theaterItem, 'shorts-9x16')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E11D48]/15 hover:bg-[#E11D48]/25 border border-[#E11D48]/35 text-[#FDA4AF] text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                >
                  <Scissors className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Shorts / TikTok 9:16</span>
                </button>
                <button
                  type="button"
                  data-testid="theater-grab-png-btn"
                  onClick={() => handleGrabFramePng(theaterItem, theaterVideoRef.current)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors whitespace-nowrap shrink-0"
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Grab PNG Frame</span>
                </button>
              </div>
            </div>
          </section>
        )}

        {visibleItems.length === 0 ? (
          <div className="rounded-2xl kexo-panel p-12 sm:p-14 text-center space-y-5" data-testid="recordings-empty-state">
            <div className="w-12 h-12 rounded-xl bg-[#18181D] border border-white/[0.08] mx-auto flex items-center justify-center text-[#A1A1AA]">
              <Film className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-base font-semibold text-[#FAFAFA]">
                {recordings.length === 0 ? 'No captures yet' : 'No matching recordings'}
              </h2>
              <p className="text-sm text-[#A1A1AA] max-w-md mx-auto">
                {recordings.length === 0
                  ? 'Press Start Recording in Studio to capture crisp 16:9 gameplay. Every finished video gets 1-click exports ready for your favorite platforms:'
                  : 'Try clearing your search or game filter to view all saved captures.'}
              </p>
            </div>
            {recordings.length === 0 && (
              <div className="max-w-xl mx-auto grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-left">
                {destinationOptions.map((dest) => (
                  <div
                    key={dest.id}
                    className="rounded-xl bg-[#0D0D12] border border-white/[0.07] px-3.5 py-2.5"
                  >
                    <div className="text-xs font-semibold text-[#FAFAFA]">{dest.label}</div>
                    <div className="text-[11px] text-[#A1A1AA] mt-0.5">{dest.subtitle}</div>
                  </div>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={recordings.length === 0 ? onBackToStudio : () => {
                setSearchQuery('');
                setGameFilter('all');
                setFilter('all');
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{recordings.length === 0 ? 'Return to Studio' : 'Clear Filters'}</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5" data-testid="recordings-grid">
            {visibleItems.map((item) => (
              <article
                key={item.id}
                className="rounded-2xl kexo-panel overflow-hidden flex flex-col"
              >
                {/* Media preview */}
                <div className="aspect-video bg-black border-b border-white/[0.06] relative overflow-hidden">
                  {item.kind === 'screenshot' ? (
                    <img
                      src={item.url}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-contain"
                    />
                  ) : failedVideoIds[item.id] ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center bg-[#0B0B0F]">
                      <Film className="w-6 h-6 text-[#A1A1AA] mb-2" />
                      <p className="text-xs font-semibold text-[#FAFAFA]">
                        Hardware Codec Requires System Player
                      </p>
                      <p className="mt-1 text-[11px] text-[#A1A1AA] max-w-xs">
                        {item.codecLabel || 'This recording'} uses a GPU codec not enabled inside embedded preview on this OS.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          if (item.nativeFilePath && window.kexoDesktop?.openFile) {
                            void window.kexoDesktop.openFile(item.nativeFilePath);
                          } else {
                            handleDownload(item.url, item.filename);
                          }
                        }}
                        className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAFAFA] hover:bg-white text-[11px] font-semibold text-[#09090B] transition-colors"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>
                          {item.nativeFilePath && window.kexoDesktop?.openFile
                            ? 'Open in System Player'
                            : 'Download Video'}
                        </span>
                      </button>
                    </div>
                  ) : item.id === primaryActiveVideoId || (!theaterItem && visibleItems.length <= 2) ? (
                    <video
                      src={item.url}
                      controls
                      playsInline
                      preload={item.id === primaryActiveVideoId ? 'metadata' : 'none'}
                      onPlay={() => setActiveVideoId(item.id)}
                      onLoadedMetadata={(e) => {
                        const el = e.currentTarget;
                        if (el.videoWidth > 0 && el.videoHeight > 0) {
                          setDecodedDimsById((prev) => ({
                            ...prev,
                            [item.id]: { width: el.videoWidth, height: el.videoHeight },
                          }));
                        }
                      }}
                      onError={() =>
                        setFailedVideoIds((prev) => ({
                          ...prev,
                          [item.id]: true,
                        }))
                      }
                      className="absolute inset-0 w-full h-full object-contain"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (theaterItem) {
                          setTheaterItemId(item.id);
                          setTheaterTimeSec(0);
                        } else {
                          setActiveVideoId(item.id);
                        }
                      }}
                      aria-label={`Load video player for ${item.title}`}
                      className="absolute inset-0 w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-b from-[#121217] to-[#09090B] hover:from-[#181820] transition-colors group"
                    >
                      <span className="w-11 h-11 rounded-full bg-white/10 group-hover:bg-white/20 border border-white/20 flex items-center justify-center text-white transition-colors">
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-[#D4D4D8]">
                        {theaterItem?.id === item.id
                          ? 'Playing in Theater Above'
                          : `Click to Preview · ${item.resolution} ${item.fps}fps`}
                      </span>
                    </button>
                  )}
                </div>

                {/* Metadata & Actions */}
                <div className="p-5 space-y-3 flex-1 flex flex-col justify-between">
                  <div className="space-y-1.5">
                    {editingId === item.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          commitRename(item.id);
                        }}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="text"
                          value={draftTitle}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          aria-label="Recording title"
                          autoFocus
                          className="flex-1 px-2.5 py-1 rounded-lg bg-[#0D0D10] border border-white/30 text-sm text-[#FAFAFA] focus:outline-none"
                        />
                        <button
                          type="submit"
                          aria-label="Save title"
                          className="p-1.5 rounded-lg bg-[#FAFAFA] text-[#09090B]"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <h2 className="font-display text-sm font-semibold text-[#FAFAFA] truncate">
                            {item.title}
                          </h2>
                          {item.starred && (
                            <span className="text-[11px] font-medium text-amber-300 whitespace-nowrap shrink-0">
                              · Protected
                            </span>
                          )}
                          {item.clipAspect === '9:16' && (
                            <span className="text-[11px] font-mono text-[#FB7185] whitespace-nowrap shrink-0">
                              · 9:16
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {onToggleStar && (
                            <button
                              type="button"
                              data-testid="star-recording-btn"
                              onClick={() => onToggleStar(item.id)}
                              title={
                                item.starred
                                  ? 'Protected from Smart SSD Auto-Cleanup (click to unstar)'
                                  : 'Star & protect from Smart SSD Auto-Cleanup'
                              }
                              aria-label={item.starred ? `Unstar ${item.title}` : `Star ${item.title}`}
                              className={`p-1 rounded-lg transition-colors ${
                                item.starred
                                  ? 'text-amber-400 hover:bg-amber-500/10'
                                  : 'text-[#71717A] hover:text-amber-300 hover:bg-white/[0.06]'
                              }`}
                            >
                              <Star className={`w-3.5 h-3.5 ${item.starred ? 'fill-amber-400' : ''}`} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => startRename(item)}
                            aria-label={`Rename ${item.title}`}
                            className="p-1 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.06]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}

                    <p className="font-mono text-[11px] text-[#E4E4E7] truncate" title={item.filename}>
                      {item.filename}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#A1A1AA] tabular-nums">
                      <span className="capitalize">{item.isClip ? 'Clip' : item.kind}</span>
                      <span aria-hidden="true" className="text-[#52525B]">·</span>
                      {item.kind !== 'screenshot' && (
                        <>
                          <span className="font-mono tabular-nums">{formatTimecode(item.durationSec)}</span>
                          <span aria-hidden="true" className="text-[#52525B]">·</span>
                        </>
                      )}
                      <span className="font-mono tabular-nums">
                        {decodedDimsById[item.id]
                          ? `${decodedDimsById[item.id].width}×${decodedDimsById[item.id].height}`
                          : item.resolution}
                      </span>
                      <span aria-hidden="true" className="text-[#52525B]">·</span>
                      <span className="font-mono">{item.codecLabel}</span>
                      <span aria-hidden="true" className="text-[#52525B]">·</span>
                      <span className="font-mono tabular-nums">{formatBytes(item.sizeBytes)}</span>
                      {item.storageMode && item.kind === 'recording' && (
                        <>
                          <span aria-hidden="true" className="text-[#52525B]">·</span>
                          <span className="inline-flex items-center gap-1 font-mono text-[#34D399]">
                            <HardDrive className="w-3 h-3" aria-hidden="true" />
                            <span>
                              {item.storageMode === 'direct-disk'
                                ? 'Direct Disk'
                                : item.storageMode === 'opfs'
                                  ? 'OPFS Disk'
                                  : 'Memory'}
                              {item.segmentCount && item.segmentCount > 1
                                ? ` (${item.segmentCount} parts)`
                                : ''}
                            </span>
                          </span>
                        </>
                      )}
                    </div>
                    {item.savedPathHint && item.storageMode === 'direct-disk' && (
                      <p className="text-[11px] font-mono text-[#71717A] truncate">
                        Saved to disk: {item.savedPathHint}
                      </p>
                    )}

                    {item.chapters.length > 0 && (
                      <div className="pt-1.5 space-y-2">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#D4D4D8]">
                          <Bookmark className="w-3 h-3 shrink-0 text-[#FB7185]" />
                          {item.chapters.map((ch, idx) => (
                            <span key={idx} className="font-mono">
                              {formatTimecode(ch.timeSec)} {ch.label}
                              {idx < item.chapters.length - 1 ? ' · ' : ''}
                            </span>
                          ))}
                        </div>
                        {(() => {
                          const jobs =
                            item.kind !== 'screenshot'
                              ? buildAutoClipQueue(item.chapters, item.durationSec)
                              : [];
                          if (jobs.length === 0) return null;
                          return (
                            <div
                              data-testid="auto-clip-queue-box"
                              className="rounded-xl bg-[#0D0D12] border border-amber-500/25 p-2.5 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
                                  <Sparkles className="w-3.5 h-3.5" />
                                  <span>Auto-Clipper · {jobs.length} Match Highlight{jobs.length > 1 ? 's' : ''}</span>
                                </span>
                                <button
                                  type="button"
                                  data-testid="auto-clip-queue-btn"
                                  disabled={autoClippingId === item.id}
                                  onClick={() => void handleAutoClipBatch(item, jobs)}
                                  className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-[10px] font-semibold text-amber-200 transition-colors disabled:opacity-50"
                                >
                                  {autoClippingId === item.id ? 'Clipping...' : 'Auto-Clip All'}
                                </button>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {jobs.map((job) => (
                                  <button
                                    key={job.id}
                                    type="button"
                                    onClick={() => {
                                      setTrimDefaultDiscord(false);
                                      setTrimInitialRange({
                                        startSec: job.startSec,
                                        endSec: job.endSec,
                                        label: job.title,
                                      });
                                      setTrimmingItem(item);
                                    }}
                                    className="px-2 py-0.5 rounded-md bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[10px] font-mono text-[#E4E4E7] transition-colors"
                                  >
                                    {job.title} ({formatTimecode(job.startSec)}–{formatTimecode(job.endSec)})
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3.5 border-t border-white/[0.06]">
                    <div className="flex flex-wrap items-center gap-2">
                      {item.nativeFilePath && typeof window !== 'undefined' && window.kexoDesktop?.openFile ? (
                        <>
                          <button
                            type="button"
                            data-testid="open-native-recording-btn"
                            onClick={() => {
                              void window.kexoDesktop?.openFile?.(item.nativeFilePath!).then((res) => {
                                if (!res?.ok && res?.error) onNotice?.(res.error);
                              });
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAFAFA] hover:bg-white text-[#09090B] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                          >
                            <Play className="w-3.5 h-3.5" />
                            <span>Open in Player</span>
                          </button>
                          <button
                            type="button"
                            data-testid="show-native-recording-btn"
                            onClick={() => {
                              void window.kexoDesktop?.showInFolder?.(item.nativeFilePath!).then((res) => {
                                if (!res?.ok && res?.error) onNotice?.(res.error);
                              });
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-[#10B981]/35 text-[#34D399] text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                            <span>Show on SSD</span>
                          </button>
                        </>
                      ) : (
                        item.url && (
                          <button
                            type="button"
                            onClick={() => handleDownload(item.url, item.filename)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAFAFA] hover:bg-white text-[#09090B] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Download</span>
                          </button>
                        )
                      )}

                      {item.kind !== 'screenshot' && item.url && (
                        <>
                          <button
                            type="button"
                            data-testid="export-youtube-16x9-btn"
                            onClick={() => handleDestinationExport(item, 'youtube-16x9')}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>YouTube 16:9</span>
                          </button>
                          <button
                            type="button"
                            data-testid="export-discord-10mb-btn"
                            disabled={compressingDiscordId === item.id}
                            onClick={() => {
                              handleDestinationExport(item, 'discord-10mb');
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#5865F2]/15 hover:bg-[#5865F2]/25 border border-[#5865F2]/35 text-[#C7D2FE] text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>
                              {compressingDiscordId === item.id ? 'Compressing...' : 'Discord <10 MB'}
                            </span>
                          </button>
                          <button
                            type="button"
                            data-testid="export-shorts-9x16-btn"
                            onClick={() => {
                              handleDestinationExport(item, 'shorts-9x16');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E11D48]/15 hover:bg-[#E11D48]/25 border border-[#E11D48]/35 text-[#FDA4AF] text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                          >
                            <Scissors className="w-3.5 h-3.5" />
                            <span>Shorts / TikTok 9:16</span>
                          </button>
                          <button
                            type="button"
                            data-testid="open-theater-player-btn"
                            onClick={() => {
                              setTheaterItemId((prev) => (prev === item.id ? null : item.id));
                              setTheaterTimeSec(0);
                            }}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                              theaterItem?.id === item.id
                                ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                                : 'bg-[#16161B] hover:bg-[#222229] border-white/[0.1] text-[#E4E4E7]'
                            }`}
                          >
                            <Maximize2 className="w-3.5 h-3.5 text-[#38BDF8]" />
                            <span>{theaterItem?.id === item.id ? 'In Theater' : 'Theater & Frame Grab'}</span>
                          </button>
                        </>
                      )}

                      {onShareToSquad && (
                        <button
                          type="button"
                          data-testid="share-to-squad-btn"
                          disabled={sharingClipId === item.id}
                          onClick={() => {
                            void (async () => {
                              const poster = await captureClipPosterDataUrl(item);
                              await onShareToSquad(item, poster);
                            })();
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.09] text-[#E4E4E7] text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          <Share2 className="w-3.5 h-3.5 text-[#38BDF8]" />
                          <span>{sharingClipId === item.id ? 'Sharing...' : 'Share to Squad'}</span>
                        </button>
                      )}

                      {item.url && (
                        <button
                          type="button"
                          data-testid="open-thumbnail-studio-btn"
                          onClick={() => setThumbnailItem(item)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.09] text-[#E4E4E7] text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                        >
                          <ImageIcon className="w-3.5 h-3.5 text-[#FBBF24]" />
                          <span>Thumbnail</span>
                        </button>
                      )}

                      {item.kind !== 'screenshot' && (
                        <button
                          type="button"
                          data-testid="open-yt-pack-btn"
                          onClick={() => {
                            setCopiedYtBlock(null);
                            setYtPackItem(item);
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.09] text-[#E4E4E7] text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                        >
                          <FileText className="w-3.5 h-3.5 text-[#FB7185]" />
                          <span>YouTube Pack</span>
                        </button>
                      )}

                      {item.srtUrl && item.srtFilename && (
                        <button
                          type="button"
                          data-testid="download-srt-btn"
                          onClick={() => handleDownload(item.srtUrl!, item.srtFilename!)}
                          title="Download auto-generated .SRT subtitles for YouTube/Premiere"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                        >
                          <Subtitles className="w-3.5 h-3.5" />
                          <span>Download .SRT</span>
                        </button>
                      )}

                      {item.micTrackUrl && item.micTrackFilename && (
                        <button
                          type="button"
                          onClick={() => handleDownload(item.micTrackUrl!, item.micTrackFilename!)}
                          title="Download isolated 320 kbps microphone audio stem"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.09] text-[#E4E4E7] text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                        >
                          <Mic className="w-3.5 h-3.5 text-[#34D399]" />
                          <span>Mic Stem</span>
                        </button>
                      )}

                      {item.gameTrackUrl && item.gameTrackFilename && (
                        <button
                          type="button"
                          onClick={() => handleDownload(item.gameTrackUrl!, item.gameTrackFilename!)}
                          title="Download isolated 320 kbps game audio stem"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.09] text-[#E4E4E7] text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                        >
                          <Film className="w-3.5 h-3.5 text-[#38BDF8]" />
                          <span>Game Stem</span>
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onDelete(item.id)}
                      aria-label={`Delete ${item.title}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-[#A1A1AA] hover:text-[#FB7185] hover:bg-white/[0.04] transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      <ClipTrimmerModal
        recording={trimmingItem}
        defaultAspect={trimDefaultAspect}
        defaultDiscordMode={trimDefaultDiscord}
        initialRange={trimInitialRange}
        onClose={() => {
          setTrimmingItem(null);
          setTrimDefaultAspect('vertical-9-16');
          setTrimDefaultDiscord(false);
          setTrimInitialRange(null);
        }}
        onSaveExportedClip={onAddExportedClip}
        onNotice={onNotice}
      />
      <ThumbnailStudioModal
        recording={thumbnailItem}
        onClose={() => setThumbnailItem(null)}
        onSaveThumbnail={onAddExportedClip}
        onNotice={onNotice}
      />
      <MontageStitcherModal
        open={montageOpen}
        recordings={recordings}
        onClose={() => setMontageOpen(false)}
        onSaveMontage={onAddExportedClip}
        onNotice={onNotice}
      />

      {ytPackItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="yt-chapters-modal-title"
          data-testid="yt-chapters-modal"
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-2xl rounded-2xl bg-[#111116] border border-white/[0.12] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#E11D48]/15 border border-[#E11D48]/35 flex items-center justify-center text-[#FB7185] shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="yt-chapters-modal-title"
                    className="font-display text-sm font-bold text-[#FAFAFA] truncate"
                  >
                    YouTube Chapters &amp; Description Packager
                  </h2>
                  <p className="text-[11px] text-[#A1A1AA] truncate">
                    Ready-to-paste timestamps, socials, and hashtags for {ytPackItem.title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setYtPackItem(null)}
                aria-label="Close YouTube packager"
                className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.06]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {(() => {
                const chaptersText = buildYouTubeChaptersBlock(ytPackItem);
                const fullDesc = buildFullYouTubeDescription(ytPackItem, streamMeta);
                const copyText = async (text: string, mode: 'chapters' | 'full') => {
                  try {
                    await navigator.clipboard.writeText(text);
                    setCopiedYtBlock(mode);
                    onNotice?.(
                      mode === 'chapters'
                        ? 'Copied YouTube chapter timestamps to clipboard.'
                        : 'Copied full YouTube description & chapters to clipboard.'
                    );
                    window.setTimeout(() => setCopiedYtBlock(null), 2000);
                  } catch {
                    onNotice?.('Copy failed — select and copy text manually.');
                  }
                };
                return (
                  <>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#D4D4D8]">
                          YouTube Chapters ({ytPackItem.chapters.length + 1} timestamps)
                        </span>
                        <button
                          type="button"
                          data-testid="copy-yt-chapters-btn"
                          onClick={() => void copyText(chaptersText, 'chapters')}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.12] text-xs font-semibold text-[#FAFAFA]"
                        >
                          {copiedYtBlock === 'chapters' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedYtBlock === 'chapters' ? 'Copied Chapters' : 'Copy Chapters'}</span>
                        </button>
                      </div>
                      <pre
                        data-testid="yt-chapters-preview"
                        className="p-3 rounded-xl bg-[#09090B] border border-white/[0.08] font-mono text-xs text-[#E4E4E7] whitespace-pre-wrap max-h-36 overflow-y-auto"
                      >
                        {chaptersText}
                      </pre>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#D4D4D8]">
                          Full Upload Description (Chapters + Socials + Tags)
                        </span>
                        <button
                          type="button"
                          data-testid="copy-yt-desc-btn"
                          onClick={() => void copyText(fullDesc, 'full')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] text-xs font-semibold text-white"
                        >
                          {copiedYtBlock === 'full' ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedYtBlock === 'full' ? 'Copied Pack!' : 'Copy Full Description'}</span>
                        </button>
                      </div>
                      <pre
                        data-testid="yt-full-description-preview"
                        className="p-3 rounded-xl bg-[#09090B] border border-white/[0.08] font-mono text-xs text-[#D4D4D8] whitespace-pre-wrap max-h-56 overflow-y-auto"
                      >
                        {fullDesc}
                      </pre>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
