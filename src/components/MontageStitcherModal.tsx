import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Film,
  Layers,
  Loader2,
  X,
} from 'lucide-react';
import { RecordingItem } from '../types/studio';
import { formatTimecode } from '../utils/studioLogic';

interface MontageStitcherModalProps {
  open: boolean;
  recordings: RecordingItem[];
  onClose: () => void;
  onSaveMontage: (item: RecordingItem) => void;
  onNotice?: (message: string) => void;
}

export function MontageStitcherModal({
  open,
  recordings,
  onClose,
  onSaveMontage,
  onNotice,
}: MontageStitcherModalProps) {
  const videoItems = useMemo(
    () => recordings.filter((r) => r.kind !== 'screenshot' && Boolean(r.url)),
    [recordings]
  );

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [title, setTitle] = useState('Highlight Montage');
  const [transition, setTransition] = useState<'cut' | 'fade'>('fade');
  const [exporting, setExporting] = useState(false);
  const [progressText, setProgressText] = useState('');

  useEffect(() => {
    if (!open) return;
    setSelectedIds(videoItems.slice(0, 3).map((v) => v.id));
    setTitle('Highlight Montage');
    setProgressText('');
    setExporting(false);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !exporting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exporting, onClose, open, videoItems]);

  if (!open) return null;

  const selectedClips = selectedIds
    .map((id) => videoItems.find((v) => v.id === id))
    .filter((v): v is RecordingItem => Boolean(v));

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const moveClip = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= selectedIds.length) return;
    setSelectedIds((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleStitchExport = async () => {
    if (selectedClips.length < 2 || exporting) return;
    setExporting(true);
    setProgressText('Preparing 1280x720 montage canvas...');

    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setExporting(false);
      return;
    }

    try {
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
          ? 'video/webm;codecs=vp8,opus'
          : 'video/webm';

      const canvasStream = canvas.captureStream(30);
      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(canvasStream, {
        mimeType,
        videoBitsPerSecond: 6_000_000,
      });

      const stoppedPromise = new Promise<Blob>((resolve) => {
        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) chunks.push(e.data);
        };
        recorder.onstop = () => {
          resolve(new Blob(chunks, { type: mimeType }));
        };
      });

      recorder.start(250);
      const startedAt = performance.now();

      for (let i = 0; i < selectedClips.length; i += 1) {
        const clip = selectedClips[i];
        setProgressText(`Stitching clip ${i + 1} of ${selectedClips.length}: ${clip.title}`);

        const video = document.createElement('video');
        video.src = clip.url;
        video.muted = true;
        video.playsInline = true;
        video.preload = 'auto';

        await new Promise<void>((resolve) => {
          const timeout = window.setTimeout(() => resolve(), 3000);
          video.onloadeddata = () => {
            window.clearTimeout(timeout);
            resolve();
          };
          video.onerror = () => {
            window.clearTimeout(timeout);
            resolve();
          };
        });

        try {
          await video.play();
        } catch {
          // continue fallback
        }

        const clipStartMs = performance.now();
        const maxClipMs = Math.min(18_000, Math.max(1200, (clip.durationSec || 3) * 1000 + 400));

        await new Promise<void>((resolve) => {
          let rafId = 0;
          const finish = () => {
            cancelAnimationFrame(rafId);
            video.pause();
            resolve();
          };
          video.onended = finish;

          const drawFrame = () => {
            const elapsed = performance.now() - clipStartMs;
            ctx.fillStyle = '#09090B';
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            if (video.videoWidth > 0 && video.videoHeight > 0) {
              const scale = Math.min(
                canvas.width / video.videoWidth,
                canvas.height / video.videoHeight
              );
              const dw = video.videoWidth * scale;
              const dh = video.videoHeight * scale;
              ctx.drawImage(video, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
            }

            if (transition === 'fade' && elapsed < 320) {
              const alpha = Math.max(0, 1 - elapsed / 320);
              ctx.fillStyle = `rgba(9, 9, 11, ${alpha.toFixed(3)})`;
              ctx.fillRect(0, 0, canvas.width, canvas.height);
            }

            if (video.ended || elapsed >= maxClipMs) {
              finish();
              return;
            }
            rafId = requestAnimationFrame(drawFrame);
          };
          rafId = requestAnimationFrame(drawFrame);
        });
      }

      setProgressText('Finalizing montage file...');
      recorder.stop();
      const blob = await stoppedPromise;
      const totalSec = Math.max(1, Math.round((performance.now() - startedAt) / 1000));
      const url = URL.createObjectURL(blob);
      const slug =
        title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'kexo-montage';

      const newRecording: RecordingItem = {
        id: `montage-${Date.now()}`,
        kind: 'replay',
        title: title.trim() || 'Highlight Montage',
        filename: `${slug}-${Date.now().toString(36)}.webm`,
        gameName: selectedClips[0]?.gameName || 'Montage',
        createdAt: new Date().toISOString(),
        durationSec: totalSec,
        sizeBytes: blob.size,
        mimeType,
        codecLabel: 'VP9 Montage',
        resolution: '720p',
        fps: 30,
        url,
        chapters: selectedClips.map((c, idx) => ({
          timeSec: idx * 3,
          label: c.title.slice(0, 28),
        })),
        isClip: true,
        clipAspect: '16:9',
      };

      onSaveMontage(newRecording);
      onNotice?.(`Stitched ${selectedClips.length} clips into "${newRecording.title}".`);
      onClose();
    } catch {
      onNotice?.('Could not stitch montage in this browser. Try exporting 2 short clips.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="montage-stitcher-title"
      data-testid="montage-stitcher-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !exporting) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90vh] rounded-2xl bg-[#111116] border border-white/[0.12] shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="montage-stitcher-title"
                className="font-display text-sm font-semibold text-[#FAFAFA]"
              >
                Multi-Clip Montage Stitcher
              </h2>
              <p className="text-[11px] text-[#A1A1AA]">
                Combine saved highlights into one seamless reel
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={exporting}
            onClick={onClose}
            aria-label="Close Montage Stitcher"
            className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.08] disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {videoItems.length < 2 ? (
            <div className="rounded-xl bg-[#09090B] border border-white/[0.08] p-8 text-center space-y-2">
              <Film className="w-7 h-7 text-[#71717A] mx-auto" />
              <p className="text-sm font-semibold text-[#FAFAFA]">Record at least 2 clips first</p>
              <p className="text-xs text-[#A1A1AA]">
                Save 2 or more recordings or replay clips in Kexo Studio, then stitch them into a single highlight montage here.
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#A1A1AA]">Montage Title</label>
                  <input
                    type="text"
                    value={title}
                    disabled={exporting}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#09090B] border border-white/[0.1] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#A1A1AA]">Transition</label>
                  <div className="inline-flex p-0.5 rounded-xl bg-[#09090B] border border-white/[0.1]">
                    {(['fade', 'cut'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        disabled={exporting}
                        onClick={() => setTransition(t)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize ${
                          transition === t
                            ? 'bg-white/[0.14] text-[#FAFAFA]'
                            : 'text-[#71717A] hover:text-[#D4D4D8]'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Available Clips Checklist */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
                  1. Select Clips ({selectedIds.length} chosen)
                </p>
                <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                  {videoItems.map((clip) => {
                    const checked = selectedIds.includes(clip.id);
                    return (
                      <button
                        key={clip.id}
                        type="button"
                        disabled={exporting}
                        onClick={() => toggleSelect(clip.id)}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left text-xs transition-colors ${
                          checked
                            ? 'bg-sky-500/12 border-sky-500/35 text-[#FAFAFA]'
                            : 'bg-[#09090B] border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA]'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                              checked
                                ? 'bg-sky-500 border-sky-400 text-[#09090B]'
                                : 'border-white/20'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                          <span className="truncate font-medium">{clip.title}</span>
                        </span>
                        <span className="font-mono text-[11px] text-[#71717A] shrink-0">
                          {formatTimecode(clip.durationSec)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Timeline Order */}
              {selectedClips.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
                    2. Playback Order
                  </p>
                  <div className="space-y-1">
                    {selectedClips.map((clip, idx) => (
                      <div
                        key={clip.id}
                        className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[#16161B] border border-white/[0.08] text-xs"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-[10px] text-[#71717A] w-4">
                            #{idx + 1}
                          </span>
                          <span className="truncate text-[#FAFAFA]">{clip.title}</span>
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0 || exporting}
                            onClick={() => moveClip(idx, -1)}
                            aria-label="Move clip earlier"
                            className="p-1 rounded text-[#A1A1AA] hover:text-[#FAFAFA] disabled:opacity-30"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === selectedClips.length - 1 || exporting}
                            onClick={() => moveClip(idx, 1)}
                            aria-label="Move clip later"
                            className="p-1 rounded text-[#A1A1AA] hover:text-[#FAFAFA] disabled:opacity-30"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {progressText && (
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-sky-500/12 border border-sky-500/30 text-xs text-sky-200">
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span className="truncate">{progressText}</span>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-white/[0.08] bg-[#0D0D11]">
          <button
            type="button"
            disabled={exporting}
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl bg-[#18181D] hover:bg-[#222229] text-xs font-medium text-[#D4D4D8] disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={selectedClips.length < 2 || exporting}
            onClick={handleStitchExport}
            data-testid="run-montage-stitch-btn"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] disabled:opacity-40 transition-colors"
          >
            {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Layers className="w-3.5 h-3.5" />}
            <span>{exporting ? 'Stitching...' : `Stitch ${selectedClips.length} Clips`}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
