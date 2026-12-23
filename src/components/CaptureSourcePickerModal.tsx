import React, { useEffect, useMemo, useState } from 'react';
import {
  Gamepad2,
  Monitor,
  AppWindow,
  RefreshCw,
  Search,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { CaptureSourceItem, rankCaptureSources } from '../utils/gameCaptureHelper';

interface CaptureSourcePickerModalProps {
  isOpen: boolean;
  sources: CaptureSourceItem[];
  isLoading: boolean;
  error: string | null;
  detectedGameTitle?: string | null;
  capturingSourceId?: string | null;
  onSelectSource: (source: CaptureSourceItem) => void;
  onRefresh: () => void;
  onClose: () => void;
}

export const CaptureSourcePickerModal: React.FC<CaptureSourcePickerModalProps> = ({
  isOpen,
  sources,
  isLoading,
  error,
  detectedGameTitle,
  capturingSourceId,
  onSelectSource,
  onRefresh,
  onClose,
}) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const ranked = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? sources.filter(
          (src) =>
            src.name.toLowerCase().includes(q) ||
            (src.detectedGameTitle || '').toLowerCase().includes(q) ||
            (src.processName || '').toLowerCase().includes(q)
        )
      : sources;
    return rankCaptureSources(filtered, detectedGameTitle);
  }, [sources, query, detectedGameTitle]);

  const primaryDetectedSource = useMemo(() => {
    if (!detectedGameTitle) return ranked.games[0] || null;
    const targetLower = detectedGameTitle.toLowerCase();
    return (
      ranked.games.find(
        (g) =>
          (g.detectedGameTitle || '').toLowerCase().includes(targetLower) ||
          g.name.toLowerCase().includes(targetLower)
      ) ||
      ranked.games[0] ||
      null
    );
  }, [ranked.games, detectedGameTitle]);

  if (!isOpen) return null;

  const totalVisible = ranked.games.length + ranked.windows.length + ranked.screens.length;

  const renderSourceCard = (
    src: CaptureSourceItem,
    variant: 'game' | 'window' | 'screen'
  ) => {
    const isSelecting = capturingSourceId === src.id;
    const displayTitle =
      variant === 'game' && src.detectedGameTitle ? src.detectedGameTitle : src.name;
    const showSecondaryName =
      variant === 'game' &&
      src.detectedGameTitle &&
      src.detectedGameTitle.toLowerCase() !== src.name.toLowerCase();

    return (
      <button
        key={src.id}
        type="button"
        disabled={Boolean(capturingSourceId)}
        onClick={() => onSelectSource(src)}
        className={`group relative flex flex-col overflow-hidden rounded-xl border text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-60 ${
          variant === 'game'
            ? 'border-emerald-500/40 bg-emerald-950/20 hover:border-emerald-400 hover:bg-emerald-950/35'
            : 'border-zinc-800 bg-zinc-900/70 hover:border-indigo-500/60 hover:bg-zinc-900'
        }`}
      >
        <div className="relative aspect-video w-full overflow-hidden bg-black/80">
          {src.thumbnailDataUrl ? (
            <img
              src={src.thumbnailDataUrl}
              alt={displayTitle}
              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-zinc-600">
              {variant === 'screen' ? (
                <Monitor className="h-8 w-8" />
              ) : variant === 'game' ? (
                <Gamepad2 className="h-8 w-8 text-emerald-500/70" />
              ) : (
                <AppWindow className="h-8 w-8" />
              )}
            </div>
          )}

          <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/80 to-transparent" />

          {variant === 'game' && (
            <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-emerald-500/90 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-950 shadow">
              <Gamepad2 className="h-3 w-3" />
              Game
            </span>
          )}

          {isSelecting && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/70 backdrop-blur-[1px]">
              <span className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Connecting...
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5 p-3">
          {src.appIconDataUrl ? (
            <img
              src={src.appIconDataUrl}
              alt=""
              className="h-5 w-5 shrink-0 rounded object-contain"
            />
          ) : (
            <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-zinc-800 text-zinc-400">
              {variant === 'screen' ? (
                <Monitor className="h-3.5 w-3.5" />
              ) : variant === 'game' ? (
                <Gamepad2 className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <AppWindow className="h-3.5 w-3.5" />
              )}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold text-zinc-100">{displayTitle}</div>
            {showSecondaryName && (
              <div className="truncate text-[11px] text-zinc-400">{src.name}</div>
            )}
          </div>
          <span className="shrink-0 rounded-md border border-zinc-700/80 bg-zinc-800/80 px-2 py-0.5 text-[10px] font-medium text-zinc-300 transition-colors group-hover:border-indigo-500/70 group-hover:bg-indigo-600 group-hover:text-white">
            Capture
          </span>
        </div>
      </button>
    );
  };

  return (
    <div
      data-testid="capture-source-picker-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="capture-picker-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-[#0d1016] text-zinc-100 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/90 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/15 text-indigo-400">
              <Gamepad2 className="h-5 w-5" />
            </div>
            <div>
              <h2 id="capture-picker-title" className="text-base font-semibold text-white">
                Capture Game or Display
              </h2>
              <p className="text-xs text-zinc-400">
                Choose a running game window, application, or full display to stream into Studio.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="capture-picker-refresh"
              onClick={onRefresh}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-600 hover:bg-zinc-800 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close capture source picker"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 transition-colors hover:border-zinc-700 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Detected Game Quick Banner + Search */}
        <div className="space-y-3 border-b border-zinc-800/80 bg-zinc-950/60 px-5 py-3.5">
          {detectedGameTitle && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                <div className="text-xs">
                  <span className="font-semibold text-emerald-200">
                    Detected running game: {detectedGameTitle}
                  </span>
                  {!primaryDetectedSource && (
                    <span className="ml-1.5 text-zinc-400">
                      (If it is in Exclusive Fullscreen, pick your monitor below or switch the game to Borderless Fullscreen.)
                    </span>
                  )}
                </div>
              </div>
              {primaryDetectedSource && (
                <button
                  type="button"
                  disabled={Boolean(capturingSourceId)}
                  onClick={() => onSelectSource(primaryDetectedSource)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-60"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Capture {primaryDetectedSource.detectedGameTitle || detectedGameTitle}
                </button>
              )}
            </div>
          )}

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter running games, windows, or monitors..."
              aria-label="Filter running games, windows, or monitors"
              className="w-full rounded-lg border border-zinc-800 bg-zinc-900/90 py-2 pl-9 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-4">
          {error && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs text-rose-200">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={onRefresh}
                className="shrink-0 rounded-md bg-rose-500/20 px-2.5 py-1 font-medium text-rose-100 hover:bg-rose-500/30"
              >
                Retry
              </button>
            </div>
          )}

          {isLoading && sources.length === 0 ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div
                  key={i}
                  className="overflow-hidden rounded-xl border border-zinc-800/80 bg-zinc-900/50"
                >
                  <div className="aspect-video w-full animate-pulse bg-zinc-800/70" />
                  <div className="space-y-2 p-3">
                    <div className="h-3 w-2/3 animate-pulse rounded bg-zinc-800" />
                    <div className="h-2.5 w-1/3 animate-pulse rounded bg-zinc-800/70" />
                  </div>
                </div>
              ))}
            </div>
          ) : totalVisible === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-800 py-12 text-center">
              <Gamepad2 className="mb-3 h-8 w-8 text-zinc-600" />
              <p className="text-sm font-medium text-zinc-200">
                {query.trim()
                  ? `No capture sources match "${query.trim()}"`
                  : 'No open game windows or displays detected yet'}
              </p>
              <p className="mt-1 max-w-md text-xs text-zinc-400">
                Start your game, make sure it is not minimized, and click Refresh to detect new windows.
              </p>
              <button
                type="button"
                onClick={onRefresh}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh Sources
              </button>
            </div>
          ) : (
            <>
              {ranked.games.length > 0 && (
                <section aria-label="Detected Games">
                  <div className="mb-2.5 flex items-center justify-between">
                    <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
                      <Gamepad2 className="h-3.5 w-3.5" />
                      Detected Games ({ranked.games.length})
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {ranked.games.map((src) => renderSourceCard(src, 'game'))}
                  </div>
                </section>
              )}

              {ranked.windows.length > 0 && (
                <section aria-label="Open Windows">
                  <div className="mb-2.5 flex items-center justify-between">
                    <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                      <AppWindow className="h-3.5 w-3.5" />
                      Open Windows ({ranked.windows.length})
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {ranked.windows.map((src) => renderSourceCard(src, 'window'))}
                  </div>
                </section>
              )}

              {ranked.screens.length > 0 && (
                <section aria-label="Displays and Monitors">
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                      <Monitor className="h-3.5 w-3.5" />
                      Displays &amp; Monitors ({ranked.screens.length})
                    </h3>
                    <span className="text-[11px] text-zinc-500">
                      Use Borderless Fullscreen for single-window capture, or pick a Display for exclusive-fullscreen DirectX/Vulkan games.
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {ranked.screens.map((src) => renderSourceCard(src, 'screen'))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
