import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  CheckCircle2,
  Copy,
  Film,
  HardDrive,
  Sliders,
  X,
} from 'lucide-react';
import { SessionDebriefAction, SessionDebriefReport } from '../utils/sessionReport';
import { formatBytes, formatTimecode } from '../utils/studioLogic';
import { buildYouTubeChaptersBlock } from '../utils/studioV26Features';

interface SessionSummaryModalProps {
  report: SessionDebriefReport | null;
  onClose: () => void;
  onOpenRecordings: () => void;
  onApplySuggestion: (actionId: SessionDebriefAction['id']) => void;
}

export const SessionSummaryModal: React.FC<SessionSummaryModalProps> = ({
  report,
  onClose,
  onOpenRecordings,
  onApplySuggestion,
}) => {
  const [copiedChapters, setCopiedChapters] = useState(false);
  const [appliedActionIds, setAppliedActionIds] = useState<string[]>([]);

  useEffect(() => {
    setCopiedChapters(false);
    setAppliedActionIds([]);
  }, [report?.recordingId]);

  useEffect(() => {
    if (!report) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [report, onClose]);

  if (!report) return null;

  const isHealthy = report.grade === 'flawless' || report.grade === 'smooth';

  const handleCopyChapters = async () => {
    try {
      const text = buildYouTubeChaptersBlock({
        title: report.title,
        gameName: report.gameName,
        chapters: report.chapters,
      });
      await navigator.clipboard.writeText(text);
      setCopiedChapters(true);
      window.setTimeout(() => setCopiedChapters(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      data-testid="session-summary-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-summary-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-[#0d1016] text-zinc-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-zinc-800/90 px-5 py-4">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                isHealthy
                  ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-400'
                  : 'border-amber-500/30 bg-amber-500/15 text-amber-400'
              }`}
            >
              {isHealthy ? (
                <CheckCircle2 className="h-4.5 w-4.5" />
              ) : (
                <AlertTriangle className="h-4.5 w-4.5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                <span
                  data-testid="session-grade-label"
                  className={`font-semibold ${isHealthy ? 'text-emerald-400' : 'text-amber-400'}`}
                >
                  {report.gradeLabel}
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate">{report.gameName}</span>
              </div>
              <h2
                id="session-summary-title"
                className="mt-0.5 truncate text-base font-semibold text-white"
              >
                {report.title}
              </h2>
              <p className="mt-1 text-xs text-zinc-400">{report.summary}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close session summary"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 transition-colors hover:border-zinc-700 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* 4-column tabular metrics strip */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
              <div className="text-[11px] text-zinc-400">Duration</div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-white">
                {formatTimecode(report.durationSec)}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
              <div className="text-[11px] text-zinc-400">Average FPS</div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-white">
                {report.averageFps}/{report.targetFps}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
              <div className="text-[11px] text-zinc-400">Dropped</div>
              <div
                className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
                  report.dropPercent === 0
                    ? 'text-emerald-400'
                    : report.dropPercent < 1
                      ? 'text-amber-300'
                      : 'text-rose-400'
                }`}
              >
                {report.droppedFrames} ({report.dropPercent}%)
              </div>
            </div>
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
              <div className="text-[11px] text-zinc-400">File &amp; Write</div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-white">
                {formatBytes(report.sizeBytes)}
              </div>
              <div className="font-mono text-[10px] tabular-nums text-zinc-400">
                {report.writeRateMBps} MB/s
              </div>
            </div>
          </div>

          {/* Storage & Engine metadata line */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800/80 bg-zinc-950/50 px-3.5 py-2.5 text-xs text-zinc-300">
            <div className="flex items-center gap-2 min-w-0">
              <HardDrive className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span className="truncate font-mono text-[11px]" title={report.savedPathHint}>
                {report.savedPathHint}
              </span>
            </div>
            <span className="text-[11px] text-zinc-400 whitespace-nowrap">
              {report.resolution} · {report.captureEngineLabel}
            </span>
          </div>

          {/* Actionable Optimization Suggestions (only if frame drops detected) */}
          {report.suggestions.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                <Sliders className="h-3.5 w-3.5" />
                <span>Recommended 1-Click Fixes for Next Match</span>
              </div>
              <div className="space-y-2">
                {report.suggestions.map((s) => {
                  const applied = appliedActionIds.includes(s.id);
                  return (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-zinc-100">{s.label}</div>
                        <p className="text-[11px] text-zinc-400">{s.detail}</p>
                      </div>
                      <button
                        type="button"
                        disabled={applied}
                        data-testid={`session-fix-${s.id}`}
                        onClick={() => {
                          onApplySuggestion(s.id);
                          setAppliedActionIds((prev) => [...prev, s.id]);
                        }}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          applied
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-white text-zinc-950 hover:bg-zinc-200'
                        }`}
                      >
                        {applied ? 'Applied' : 'Fix Now'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Highlight / Chapter Markers */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
                <Bookmark className="h-3.5 w-3.5 text-sky-400" />
                <span>Tagged Highlights ({report.chapters.length})</span>
              </div>
              {report.chapters.length > 0 && (
                <button
                  type="button"
                  data-testid="session-copy-chapters-btn"
                  onClick={() => {
                    void handleCopyChapters();
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800 whitespace-nowrap"
                >
                  {copiedChapters ? (
                    <Check className="h-3 w-3 text-emerald-400" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {copiedChapters ? 'Copied YouTube Chapters' : 'Copy YouTube Chapters'}
                </button>
              )}
            </div>

            {report.chapters.length === 0 ? (
              <p className="rounded-xl border border-zinc-800/70 bg-zinc-950/40 px-3.5 py-2.5 text-xs text-zinc-400">
                No highlight markers were tagged during this match. Press your Chapter hotkey mid-match to auto-mark clutches.
              </p>
            ) : (
              <div className="divide-y divide-zinc-800/70 rounded-xl border border-zinc-800/80 bg-zinc-950/60">
                {report.chapters.map((c, idx) => (
                  <div
                    key={`${c.timeSec}-${idx}`}
                    className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs"
                  >
                    <span className="truncate font-medium text-zinc-100">{c.label}</span>
                    <span className="font-mono text-[11px] tabular-nums text-sky-300 shrink-0">
                      {formatTimecode(c.timeSec)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-zinc-800/90 px-5 py-3.5">
          <button
            type="button"
            data-testid="session-open-recordings-btn"
            onClick={() => {
              onClose();
              onOpenRecordings();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-800 whitespace-nowrap"
          >
            <Film className="h-3.5 w-3.5 text-emerald-400" />
            Open Recordings Library
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-indigo-500 px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-400 whitespace-nowrap"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
