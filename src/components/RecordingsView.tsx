import { useState } from 'react';
import { ArrowLeft, Bookmark, Check, Download, Film, HardDrive, Pencil, Trash2 } from 'lucide-react';
import { RecordingItem } from '../types/studio';
import { formatBytes, formatTimecode } from '../utils/studioLogic';

interface RecordingsViewProps {
  recordings: RecordingItem[];
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  onBackToStudio: () => void;
}

export function RecordingsView({
  recordings,
  onRename,
  onDelete,
  onBackToStudio,
}: RecordingsViewProps) {
  const [filter, setFilter] = useState<'all' | RecordingItem['kind']>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const visibleItems = recordings.filter((item) => filter === 'all' || item.kind === filter);

  const handleDownload = (item: RecordingItem) => {
    const a = document.createElement('a');
    a.href = item.url;
    a.download = item.filename;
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
              Recordings &amp; Captures
            </h1>
            <p className="mt-1 text-sm text-[#A1A1AA]">
              Automatically named with recognized game title, date, and timestamp. Private HUD is excluded from every capture.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#111114] border border-white/[0.07] self-start sm:self-auto shrink-0">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'recording', label: 'Recordings' },
                { id: 'replay', label: 'Replays' },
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

        {visibleItems.length === 0 ? (
          <div className="rounded-2xl kexo-panel p-14 text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-[#18181D] border border-white/[0.08] mx-auto flex items-center justify-center text-[#A1A1AA]">
              <Film className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-base font-semibold text-[#FAFAFA]">No captures yet</h2>
              <p className="text-sm text-[#A1A1AA] max-w-md mx-auto">
                Start a gameplay recording, enable the rolling Replay Buffer, or capture a PNG screenshot from Kexo Studio to see it listed here.
              </p>
            </div>
            <button
              type="button"
              onClick={onBackToStudio}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Return to Studio</span>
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
                <div className="aspect-video bg-black border-b border-white/[0.06]">
                  {item.kind === 'screenshot' ? (
                    <img
                      src={item.url}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <video
                      src={item.url}
                      controls
                      preload="metadata"
                      className="w-full h-full object-contain"
                    />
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

                    {/* Auto-generated GameName_Date_Time filename */}
                    <p className="font-mono text-[11px] text-[#E4E4E7] truncate" title={item.filename}>
                      {item.filename}
                    </p>

                    {/* Clean unboxed metadata line */}
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#A1A1AA]">
                      <span className="capitalize">{item.kind}</span>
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
                        <Bookmark className="w-3 h-3 shrink-0" />
                        {item.chapters.map((ch, idx) => (
                          <span key={idx} className="font-mono">
                            {formatTimecode(ch.timeSec)} {ch.label}
                            {idx < item.chapters.length - 1 ? ' · ' : ''}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-3.5 border-t border-white/[0.06]">
                    <button
                      type="button"
                      onClick={() => handleDownload(item)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#FAFAFA] hover:bg-white text-[#09090B] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </button>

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
    </main>
  );
}
