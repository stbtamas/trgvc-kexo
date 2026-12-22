import { useEffect, useRef, useState } from 'react';
import { Download, Image as ImageIcon, Save, Sparkles, X } from 'lucide-react';
import { RecordingItem } from '../types/studio';
import {
  buildThumbnailFilename,
  resolveThumbnailDimensions,
  THUMBNAIL_STYLE_PRESETS,
  ThumbnailAspect,
  ThumbnailStyleId,
} from '../utils/nextGenSuite';
import {
  DEFAULT_THUMBNAIL_STYLE,
  renderThumbnailToCanvas,
  ThumbnailLayoutId,
  ThumbnailStyleConfig,
} from '../utils/studioProFeatures';

interface ThumbnailStudioModalProps {
  recording: RecordingItem | null;
  onClose: () => void;
  onSaveThumbnail?: (item: RecordingItem) => void;
  onNotice?: (message: string) => void;
}

const ACCENT_SWATCHES = ['#E11D48', '#F59E0B', '#10B981', '#3B82F6', '#A855F7', '#06B6D4'];

export function ThumbnailStudioModal({
  recording,
  onClose,
  onSaveThumbnail,
  onNotice,
}: ThumbnailStudioModalProps) {
  const [config, setConfig] = useState<ThumbnailStyleConfig>(DEFAULT_THUMBNAIL_STYLE);
  const [aspect, setAspect] = useState<ThumbnailAspect>('16:9');
  const [activePresetId, setActivePresetId] = useState<ThumbnailStyleId>('esports-red');
  const [seekSec, setSeekSec] = useState(0);
  const [durationSec, setDurationSec] = useState(1);
  const [mediaReady, setMediaReady] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!recording) return;
    setMediaReady(false);
    setSeekSec(0);
    setDurationSec(Math.max(1, recording.durationSec || 1));
    const cleanBaseTitle = (recording.title || 'EPIC CLUTCH MOMENT')
      .replace(/\s*[—-]\s*\d{4}-\d{2}-\d{2}.*$/, '')
      .trim();
    const defaultHeadline =
      cleanBaseTitle && cleanBaseTitle.length > 0
        ? cleanBaseTitle.length <= 16
          ? `${cleanBaseTitle} HIGHLIGHTS!`
          : cleanBaseTitle
        : 'EPIC CLUTCH MOMENT!';
    setConfig({
      ...DEFAULT_THUMBNAIL_STYLE,
      headline: defaultHeadline.toUpperCase().slice(0, 40),
      subtext: (recording.gameName || 'KEXO STUDIO').toUpperCase().slice(0, 32),
      badgeText: recording.resolution || '1080P 60FPS',
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, recording]);

  const drawPreview = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let source: HTMLVideoElement | HTMLImageElement | null = null;
    if (recording?.kind === 'screenshot' && imgRef.current && imgRef.current.complete) {
      source = imgRef.current;
    } else if (videoRef.current && videoRef.current.videoWidth > 0) {
      source = videoRef.current;
    }
    renderThumbnailToCanvas(ctx, canvas.width, canvas.height, source, config);
  };

  useEffect(() => {
    if (!recording) return;
    drawPreview();
  }, [aspect, config, mediaReady, recording, seekSec]);

  if (!recording) return null;

  const dims = resolveThumbnailDimensions(aspect);

  const handleSeek = (nextSec: number) => {
    setSeekSec(nextSec);
    if (videoRef.current) {
      try {
        videoRef.current.currentTime = nextSec;
      } catch {
        // ignore seek before ready
      }
    }
  };

  const applyPreset = (presetId: ThumbnailStyleId) => {
    const preset = THUMBNAIL_STYLE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(presetId);
    setConfig((prev) => ({
      ...prev,
      accent: preset.accent,
      darkenBg: Math.round(preset.vignetteStrength * 75),
      glowIntensity: presetId === 'clean-pro' ? 28 : 78,
    }));
  };

  const handleDownloadPng = () => {
    drawPreview();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const filename = buildThumbnailFilename(config.headline || recording.title, aspect);
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    a.click();
    onNotice?.(`Downloaded ${dims.width}×${dims.height} thumbnail PNG (${filename}).`);
  };

  const handleSaveToGallery = () => {
    drawPreview();
    const canvas = canvasRef.current;
    if (!canvas || !onSaveThumbnail) return;
    const dataUrl = canvas.toDataURL('image/png');
    const filename = buildThumbnailFilename(config.headline || recording.title, aspect);
    const approxBytes = Math.round((dataUrl.length * 3) / 4);
    onSaveThumbnail({
      id: `thumb-${Date.now().toString(36)}`,
      title: `${config.headline || recording.title} (${aspect} Cover)`,
      filename,
      gameName: recording.gameName,
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      durationSec: 0,
      sizeBytes: approxBytes,
      resolution: `${dims.width}x${dims.height}`,
      fps: 0,
      codecLabel: 'PNG Thumbnail',
      mimeType: 'image/png',
      kind: 'screenshot',
      url: dataUrl,
      chapters: [],
      clipAspect: aspect,
      starred: true,
    });
    onNotice?.(`Saved ${aspect} thumbnail to Recordings & Clips gallery.`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="thumbnail-studio-title"
      data-testid="thumbnail-studio-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl max-h-[92vh] rounded-2xl bg-[#111116] border border-white/[0.12] shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.08] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#E11D48]/15 border border-[#E11D48]/30 flex items-center justify-center text-[#FB7185]">
              <ImageIcon className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="thumbnail-studio-title"
                className="font-display text-sm font-semibold text-[#FAFAFA]"
              >
                YouTube &amp; TikTok Thumbnail Studio ({dims.width}×{dims.height})
              </h2>
              <p className="text-[11px] text-[#A1A1AA] truncate max-w-md">{recording.title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Thumbnail Studio"
            className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.08]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Hidden backing media element for crisp frame extraction */}
        {recording.kind === 'screenshot' ? (
          <img
            ref={imgRef}
            src={recording.url}
            alt=""
            className="hidden"
            onLoad={() => {
              setMediaReady(true);
              drawPreview();
            }}
          />
        ) : (
          <video
            ref={videoRef}
            src={recording.url}
            muted
            playsInline
            preload="auto"
            className="hidden"
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0) setDurationSec(d);
            }}
            onLoadedData={() => {
              setMediaReady(true);
              drawPreview();
            }}
            onSeeked={() => drawPreview()}
          />
        )}

        <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5 p-5">
          {/* Left: Live Preview + Frame Scrubber */}
          <div className="space-y-3">
            <div
              className={`mx-auto rounded-xl overflow-hidden border border-white/[0.12] bg-black shadow-2xl ${
                aspect === '9:16' ? 'aspect-[9/16] max-h-[540px]' : 'aspect-video w-full'
              }`}
            >
              <canvas
                ref={canvasRef}
                width={dims.width}
                height={dims.height}
                data-testid="thumbnail-preview-canvas"
                className="w-full h-full block"
              />
            </div>

            {recording.kind !== 'screenshot' && (
              <div className="rounded-xl bg-[#09090B] border border-white/[0.08] p-3 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-[#A1A1AA]">
                  <span className="font-medium text-[#E4E4E7]">Capture Frame Position</span>
                  <span className="font-mono tabular-nums">
                    {seekSec.toFixed(2)}s / {durationSec.toFixed(2)}s
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0.1, durationSec)}
                  step={0.05}
                  value={seekSec}
                  onChange={(e) => handleSeek(Number(e.target.value))}
                  aria-label="Scrub video frame for thumbnail"
                  className="studio-slider w-full"
                />
              </div>
            )}
          </div>

          {/* Right: Typography & Look Controls */}
          <div className="space-y-3.5">
            <div className="grid grid-cols-2 gap-1.5">
              {(['16:9', '9:16'] as ThumbnailAspect[]).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  data-testid={`thumb-aspect-${ratio}`}
                  onClick={() => setAspect(ratio)}
                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors ${
                    aspect === ratio
                      ? 'bg-[#E11D48] text-white border-[#FB7185]'
                      : 'bg-[#16161B] text-[#A1A1AA] border-white/[0.08] hover:text-[#FAFAFA]'
                  }`}
                >
                  {ratio === '16:9' ? '16:9 YouTube (1280×720)' : '9:16 TikTok Cover'}
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-[#A1A1AA]">Pro Style Preset</label>
              <div className="grid grid-cols-2 gap-1.5">
                {THUMBNAIL_STYLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.id)}
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors flex items-center gap-1.5 ${
                      activePresetId === preset.id
                        ? 'bg-white/[0.12] text-[#FAFAFA] border-white/30 font-semibold'
                        : 'bg-[#16161B] text-[#A1A1AA] border-white/[0.08] hover:text-[#FAFAFA]'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: preset.accent }}
                    />
                    <span className="truncate">{preset.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[#A1A1AA]">Headline</label>
              <input
                type="text"
                value={config.headline}
                onChange={(e) => setConfig((prev) => ({ ...prev, headline: e.target.value }))}
                maxLength={56}
                data-testid="thumbnail-headline-input"
                className="w-full px-3 py-2 rounded-xl bg-[#09090B] border border-white/[0.1] text-xs font-semibold text-[#FAFAFA] focus:outline-none focus:border-white/30"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#A1A1AA]">Top Badge</label>
                <input
                  type="text"
                  value={config.badgeText}
                  onChange={(e) => setConfig((prev) => ({ ...prev, badgeText: e.target.value }))}
                  maxLength={22}
                  className="w-full px-2.5 py-2 rounded-xl bg-[#09090B] border border-white/[0.1] text-xs font-mono text-[#FAFAFA] focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#A1A1AA]">Game Tag</label>
                <input
                  type="text"
                  value={config.subtext}
                  onChange={(e) => setConfig((prev) => ({ ...prev, subtext: e.target.value }))}
                  maxLength={40}
                  className="w-full px-2.5 py-2 rounded-xl bg-[#09090B] border border-white/[0.1] text-xs font-mono text-[#FAFAFA] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-[#A1A1AA]">Layout Style</label>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'impact-left', label: 'Impact Left' },
                    { id: 'bold-bottom', label: 'Bold Center' },
                    { id: 'esports-split', label: 'Esports Low' },
                  ] as { id: ThumbnailLayoutId; label: string }[]
                ).map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => setConfig((prev) => ({ ...prev, layout: l.id }))}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium transition-colors ${
                      config.layout === l.id
                        ? 'bg-[#FAFAFA] text-[#09090B] border-white font-semibold'
                        : 'bg-[#16161B] text-[#A1A1AA] border-white/[0.08] hover:text-[#FAFAFA]'
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-[#A1A1AA]">Accent Color</label>
              <div className="flex items-center gap-2">
                {ACCENT_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Select accent ${hex}`}
                    onClick={() => setConfig((prev) => ({ ...prev, accent: hex }))}
                    className={`w-7 h-7 rounded-lg border-2 transition-transform ${
                      config.accent === hex ? 'border-white scale-110' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-2 rounded-xl bg-[#09090B] border border-white/[0.08] p-3">
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-[#A1A1AA]">
                  <span>Edge Glow</span>
                  <span className="font-mono">{config.glowIntensity}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={config.glowIntensity}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, glowIntensity: Number(e.target.value) }))
                  }
                  className="studio-slider w-full"
                />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-[#A1A1AA]">
                  <span>Backdrop Contrast</span>
                  <span className="font-mono">{config.darkenBg}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={70}
                  value={config.darkenBg}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, darkenBg: Number(e.target.value) }))
                  }
                  className="studio-slider w-full"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={handleDownloadPng}
                data-testid="download-thumbnail-png-btn"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Export {dims.width}×{dims.height} PNG</span>
              </button>
              {onSaveThumbnail && (
                <button
                  type="button"
                  onClick={handleSaveToGallery}
                  data-testid="save-thumbnail-gallery-btn"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#16161B] hover:bg-[#222229] border border-white/[0.12] text-xs font-semibold text-[#FAFAFA] transition-colors"
                >
                  <Save className="w-3.5 h-3.5 text-[#34D399]" />
                  <span>Save to Recordings Gallery</span>
                </button>
              )}
            </div>
            <p className="text-[11px] text-[#71717A] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#FB7185] shrink-0" />
              <span>Instant zero-upload export directly from your clip frame.</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
