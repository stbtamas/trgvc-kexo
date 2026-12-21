import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  Copy,
  Download,
  FileText,
  Film,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Layers,
  Mic,
  Pencil,
  Play,
  Scissors,
  Search,
  Share2,
  Subtitles,
  Trash2,
  X,
} from 'lucide-react';
import { RecordingItem, StreamTickerItem } from '../types/studio';
import { SQUAD_CLIP_MAX_POSTER_CHARS } from '../utils/broadcastFx';
import { formatBytes, formatTimecode } from '../utils/studioLogic';
import {
  buildFullYouTubeDescription,
  buildYouTubeChaptersBlock,
} from '../utils/studioV26Features';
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
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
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
  onRename,
  onDelete,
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
  const [thumbnailItem, setThumbnailItem] = useState<RecordingItem | null>(null);
  const [ytPackItem, setYtPackItem] = useState<RecordingItem | null>(null);
  const [copiedYtBlock, setCopiedYtBlock] = useState<'chapters' | 'full' | null>(null);
  const [montageOpen, setMontageOpen] = useState(false);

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

  const handleDownload = (url: string, filename: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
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

  return (
    <main className="flex-1 overflow-y-auto bg-[#09090B]">
      <div className="max-w-6xl mx-auto px-5 md:px-8 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.06] pb-6">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#FAFAFA] tracking-tight">
              Recordings &amp; Clips
            </h1>
            <p className="mt-1 text-sm text-[#A1A1AA]">
              Direct-to-Disk 100GB+ recordings, isolated microphone stems, and instant 9:16 Vertical Shorts trimming.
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

        {visibleItems.length === 0 ? (
          <div className="rounded-2xl kexo-panel p-14 text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-[#18181D] border border-white/[0.08] mx-auto flex items-center justify-center text-[#A1A1AA]">
              <Film className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-base font-semibold text-[#FAFAFA]">
                {recordings.length === 0 ? 'No captures yet' : 'No matching recordings'}
              </h2>
              <p className="text-sm text-[#A1A1AA] max-w-md mx-auto">
                {recordings.length === 0
                  ? 'Start a gameplay recording, enable the rolling Replay Buffer, or capture a PNG screenshot from Kexo Studio to see it listed here.'
                  : 'Try clearing your search or game filter to view all saved captures.'}
              </p>
            </div>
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
                  ) : (
                    <video
                      src={item.url}
                      controls
                      preload="metadata"
                      className="absolute inset-0 w-full h-full object-contain"
                    />
                  )}
                  {item.clipAspect === '9:16' && (
                    <span className="absolute top-2.5 right-2.5 z-10 px-2 py-0.5 rounded-md bg-[#E11D48] text-white font-mono text-[10px] font-semibold">
                      9:16 Short
                    </span>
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
                        <h2 className="font-display text-sm font-semibold text-[#FAFAFA] truncate">
                          {item.title}
                        </h2>
                        <button
                          type="button"
                          onClick={() => startRename(item)}
                          aria-label={`Rename ${item.title}`}
                          className="p-1 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.06]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    <p className="font-mono text-[11px] text-[#E4E4E7] truncate" title={item.filename}>
                      {item.filename}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#A1A1AA]">
                      <span className="capitalize">{item.isClip ? 'Clip' : item.kind}</span>
                      <span aria-hidden="true" className="text-[#52525B]">·</span>
                      {item.kind !== 'screenshot' && (
                        <>
                          <span className="font-mono">{formatTimecode(item.durationSec)}</span>
                          <span aria-hidden="true" className="text-[#52525B]">·</span>
                        </>
                      )}
                      <span className="font-mono">{item.resolution}</span>
                      <span aria-hidden="true" className="text-[#52525B]">·</span>
                      <span className="font-mono">{item.codecLabel}</span>
                      <span aria-hidden="true" className="text-[#52525B]">·</span>
                      <span className="font-mono">{formatBytes(item.sizeBytes)}</span>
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
                      <div className="pt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[#D4D4D8]">
                        <Bookmark className="w-3 h-3 shrink-0 text-[#FB7185]" />
                        {item.chapters.map((ch, idx) => (
                          <span key={idx} className="font-mono">
                            {formatTimecode(ch.timeSec)} {ch.label}
                            {idx < item.chapters.length - 1 ? ' · ' : ''}
                          </span>
                        ))}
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
                        <button
                          type="button"
                          data-testid="open-clip-trimmer-btn"
                          onClick={() => setTrimmingItem(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E11D48]/15 hover:bg-[#E11D48]/25 border border-[#E11D48]/35 text-[#FDA4AF] text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                        >
                          <Scissors className="w-3.5 h-3.5" />
                          <span>Trim / 9:16 Short</span>
                        </button>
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
        onClose={() => setTrimmingItem(null)}
        onSaveExportedClip={onAddExportedClip}
        onNotice={onNotice}
      />
      <ThumbnailStudioModal
        recording={thumbnailItem}
        onClose={() => setThumbnailItem(null)}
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
