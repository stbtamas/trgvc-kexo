import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  Download,
  Loader2,
  Pause,
  Play,
  RectangleHorizontal,
  RectangleVertical,
  Scissors,
  Sparkles,
  VolumeX,
  X,
} from 'lucide-react';
import { RecordingItem } from '../types/studio';
import {
  buildClipFilename,
  clampTrimRange,
  ClipAspectMode,
  computeClipDrawPlan,
  estimateClipSizeBytes,
  jumpToChapterTrimWindow,
  SHORTS_MAX_SECONDS,
  VerticalFramingMode,
} from '../utils/clipTrimmer';
import { formatBytes, formatTimecode } from '../utils/studioLogic';
import {
  computeDeadAirStats,
  detectActiveSpeechSegments,
  extractWaveformPeaks,
  generateFallbackWaveform,
} from '../utils/studioV26Features';
import {
  buildDiscordCompressFilename,
  buildWordPopCaptionWindows,
  computeDiscordCompressionPlan,
  findActiveWordPopWindow,
  WordPopCaptionWindow,
} from '../utils/ultimateSuite';

interface ClipTrimmerModalProps {
  recording: RecordingItem | null;
  defaultAspect?: ClipAspectMode;
  defaultDiscordMode?: boolean;
  initialRange?: { startSec: number; endSec: number; label?: string } | null;
  onClose: () => void;
  onSaveExportedClip: (clip: RecordingItem) => void;
  onNotice?: (message: string) => void;
}

export function ClipTrimmerModal({
  recording,
  defaultAspect = 'vertical-9-16',
  defaultDiscordMode = false,
  initialRange = null,
  onClose,
  onSaveExportedClip,
  onNotice,
}: ClipTrimmerModalProps) {
  const [totalDuration, setTotalDuration] = useState<number>(() =>
    Math.max(1, recording?.durationSec || 10)
  );
  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState<number>(() =>
    Math.min(Math.max(1, recording?.durationSec || 10), 30)
  );
  const [aspect, setAspect] = useState<ClipAspectMode>(defaultAspect);
  const [verticalFraming, setVerticalFraming] = useState<VerticalFramingMode>('split-cam');
  const [playing, setPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportedClip, setExportedClip] = useState<{ url: string; filename: string; sizeBytes: number } | null>(
    null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>([]);
  const [waveformDecodedReal, setWaveformDecodedReal] = useState(false);
  const [autoCutSilence, setAutoCutSilence] = useState(false);
  const [silenceThresholdPct, setSilenceThresholdPct] = useState(14);
  const [burnCaptions, setBurnCaptions] = useState(true);
  const [captionScript, setCaptionScript] = useState('');
  const [discord10MbMode, setDiscord10MbMode] = useState(defaultDiscordMode);
  const [instantLosslessCopy, setInstantLosslessCopy] = useState(false);

  const canUseInstantLossless = Boolean(
    recording?.nativeFilePath &&
      typeof window !== 'undefined' &&
      window.kexoDesktop?.trimAutoClip &&
      aspect === 'landscape-16-9' &&
      !discord10MbMode &&
      !autoCutSilence &&
      !burnCaptions
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const waveformCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const exportAbortRef = useRef(false);

  // Reset state whenever a new recording is opened
  useEffect(() => {
    if (!recording) return;
    const dur = Math.max(1, recording.durationSec || 10);
    const initStart = initialRange ? Math.max(0, Math.min(dur - 1, initialRange.startSec)) : 0;
    const initEnd = initialRange
      ? Math.max(initStart + 1, Math.min(dur, initialRange.endSec))
      : Math.min(dur, 30);
    setTotalDuration(dur);
    setStartSec(initStart);
    setEndSec(initEnd);
    setCurrentSec(initStart);
    setPlaying(false);
    setExporting(false);
    setExportProgress(0);
    setExportedClip(null);
    setErrorMsg(null);
    setAutoCutSilence(false);
    setDiscord10MbMode(defaultDiscordMode);
    setInstantLosslessCopy(Boolean(recording.nativeFilePath && !defaultDiscordMode && defaultAspect === 'landscape-16-9'));
    setAspect(defaultDiscordMode ? 'landscape-16-9' : defaultAspect);
    const chapterSeed =
      recording.chapters.length > 0
        ? recording.chapters.map((c) => c.label).join(' · ')
        : `Clutch moment in ${recording.gameName || 'live gameplay'} — let's go!`;
    setCaptionScript(chapterSeed);
    exportAbortRef.current = false;

    // Decode audio waveform peaks asynchronously (with deterministic fallback for muted captures)
    let cancelled = false;
    const fallback = generateFallbackWaveform(`${recording.id}:${recording.filename}`, 140);
    setWaveformPeaks(fallback);
    setWaveformDecodedReal(false);

    if (recording.url && typeof window !== 'undefined') {
      void (async () => {
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (!AudioCtx) return;
          const resp = await fetch(recording.url);
          const buf = await resp.arrayBuffer();
          const ctx = new AudioCtx();
          try {
            const decoded = await ctx.decodeAudioData(buf.slice(0));
            const channel = decoded.getChannelData(0);
            const peaks = extractWaveformPeaks(channel, 140);
            const hasSignal = peaks.some((p) => p > 0.03);
            if (!cancelled && hasSignal) {
              setWaveformPeaks(peaks);
              setWaveformDecodedReal(true);
            }
          } finally {
            await ctx.close().catch(() => {});
          }
        } catch {
          // Keep clean fallback waveform when video has no audio stream
        }
      })();
    }

    return () => {
      cancelled = true;
    };
  }, [recording]);

  // Escape key closes modal when not actively exporting
  useEffect(() => {
    if (!recording) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !exporting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [exporting, onClose, recording]);

  const trim = useMemo(
    () => clampTrimRange(startSec, endSec, totalDuration, 1),
    [endSec, startSec, totalDuration]
  );

  const activeSegments = useMemo(
    () =>
      detectActiveSpeechSegments(
        waveformPeaks,
        totalDuration,
        silenceThresholdPct / 100,
        0.55,
        0.14
      ),
    [silenceThresholdPct, totalDuration, waveformPeaks]
  );

  const deadAirStats = useMemo(
    () => computeDeadAirStats(activeSegments, trim.startSec, trim.endSec),
    [activeSegments, trim.endSec, trim.startSec]
  );

  const wordPopWindows = useMemo<WordPopCaptionWindow[]>(
    () =>
      burnCaptions && captionScript.trim()
        ? buildWordPopCaptionWindows(captionScript, trim.startSec, trim.endSec, 3)
        : [],
    [burnCaptions, captionScript, trim.endSec, trim.startSec]
  );

  const discordPlan = useMemo(
    () =>
      computeDiscordCompressionPlan(
        Math.max(1, autoCutSilence && deadAirStats.keptSec > 0 ? deadAirStats.keptSec : trim.durationSec),
        aspect === 'vertical-9-16' ? 720 : 1280,
        aspect === 'vertical-9-16' ? 1280 : 720
      ),
    [aspect, autoCutSilence, deadAirStats.keptSec, trim.durationSec]
  );

  const drawWordPopCaptionsOnCtx = (
    ctx: CanvasRenderingContext2D,
    canvasW: number,
    canvasH: number,
    timeSec: number
  ) => {
    if (!burnCaptions || wordPopWindows.length === 0) return;
    const hit = findActiveWordPopWindow(wordPopWindows, timeSec);
    if (!hit) return;
    const words = hit.window.words;
    const fontSize = Math.max(18, Math.round(canvasW * (aspect === 'vertical-9-16' ? 0.082 : 0.048)));
    ctx.save();
    ctx.font = `900 ${fontSize}px "Outfit", "Plus Jakarta Sans", sans-serif`;
    ctx.textBaseline = 'middle';
    const gap = Math.round(fontSize * 0.32);
    const widths = words.map((w) => ctx.measureText(w.text.toUpperCase()).width);
    const totalW = widths.reduce((a, b) => a + b, 0) + gap * Math.max(0, words.length - 1);
    let cursorX = (canvasW - totalW) / 2;
    const baselineY = Math.round(canvasH * (aspect === 'vertical-9-16' ? 0.74 : 0.84));

    // Subtle dark pill behind captions for maximum legibility over bright explosions
    const padX = Math.round(fontSize * 0.45);
    const padY = Math.round(fontSize * 0.35);
    ctx.fillStyle = 'rgba(9, 9, 11, 0.72)';
    ctx.beginPath();
    ctx.roundRect(
      cursorX - padX,
      baselineY - fontSize / 2 - padY / 2,
      totalW + padX * 2,
      fontSize + padY,
      Math.round(fontSize * 0.3)
    );
    ctx.fill();

    for (let i = 0; i < words.length; i++) {
      const text = words[i].text.toUpperCase();
      const isActive = i === hit.activeWordIndex;
      ctx.lineWidth = Math.max(3, Math.round(fontSize * 0.14));
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.92)';
      ctx.strokeText(text, cursorX, baselineY);
      ctx.fillStyle = isActive ? '#FACC15' : '#FFFFFF';
      ctx.fillText(text, cursorX, baselineY);
      cursorX += widths[i] + gap;
    }
    ctx.restore();
  };

  // Draw interactive Audio Waveform canvas with selection highlight, dead-air cuts, chapters & playhead
  useEffect(() => {
    const wfCanvas = waveformCanvasRef.current;
    if (!wfCanvas || !recording || waveformPeaks.length === 0) return;
    const ctx = wfCanvas.getContext('2d');
    if (!ctx) return;

    const w = wfCanvas.width;
    const h = wfCanvas.height;
    ctx.fillStyle = '#0B0B0F';
    ctx.fillRect(0, 0, w, h);

    const safeDur = Math.max(0.1, totalDuration);
    const startX = (trim.startSec / safeDur) * w;
    const endX = (trim.endSec / safeDur) * w;

    // Selected trim range backdrop
    ctx.fillStyle = 'rgba(225, 29, 72, 0.12)';
    ctx.fillRect(startX, 0, Math.max(2, endX - startX), h);

    // Highlight cut silent pockets when Auto-Cut Dead Air is active
    const thresh = silenceThresholdPct / 100;
    const barW = w / waveformPeaks.length;
    for (let i = 0; i < waveformPeaks.length; i++) {
      const peak = waveformPeaks[i];
      const bx = i * barW;
      const barTime = ((i + 0.5) / waveformPeaks.length) * safeDur;
      const inRange = barTime >= trim.startSec && barTime <= trim.endSec;
      const isSilent = peak < thresh;

      if (autoCutSilence && inRange && isSilent) {
        ctx.fillStyle = 'rgba(244, 63, 94, 0.16)';
        ctx.fillRect(bx, 0, Math.ceil(barW), h);
      }

      const barH = Math.max(4, Math.round(peak * (h - 14)));
      const by = Math.round((h - barH) / 2);
      if (!inRange) {
        ctx.fillStyle = 'rgba(113, 113, 122, 0.32)';
      } else if (autoCutSilence && isSilent) {
        ctx.fillStyle = 'rgba(244, 63, 94, 0.35)';
      } else {
        ctx.fillStyle = '#38BDF8';
      }
      ctx.fillRect(bx + 0.5, by, Math.max(1.5, barW - 1.2), barH);
    }

    // Chapter pins
    for (const ch of recording.chapters) {
      const cx = (ch.timeSec / safeDur) * w;
      ctx.fillStyle = '#FBBF24';
      ctx.fillRect(cx - 1, 0, 2, h);
    }

    // In/Out edge handles
    ctx.fillStyle = '#E11D48';
    ctx.fillRect(startX, 0, 2, h);
    ctx.fillRect(Math.max(0, endX - 2), 0, 2, h);

    // Playhead line
    const playX = Math.max(0, Math.min(w - 2, (currentSec / safeDur) * w));
    ctx.fillStyle = '#FAFAFA';
    ctx.fillRect(playX, 0, 2, h);
  }, [
    autoCutSilence,
    currentSec,
    recording,
    silenceThresholdPct,
    totalDuration,
    trim.endSec,
    trim.startSec,
    waveformPeaks,
  ]);

  const previewSize = useMemo(
    () => (aspect === 'vertical-9-16' ? { w: 360, h: 640 } : { w: 640, h: 360 }),
    [aspect]
  );

  // Draw current video frame onto preview canvas using exact crop/split-cam math
  const drawPreviewFrame = () => {
    const vid = videoRef.current;
    const cvs = canvasRef.current;
    if (!vid || !cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;

    const plan = computeClipDrawPlan(
      vid.videoWidth || 1280,
      vid.videoHeight || 720,
      aspect,
      verticalFraming
    );
    const scaleX = cvs.width / plan.outputWidth;
    const scaleY = cvs.height / plan.outputHeight;

    ctx.fillStyle = '#09090B';
    ctx.fillRect(0, 0, cvs.width, cvs.height);

    if (vid.readyState >= 2) {
      for (const layer of plan.layers) {
        ctx.drawImage(
          vid,
          layer.sx,
          layer.sy,
          layer.sw,
          layer.sh,
          Math.round(layer.dx * scaleX),
          Math.round(layer.dy * scaleY),
          Math.round(layer.dw * scaleX),
          Math.round(layer.dh * scaleY)
        );
      }
      if (aspect === 'vertical-9-16' && verticalFraming === 'split-cam' && plan.layers.length === 2) {
        const dividerY = Math.round(plan.layers[0].dh * scaleY);
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.fillRect(0, dividerY - 1, cvs.width, 2);
      }
      drawWordPopCaptionsOnCtx(ctx, cvs.width, cvs.height, vid.currentTime || trim.startSec);
    }
  };

  useEffect(() => {
    if (!recording) return;
    let raf = 0;
    const loop = () => {
      drawPreviewFrame();
      const vid = videoRef.current;
      if (vid && !vid.paused && !exporting) {
        setCurrentSec(vid.currentTime);
        if (vid.currentTime >= trim.endSec) {
          vid.currentTime = trim.startSec;
        }
      }
      if (playing || exporting) {
        raf = requestAnimationFrame(loop);
      }
    };
    drawPreviewFrame();
    if (playing || exporting) {
      raf = requestAnimationFrame(loop);
    }
    return () => cancelAnimationFrame(raf);
  });

  if (!recording) return null;

  const handleTogglePlay = () => {
    const vid = videoRef.current;
    if (!vid || exporting) return;
    if (vid.paused) {
      if (vid.currentTime < trim.startSec || vid.currentTime >= trim.endSec) {
        vid.currentTime = trim.startSec;
      }
      void vid.play().then(() => setPlaying(true)).catch(() => {});
    } else {
      vid.pause();
      setPlaying(false);
    }
  };

  const handleJumpToChapter = (chapterTimeSec: number) => {
    const win = jumpToChapterTrimWindow(chapterTimeSec, totalDuration, 4, 25);
    setStartSec(win.startSec);
    setEndSec(win.endSec);
    if (videoRef.current) {
      videoRef.current.currentTime = win.startSec;
      setCurrentSec(win.startSec);
    }
  };

  const handleExportClip = async () => {
    const vid = videoRef.current;
    if (!vid || exporting) return;

    // Fast path: Instant Native FFmpeg Lossless Stream-Copy (~1 sec, 0% quality loss, preserves multi-track audio)
    if (
      instantLosslessCopy &&
      canUseInstantLossless &&
      recording?.nativeFilePath &&
      window.kexoDesktop?.trimAutoClip
    ) {
      setErrorMsg(null);
      setExportedClip(null);
      setExporting(true);
      setExportProgress(25);
      try {
        const res = await window.kexoDesktop.trimAutoClip({
          inputPath: recording.nativeFilePath,
          startSec: trim.startSec,
          endSec: trim.endSec,
          label: initialRange?.label || 'LosslessCut',
          lossless: true,
        });
        if (res.ok && res.filePath && res.filename) {
          setExportProgress(100);
          const playbackUrl = `http://127.0.0.1:${window.location.port || 3000}/__kexo_local_file?path=${encodeURIComponent(res.filePath)}`;
          const newItem: RecordingItem = {
            id: `clip-${Date.now()}`,
            title: `${recording.title} (${res.lossless ? 'Lossless Cut' : 'Clip'})`,
            filename: res.filename,
            kind: 'recording',
            gameName: recording.gameName,
            createdAt: new Date().toISOString(),
            durationSec: res.durationSec || Math.max(1, Math.round(trim.endSec - trim.startSec)),
            sizeBytes: res.sizeBytes || 0,
            resolution: recording.resolution,
            fps: recording.fps,
            codecLabel: res.lossless ? 'MP4 · Lossless Stream-Copy' : 'MP4 · Highlight',
            mimeType: 'video/mp4',
            url: playbackUrl,
            nativeFilePath: res.filePath,
            storageMode: 'direct-disk',
            savedPathHint: res.filePath,
            chapters: [],
            isClip: true,
            clipAspect: '16:9',
          };
          onSaveExportedClip(newItem);
          setExportedClip({
            url: playbackUrl,
            filename: res.filename,
            sizeBytes: res.sizeBytes || 0,
          });
          onNotice?.(
            res.lossless
              ? `Instant Lossless Cut saved in <1s: ${res.filename}`
              : `Highlight clip saved: ${res.filename}`
          );
          setExporting(false);
          return;
        }
        throw new Error(res.error || 'Lossless cut failed');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Lossless stream-copy failed.');
        setExporting(false);
        return;
      }
    }

    if (typeof MediaRecorder === 'undefined') {
      setErrorMsg('Clip export requires MediaRecorder support in this browser.');
      return;
    }

    setErrorMsg(null);
    setExportedClip(null);
    setExporting(true);
    setExportProgress(2);
    exportAbortRef.current = false;

    try {
      const plan = computeClipDrawPlan(
        vid.videoWidth || 1280,
        vid.videoHeight || 720,
        aspect,
        verticalFraming
      );
      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = plan.outputWidth;
      exportCanvas.height = plan.outputHeight;
      const eCtx = exportCanvas.getContext('2d');
      if (!eCtx) throw new Error('Unable to initialize export canvas.');

      const videoStream = exportCanvas.captureStream(30);
      const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

      // Include original audio when captureStream is available on the HTMLVideoElement
      const vidWithCapture = vid as HTMLVideoElement & {
        captureStream?: () => MediaStream;
        mozCaptureStream?: () => MediaStream;
      };
      try {
        const mediaStream = vidWithCapture.captureStream?.() || vidWithCapture.mozCaptureStream?.();
        if (mediaStream) {
          tracks.push(...mediaStream.getAudioTracks());
        }
      } catch {
        // Video-only fallback if browser blocks element audio capture
      }

      const combined = new MediaStream(tracks);
      const mimeCandidates = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
      ];
      const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';
      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(combined, {
        mimeType,
        videoBitsPerSecond: discord10MbMode
          ? discordPlan.videoBitrateKbps * 1000
          : aspect === 'vertical-9-16'
            ? 8_000_000
            : 12_000_000,
        audioBitsPerSecond: discord10MbMode ? discordPlan.audioBitrateKbps * 1000 : 320_000,
      });

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      // Build list of active segments to record (1 full span normally, or multiple speech spans if Auto-Cut Dead Air is ON)
      const exportSpans = autoCutSilence
        ? activeSegments
            .map((s) => ({
              startSec: Math.max(trim.startSec, s.startSec),
              endSec: Math.min(trim.endSec, s.endSec),
            }))
            .filter((s) => s.endSec - s.startSec > 0.12)
        : [];
      const spansToRecord =
        exportSpans.length > 0
          ? exportSpans
          : [{ startSec: trim.startSec, endSec: trim.endSec }];

      const totalKeptMs = Math.max(
        500,
        spansToRecord.reduce((acc, s) => acc + (s.endSec - s.startSec) * 1000, 0)
      );
      let spanIdx = 0;
      let recordedBeforeCurrentSpanMs = 0;

      // Seek cleanly to first segment start
      vid.pause();
      vid.muted = true;
      await new Promise<void>((resolve) => {
        const onSeeked = () => {
          vid.removeEventListener('seeked', onSeeked);
          resolve();
        };
        vid.addEventListener('seeked', onSeeked);
        vid.currentTime = spansToRecord[0].startSec;
        window.setTimeout(resolve, 600);
      });

      const stopPromise = new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
      });

      recorder.start(250);
      await vid.play();

      const startedAt = performance.now();

      await new Promise<void>((resolve) => {
        const renderStep = () => {
          if (exportAbortRef.current) {
            resolve();
            return;
          }
          const activeSpan = spansToRecord[spanIdx];
          if (!activeSpan) {
            resolve();
            return;
          }

          if (vid.currentTime >= activeSpan.endSec) {
            recordedBeforeCurrentSpanMs += (activeSpan.endSec - activeSpan.startSec) * 1000;
            spanIdx += 1;
            const nextSpan = spansToRecord[spanIdx];
            if (!nextSpan || vid.ended) {
              resolve();
              return;
            }
            // Jump directly past silent dead air to next active gameplay/voice segment
            vid.currentTime = nextSpan.startSec;
            requestAnimationFrame(renderStep);
            return;
          }

          eCtx.fillStyle = '#09090B';
          eCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
          for (const layer of plan.layers) {
            eCtx.drawImage(
              vid,
              layer.sx,
              layer.sy,
              layer.sw,
              layer.sh,
              layer.dx,
              layer.dy,
              layer.dw,
              layer.dh
            );
          }
          drawWordPopCaptionsOnCtx(eCtx, exportCanvas.width, exportCanvas.height, vid.currentTime);

          const inSpanMs = Math.max(0, (vid.currentTime - activeSpan.startSec) * 1000);
          const elapsed = Math.max(
            recordedBeforeCurrentSpanMs + inSpanMs,
            performance.now() - startedAt
          );
          const pct = Math.min(99, Math.max(3, Math.round((elapsed / totalKeptMs) * 100)));
          setExportProgress(pct);

          if (vid.ended || performance.now() - startedAt >= totalKeptMs + 1200) {
            resolve();
            return;
          }
          requestAnimationFrame(renderStep);
        };
        requestAnimationFrame(renderStep);
      });

      vid.pause();
      vid.muted = false;
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      await stopPromise;

      if (exportAbortRef.current) {
        setExporting(false);
        return;
      }

      const blob = new Blob(chunks, { type: mimeType });
      const url = URL.createObjectURL(blob);
      const filename = discord10MbMode
        ? buildDiscordCompressFilename(recording.filename).replace(/\.mp4$/i, '.webm')
        : buildClipFilename(recording.title, aspect, trim.startSec, trim.endSec, 'webm');
      const newClip: RecordingItem = {
        id: `clip-${Date.now().toString(36)}`,
        title: discord10MbMode
          ? `${recording.title} (Discord <10 MB)`
          : `${recording.title} (${aspect === 'vertical-9-16' ? '9:16 Short' : 'Clip'})`,
        filename,
        gameName: recording.gameName,
        createdAt: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        durationSec: Math.max(1, Math.round(trim.durationSec)),
        sizeBytes: blob.size,
        resolution: aspect === 'vertical-9-16' ? '720x1280' : '1280x720',
        fps: 30,
        codecLabel: 'WebM · Opus 320k',
        mimeType,
        kind: 'replay',
        url,
        chapters: [],
        isClip: true,
        clipAspect: aspect === 'vertical-9-16' ? '9:16' : '16:9',
      };

      onSaveExportedClip(newClip);
      setExportedClip({ url, filename, sizeBytes: blob.size });
      setExportProgress(100);
      onNotice?.(`Exported ${filename} (${formatBytes(blob.size)})`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to export clip.');
    } finally {
      setExporting(false);
    }
  };

  const isShortReady = aspect === 'vertical-9-16' && trim.durationSec <= SHORTS_MAX_SECONDS;
  const estBytes = discord10MbMode
    ? discordPlan.estimatedOutputBytes
    : estimateClipSizeBytes(trim.durationSec, aspect === 'vertical-9-16' ? 8000 : 12000);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Instant Clip Trimmer & Vertical 9:16 Shorts Exporter"
      data-testid="clip-trimmer-modal"
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl bg-[#101014] border border-white/[0.12] shadow-2xl flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#E11D48]/15 border border-[#E11D48]/35 flex items-center justify-center text-[#FB7185] shrink-0">
              <Scissors className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm font-semibold text-[#FAFAFA] truncate">
                Clip Trimmer &amp; Vertical 9:16 Shorts Exporter
              </h2>
              <p className="text-[11px] text-[#A1A1AA] truncate">{recording.filename}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={exporting}
            onClick={onClose}
            aria-label="Close clip trimmer"
            className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.06] disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Hidden source video driving canvas preview & export */}
        <video
          ref={videoRef}
          src={recording.url}
          preload="auto"
          playsInline
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0.5) {
              setTotalDuration(d);
              setEndSec((prev) => Math.min(d, Math.max(1, prev)));
            }
            window.setTimeout(drawPreviewFrame, 80);
          }}
          onSeeked={drawPreviewFrame}
          className="hidden"
        />

        {/* Body */}
        <div className="p-6 grid grid-cols-1 md:grid-cols-[1fr_320px] gap-6">
          {/* Left: Live Cropped Canvas Preview + Transport */}
          <div className="space-y-3 flex flex-col items-center">
            <div className="w-full rounded-xl bg-black border border-white/[0.08] flex items-center justify-center p-3 min-h-[320px]">
              <canvas
                ref={canvasRef}
                width={previewSize.w}
                height={previewSize.h}
                data-testid="clip-preview-canvas"
                className={`rounded-lg bg-black shadow-lg ${
                  aspect === 'vertical-9-16' ? 'h-[360px] w-auto aspect-[9/16]' : 'w-full aspect-video'
                }`}
              />
            </div>

            {/* Interactive Audio Waveform Timeline */}
            <div className="w-full rounded-xl bg-[#0B0B0F] border border-white/[0.08] p-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-[10px] font-mono text-[#A1A1AA]">
                <span>
                  AUDIO WAVEFORM {waveformDecodedReal ? '· LIVE PCM' : '· ENVELOPE PREVIEW'}
                </span>
                <span>Click waveform to scrub</span>
              </div>
              <canvas
                ref={waveformCanvasRef}
                width={520}
                height={58}
                data-testid="waveform-canvas"
                onClick={(e) => {
                  if (exporting || !videoRef.current) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                  const targetSec = ratio * totalDuration;
                  videoRef.current.currentTime = targetSec;
                  setCurrentSec(targetSec);
                }}
                className="w-full h-[58px] rounded-lg cursor-pointer block"
              />
            </div>

            <div className="w-full flex items-center justify-between gap-3 px-1">
              <button
                type="button"
                disabled={exporting}
                onClick={handleTogglePlay}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18181D] hover:bg-[#24242C] border border-white/[0.09] text-xs font-medium text-[#FAFAFA] disabled:opacity-40"
              >
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{playing ? 'Pause Preview' : 'Preview Clip'}</span>
              </button>

              <div className="text-xs font-mono text-[#A1A1AA] tabular-nums">
                {formatTimecode(Math.floor(currentSec))} / {formatTimecode(Math.ceil(totalDuration))}
              </div>
            </div>
          </div>

          {/* Right: Aspect, Vertical Framing, Chapter Markers, Trim Controls, Export */}
          <div className="space-y-4">
            {/* Aspect Ratio Selector */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-[#A1A1AA]">Export Format</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => setAspect('vertical-9-16')}
                  data-testid="trim-aspect-vertical"
                  className={`p-2.5 rounded-xl border text-left transition-colors ${
                    aspect === 'vertical-9-16'
                      ? 'bg-[#E11D48]/15 border-[#E11D48]/45 text-[#FAFAFA]'
                      : 'bg-[#0D0D10] border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    <RectangleVertical className="w-3.5 h-3.5" />
                    <span>9:16 Short</span>
                  </div>
                  <div className="text-[10px] text-[#A1A1AA] mt-0.5">Shorts · TikTok · Reels</div>
                </button>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => setAspect('landscape-16-9')}
                  data-testid="trim-aspect-landscape"
                  className={`p-2.5 rounded-xl border text-left transition-colors ${
                    aspect === 'landscape-16-9'
                      ? 'bg-white/[0.12] border-white/30 text-[#FAFAFA]'
                      : 'bg-[#0D0D10] border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    <RectangleHorizontal className="w-3.5 h-3.5" />
                    <span>16:9 Clip</span>
                  </div>
                  <div className="text-[10px] text-[#A1A1AA] mt-0.5">YouTube · Discord</div>
                </button>
              </div>
            </div>

            {/* 9:16 Framing Style */}
            {aspect === 'vertical-9-16' && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-[#A1A1AA]">Vertical 9:16 Framing</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'split-cam', label: 'Split Cam' },
                      { id: 'center', label: 'Center Crop' },
                      { id: 'gameplay-focus', label: 'Action Zoom' },
                    ] as { id: VerticalFramingMode; label: string }[]
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      disabled={exporting}
                      onClick={() => setVerticalFraming(mode.id)}
                      className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium transition-colors ${
                        verticalFraming === mode.id
                          ? 'bg-white/[0.14] border-white/30 text-[#FAFAFA]'
                          : 'bg-[#0D0D10] border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA]'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Trim Range Sliders */}
            <div className="p-3.5 rounded-xl bg-[#0D0D10] border border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#A1A1AA]">Clip Length</span>
                <span className="font-mono font-semibold text-[#FAFAFA] tabular-nums">
                  {trim.durationSec.toFixed(1)}s{' '}
                  {aspect === 'vertical-9-16' && (
                    <span className={isShortReady ? 'text-[#34D399]' : 'text-[#FBBF24]'}>
                      {isShortReady ? '· Short Ready' : '· >60s'}
                    </span>
                  )}
                </span>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-mono text-[#A1A1AA]">
                  <span>In Point</span>
                  <span className="text-[#FAFAFA]">{formatTimecode(Math.floor(trim.startSec))}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, totalDuration - 1)}
                  step={0.5}
                  disabled={exporting}
                  value={trim.startSec}
                  onChange={(e) => {
                    const nextStart = Number(e.target.value);
                    const clamped = clampTrimRange(nextStart, Math.max(endSec, nextStart + 1), totalDuration, 1);
                    setStartSec(clamped.startSec);
                    setEndSec(clamped.endSec);
                    if (videoRef.current) {
                      videoRef.current.currentTime = clamped.startSec;
                      setCurrentSec(clamped.startSec);
                    }
                  }}
                  aria-label="Clip start time"
                  className="w-full accent-[#E11D48]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-mono text-[#A1A1AA]">
                  <span>Out Point</span>
                  <span className="text-[#FAFAFA]">{formatTimecode(Math.ceil(trim.endSec))}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={Math.max(1, totalDuration)}
                  step={0.5}
                  disabled={exporting}
                  value={trim.endSec}
                  onChange={(e) => {
                    const nextEnd = Number(e.target.value);
                    const clamped = clampTrimRange(Math.min(startSec, nextEnd - 1), nextEnd, totalDuration, 1);
                    setStartSec(clamped.startSec);
                    setEndSec(clamped.endSec);
                  }}
                  aria-label="Clip end time"
                  className="w-full accent-[#E11D48]"
                />
              </div>

              {/* 1-Click Auto-Cut Dead Air / Silence Remover */}
              <div className="pt-2.5 border-t border-white/[0.06] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#E4E4E7]">
                    <VolumeX className="w-3.5 h-3.5 text-[#38BDF8]" />
                    <span>Auto-Cut Dead Air</span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoCutSilence}
                    disabled={exporting}
                    data-testid="toggle-autocut-silence"
                    onClick={() => setAutoCutSilence((v) => !v)}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                      autoCutSilence ? 'bg-[#38BDF8]' : 'bg-[#27272A]'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                        autoCutSilence ? 'translate-x-4' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {autoCutSilence && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[10px] font-mono text-[#A1A1AA]">
                      <span>Silence Gate</span>
                      <span className="text-[#38BDF8]">{silenceThresholdPct}%</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={45}
                      step={1}
                      disabled={exporting}
                      value={silenceThresholdPct}
                      aria-label="Dead air silence threshold"
                      onChange={(e) => setSilenceThresholdPct(Number(e.target.value))}
                      className="w-full accent-[#38BDF8]"
                    />
                    <p
                      data-testid="dead-air-summary"
                      className="text-[10px] font-mono text-[#34D399]"
                    >
                      {deadAirStats.cutSec > 0
                        ? `Skipping ${deadAirStats.cutSec.toFixed(1)}s dead air · ${deadAirStats.segmentCount} active cuts (${deadAirStats.keptSec.toFixed(1)}s final)`
                        : 'Audio active across range — raise gate to trim pauses'}
                    </p>
                  </div>
                )}
              </div>

              {/* Burned-In Word-by-Word Pop Captions (TikTok / Shorts / Reels) */}
              <div className="pt-2.5 border-t border-white/[0.06] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#E4E4E7]">
                    Word-Pop Captions (Burn-In)
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={burnCaptions}
                    disabled={exporting}
                    data-testid="toggle-wordpop-captions"
                    onClick={() => setBurnCaptions((v) => !v)}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                      burnCaptions ? 'bg-[#FACC15]' : 'bg-[#27272A]'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                        burnCaptions ? 'translate-x-4' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
                {burnCaptions && (
                  <textarea
                    rows={2}
                    value={captionScript}
                    disabled={exporting}
                    onChange={(e) => setCaptionScript(e.target.value)}
                    placeholder="Type hook or spoken lines for animated word-by-word captions..."
                    data-testid="wordpop-caption-input"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#09090B] border border-white/[0.09] text-[11px] text-[#FAFAFA] placeholder:text-[#52525B] focus:outline-none focus:border-white/25 resize-none"
                  />
                )}
              </div>

              {/* 1-Click Discord (<10 MB) Compression Mode */}
              <div className="pt-2.5 border-t border-white/[0.06] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#E4E4E7]">
                    Discord &lt;10 MB Auto-Fit
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={discord10MbMode}
                    disabled={exporting}
                    data-testid="toggle-discord-10mb"
                    onClick={() => setDiscord10MbMode((v) => !v)}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                      discord10MbMode ? 'bg-[#5865F2]' : 'bg-[#27272A]'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                        discord10MbMode ? 'translate-x-4' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
                {discord10MbMode && (
                  <p className="text-[10px] font-mono text-[#A5B4FC]">
                    Auto-tuned {discordPlan.videoBitrateKbps} kbps video + {discordPlan.audioBitrateKbps}k audio · stays under 10 MB
                  </p>
                )}
              </div>

              {/* Instant Lossless Stream-Copy Mode (16:9 native files without re-encoding) */}
              {recording.nativeFilePath && (
                <div className="pt-2.5 border-t border-white/[0.06] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#E4E4E7]">
                      Instant Lossless Cut (No Re-Encode)
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={instantLosslessCopy && canUseInstantLossless}
                      disabled={exporting}
                      data-testid="toggle-instant-lossless-cut"
                      onClick={() => {
                        const next = !(instantLosslessCopy && canUseInstantLossless);
                        setInstantLosslessCopy(next);
                        if (next) {
                          setAspect('landscape-16-9');
                          setBurnCaptions(false);
                          setAutoCutSilence(false);
                          setDiscord10MbMode(false);
                        }
                      }}
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                        instantLosslessCopy && canUseInstantLossless
                          ? 'bg-emerald-500'
                          : 'bg-[#27272A]'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                          instantLosslessCopy && canUseInstantLossless
                            ? 'translate-x-4'
                            : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                  <p className="text-[10px] text-[#A1A1AA]">
                    Stream-copies original 2K/4K video &amp; all audio tracks in ~1 second with 0% quality loss.
                  </p>
                </div>
              )}

              <div className="text-[10px] font-mono text-[#71717A] flex items-center justify-between pt-1 border-t border-white/[0.06]">
                <span>Est. Output</span>
                <span className={discord10MbMode ? 'text-[#34D399]' : ''}>~{formatBytes(estBytes)}</span>
              </div>
            </div>

            {/* Chapter Marker Quick-Jump */}
            {recording.chapters.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#A1A1AA]">
                  <Bookmark className="w-3 h-3 text-[#FB7185]" />
                  <span>Jump to Chapter Marker</span>
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  {recording.chapters.map((ch, idx) => (
                    <button
                      key={`${ch.timeSec}-${idx}`}
                      type="button"
                      disabled={exporting}
                      onClick={() => handleJumpToChapter(ch.timeSec)}
                      className="px-2 py-1 rounded-md bg-[#16161B] hover:bg-[#22222A] border border-white/[0.08] text-[11px] font-mono text-[#E4E4E7]"
                    >
                      {formatTimecode(ch.timeSec)} · {ch.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {errorMsg && (
              <p className="text-xs text-[#FDA4AF] bg-[#E11D48]/10 border border-[#E11D48]/30 rounded-lg px-3 py-2">
                {errorMsg}
              </p>
            )}

            {/* Export Action / Progress */}
            {exporting ? (
              <div className="space-y-2 p-3 rounded-xl bg-[#16161B] border border-white/[0.1]">
                <div className="flex items-center justify-between text-xs text-[#FAFAFA]">
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FB7185]" />
                    <span>
                      {instantLosslessCopy && canUseInstantLossless
                        ? 'Stream-Copying Lossless Cut...'
                        : `Rendering ${aspect === 'vertical-9-16' ? '9:16 Short' : '16:9 Clip'}...`}
                    </span>
                  </span>
                  <span className="font-mono tabular-nums">{exportProgress}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full bg-[#E11D48] transition-all duration-150"
                    style={{ width: `${exportProgress}%` }}
                  />
                </div>
              </div>
            ) : exportedClip ? (
              <div className="space-y-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Saved to Recordings ({formatBytes(exportedClip.sizeBytes)})</span>
                </div>
                <a
                  href={exportedClip.url}
                  download={exportedClip.filename}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Clip</span>
                </a>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  void handleExportClip();
                }}
                data-testid="export-clip-btn"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#E11D48] hover:bg-[#F43F5E] text-xs font-semibold text-white transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {instantLosslessCopy && canUseInstantLossless
                    ? 'Instant Lossless Cut (~1s)'
                    : discord10MbMode
                      ? 'Export Discord <10 MB Clip'
                      : aspect === 'vertical-9-16'
                        ? 'Export 9:16 Vertical Short'
                        : 'Export 16:9 Highlight Clip'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
