import React from 'react';
import { Maximize2, RotateCcw, Upload } from 'lucide-react';
import { BASE_HEIGHT, BASE_WIDTH, DEFAULT_FILTERS } from '../data/defaultStudio';
import { SceneSource, TrgvcMotionVariant } from '../types/studio';
import { getTrgvcTemplateMeta, TRGVC_ACCENT_SWATCHES, TRGVC_SCENE_TEMPLATES } from '../utils/trgvcScenes';
import { ToggleSwitch } from './ToggleSwitch';

interface SourceInspectorProps {
  source: SceneSource | null;
  onUpdateSource: (patch: Partial<SceneSource>) => void;
}

export function SourceInspector({ source, onUpdateSource }: SourceInspectorProps) {
  if (!source) {
    return (
      <section aria-label="Source Inspector" className="px-4 py-5 border-b border-white/[0.06]">
        <h2 className="font-display text-xs font-semibold tracking-wide text-[#FAFAFA]">
          Inspector
        </h2>
        <p className="mt-2 text-xs text-[#71717A] leading-relaxed">
          Select a source layer on the canvas or in the Sources stack to adjust position, mask radius, chroma key, or color filters.
        </p>
      </section>
    );
  }

  const updateTransform = (patch: Partial<SceneSource['transform']>) => {
    onUpdateSource({ transform: { ...source.transform, ...patch } });
  };

  const updateFilters = (patch: Partial<SceneSource['filters']>) => {
    onUpdateSource({ filters: { ...source.filters, ...patch } });
  };

  const updateSettings = (patch: Partial<SceneSource['settings']>) => {
    onUpdateSource({ settings: { ...source.settings, ...patch } });
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateSettings({ imageUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <section aria-label="Source Inspector" className="border-b border-white/[0.06]">
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06]">
        <div className="min-w-0">
          <h2 className="font-display text-xs font-semibold text-[#FAFAFA] truncate">
            {source.name}
          </h2>
          <p className="text-[11px] text-[#71717A] capitalize">{source.kind} layer</p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() =>
              updateTransform({ x: 0, y: 0, width: BASE_WIDTH, height: BASE_HEIGHT, cornerRadius: 0 })
            }
            title="Fit to canvas"
            aria-label="Fit source to canvas"
            className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.06] transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => updateFilters({ ...DEFAULT_FILTERS })}
            title="Reset filters"
            aria-label="Reset source filters"
            className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.06] transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* Kind-specific content controls */}
        {source.kind === 'text' && (
          <div className="space-y-2.5">
            <div>
              <label htmlFor="insp-text" className="block text-[11px] text-[#A1A1AA] mb-1">
                Primary Text
              </label>
              <input
                id="insp-text"
                type="text"
                value={source.settings.text || ''}
                onChange={(e) => updateSettings({ text: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#0D0D10] border border-white/[0.08] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
              />
            </div>
            <div>
              <label htmlFor="insp-subtitle" className="block text-[11px] text-[#A1A1AA] mb-1">
                Subtitle
              </label>
              <input
                id="insp-subtitle"
                type="text"
                value={source.settings.subtitle || ''}
                onChange={(e) => updateSettings({ subtitle: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#0D0D10] border border-white/[0.08] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
              />
            </div>
          </div>
        )}

        {source.kind === 'browser' && (
          <div className="space-y-1.5">
            <label htmlFor="insp-browser-widget" className="block text-[11px] text-[#A1A1AA]">
              Widget Mode
            </label>
            <select
              id="insp-browser-widget"
              value={source.settings.browserWidget || 'clock'}
              onChange={(e) =>
                updateSettings({
                  browserWidget: e.target.value as SceneSource['settings']['browserWidget'],
                })
              }
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#0D0D10] border border-white/[0.08] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
            >
              <option value="clock">Studio Digital Clock</option>
              <option value="waveform">Audio Spectrum Visualizer</option>
              <option value="alerts">OBS Stream Alert Banner</option>
            </select>
          </div>
        )}

        {source.kind === 'image' && (
          <div>
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] text-xs font-medium text-[#FAFAFA] cursor-pointer transition-colors">
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Local Image</span>
              <input type="file" accept="image/*" onChange={handleImageUpload} className="sr-only" />
            </label>
          </div>
        )}

        {source.kind === 'color' && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] text-[#A1A1AA]">Matte Gradient</span>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label="Start color"
                value={source.settings.color || '#111827'}
                onChange={(e) => updateSettings({ color: e.target.value })}
                className="w-7 h-6 rounded-md border border-white/[0.12] bg-transparent cursor-pointer"
              />
              <input
                type="color"
                aria-label="End color"
                value={source.settings.gradientTo || '#1E293B'}
                onChange={(e) => updateSettings({ gradientTo: e.target.value })}
                className="w-7 h-6 rounded-md border border-white/[0.12] bg-transparent cursor-pointer"
              />
            </div>
          </div>
        )}

        {source.kind === 'motion' && (
          <div className="space-y-3" data-testid="trgvc-motion-inspector">
            <div>
              <label htmlFor="insp-motion-variant" className="block text-[11px] text-[#A1A1AA] mb-1">
                TRGVC Motion Style
              </label>
              <select
                id="insp-motion-variant"
                value={source.settings.motionVariant || 'starting-soon'}
                onChange={(e) => {
                  const nextVariant = e.target.value as TrgvcMotionVariant;
                  const meta = getTrgvcTemplateMeta(nextVariant);
                  updateSettings({
                    motionVariant: nextVariant,
                    text: meta.defaultHeadline,
                    subtitle: meta.defaultSubtitle,
                    motionSocial: meta.defaultSocial,
                    motionAccent: meta.defaultAccent,
                    countdownMinutes: meta.defaultCountdownMinutes,
                    countdownResetAt: performance.now(),
                  });
                }}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#0D0D10] border border-white/[0.08] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
              >
                {TRGVC_SCENE_TEMPLATES.map((tpl) => (
                  <option key={tpl.variant} value={tpl.variant}>
                    {tpl.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="insp-motion-headline" className="block text-[11px] text-[#A1A1AA] mb-1">
                Headline
              </label>
              <input
                id="insp-motion-headline"
                type="text"
                value={source.settings.text || ''}
                onChange={(e) => updateSettings({ text: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#0D0D10] border border-white/[0.08] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
              />
            </div>

            <div>
              <label htmlFor="insp-motion-subtitle" className="block text-[11px] text-[#A1A1AA] mb-1">
                Status Subtitle
              </label>
              <input
                id="insp-motion-subtitle"
                type="text"
                value={source.settings.subtitle || ''}
                onChange={(e) => updateSettings({ subtitle: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#0D0D10] border border-white/[0.08] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
              />
            </div>

            <div>
              <label htmlFor="insp-motion-social" className="block text-[11px] text-[#A1A1AA] mb-1">
                Footer / Channel Tag
              </label>
              <input
                id="insp-motion-social"
                type="text"
                value={source.settings.motionSocial || ''}
                onChange={(e) => updateSettings({ motionSocial: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#0D0D10] border border-white/[0.08] font-mono text-[11px] text-[#FAFAFA] focus:outline-none focus:border-white/30"
              />
            </div>

            <div>
              <span className="block text-[11px] text-[#A1A1AA] mb-1.5">TRGVC Accent Color</span>
              <div className="flex items-center gap-1.5">
                {TRGVC_ACCENT_SWATCHES.map((sw) => {
                  const active =
                    (source.settings.motionAccent || '#E11D48').toLowerCase() ===
                    sw.hex.toLowerCase();
                  return (
                    <button
                      key={sw.id}
                      type="button"
                      onClick={() => updateSettings({ motionAccent: sw.hex })}
                      aria-label={`Set accent ${sw.label}`}
                      title={sw.label}
                      className={`w-6 h-6 rounded-md border transition-transform ${
                        active
                          ? 'border-white scale-110'
                          : 'border-white/15 hover:border-white/40'
                      }`}
                      style={{ backgroundColor: sw.hex }}
                    />
                  );
                })}
                <input
                  type="color"
                  aria-label="Custom TRGVC accent color"
                  value={source.settings.motionAccent || '#E11D48'}
                  onChange={(e) => updateSettings({ motionAccent: e.target.value })}
                  className="ml-auto w-7 h-6 rounded-md border border-white/[0.12] bg-transparent cursor-pointer"
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1.5">
                <span className="text-[#A1A1AA]">Animation Speed</span>
                <span className="font-mono text-[#E4E4E7] tabular-nums">
                  {(source.settings.motionSpeed ?? 1).toFixed(1)}x
                </span>
              </div>
              <input
                type="range"
                min={50}
                max={200}
                step={10}
                value={Math.round((source.settings.motionSpeed ?? 1) * 100)}
                aria-label="Motion animation speed"
                onChange={(e) => updateSettings({ motionSpeed: Number(e.target.value) / 100 })}
                className="studio-slider w-full"
              />
            </div>

            {(source.settings.motionVariant || 'starting-soon') === 'starting-soon' && (
              <div className="pt-2 border-t border-white/[0.06] space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#A1A1AA]">Countdown Timer</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[#E4E4E7] tabular-nums">
                      {(source.settings.countdownMinutes ?? 5) === 0
                        ? 'Hidden'
                        : `${source.settings.countdownMinutes ?? 5} min`}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateSettings({ countdownResetAt: performance.now() })}
                      className="px-2 py-0.5 rounded bg-white/[0.08] hover:bg-white/[0.14] text-[10px] font-medium text-[#FAFAFA] transition-colors"
                    >
                      Restart
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={20}
                  step={1}
                  value={source.settings.countdownMinutes ?? 5}
                  aria-label="Starting soon countdown minutes"
                  onChange={(e) =>
                    updateSettings({
                      countdownMinutes: Number(e.target.value),
                      countdownResetAt: performance.now(),
                    })
                  }
                  className="studio-slider w-full"
                />
              </div>
            )}

            <div className="pt-2 border-t border-white/[0.06] space-y-2">
              <div className="flex items-center justify-between text-xs text-[#E4E4E7]">
                <span>Animated Backdrop Grid</span>
                <ToggleSwitch
                  checked={source.settings.showGrid !== false}
                  onChange={(v) => updateSettings({ showGrid: v })}
                  ariaLabel="Toggle animated backdrop grid"
                />
              </div>
              {(source.settings.motionVariant || 'starting-soon') !== 'just-chatting' && (
                <div className="flex items-center justify-between text-xs text-[#E4E4E7]">
                  <span>Audio Equalizer Ribbon</span>
                  <ToggleSwitch
                    checked={source.settings.showAudioBars !== false}
                    onChange={(v) => updateSettings({ showAudioBars: v })}
                    ariaLabel="Toggle audio equalizer ribbon"
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* Transform coordinates */}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="insp-x" className="block text-[11px] text-[#71717A] mb-1">
              X (px)
            </label>
            <input
              id="insp-x"
              type="number"
              value={Math.round(source.transform.x)}
              onChange={(e) => updateTransform({ x: Number(e.target.value) || 0 })}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#0D0D10] border border-white/[0.08] font-mono text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
            />
          </div>
          <div>
            <label htmlFor="insp-y" className="block text-[11px] text-[#71717A] mb-1">
              Y (px)
            </label>
            <input
              id="insp-y"
              type="number"
              value={Math.round(source.transform.y)}
              onChange={(e) => updateTransform({ y: Number(e.target.value) || 0 })}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#0D0D10] border border-white/[0.08] font-mono text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
            />
          </div>
          <div>
            <label htmlFor="insp-w" className="block text-[11px] text-[#71717A] mb-1">
              Width
            </label>
            <input
              id="insp-w"
              type="number"
              value={Math.round(source.transform.width)}
              onChange={(e) => updateTransform({ width: Math.max(60, Number(e.target.value) || 60) })}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#0D0D10] border border-white/[0.08] font-mono text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
            />
          </div>
          <div>
            <label htmlFor="insp-h" className="block text-[11px] text-[#71717A] mb-1">
              Height
            </label>
            <input
              id="insp-h"
              type="number"
              value={Math.round(source.transform.height)}
              onChange={(e) => updateTransform({ height: Math.max(40, Number(e.target.value) || 40) })}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#0D0D10] border border-white/[0.08] font-mono text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
            />
          </div>
        </div>

        {/* Sliders: Opacity, Corner Radius, Brightness, Blur */}
        <div className="space-y-3">
          <div>
            <div className="flex justify-between text-[11px] mb-1.5">
              <span className="text-[#A1A1AA]">Opacity</span>
              <span className="font-mono text-[#E4E4E7]">{Math.round(source.transform.opacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              value={Math.round(source.transform.opacity * 100)}
              aria-label="Source opacity"
              onChange={(e) => updateTransform({ opacity: Number(e.target.value) / 100 })}
              className="studio-slider w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1.5">
              <span className="text-[#A1A1AA]">Corner Radius</span>
              <span className="font-mono text-[#E4E4E7]">{source.transform.cornerRadius} px</span>
            </div>
            <input
              type="range"
              min={0}
              max={160}
              value={source.transform.cornerRadius}
              aria-label="Source corner radius"
              onChange={(e) => updateTransform({ cornerRadius: Number(e.target.value) })}
              className="studio-slider w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1.5">
              <span className="text-[#A1A1AA]">Brightness</span>
              <span className="font-mono text-[#E4E4E7]">{source.filters.brightness}%</span>
            </div>
            <input
              type="range"
              min={50}
              max={150}
              value={source.filters.brightness}
              aria-label="Source brightness"
              onChange={(e) => updateFilters({ brightness: Number(e.target.value) })}
              className="studio-slider w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1.5">
              <span className="text-[#A1A1AA]">Contrast</span>
              <span className="font-mono text-[#E4E4E7]">{source.filters.contrast}%</span>
            </div>
            <input
              type="range"
              min={50}
              max={150}
              value={source.filters.contrast}
              aria-label="Source contrast"
              onChange={(e) => updateFilters({ contrast: Number(e.target.value) })}
              className="studio-slider w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1.5">
              <span className="text-[#A1A1AA]">Saturation</span>
              <span className="font-mono text-[#E4E4E7]">{source.filters.saturation}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={200}
              value={source.filters.saturation}
              aria-label="Source saturation"
              onChange={(e) => updateFilters({ saturation: Number(e.target.value) })}
              className="studio-slider w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1.5">
              <span className="text-[#A1A1AA]">Gaussian Blur</span>
              <span className="font-mono text-[#E4E4E7]">{source.filters.blur} px</span>
            </div>
            <input
              type="range"
              min={0}
              max={20}
              value={source.filters.blur}
              aria-label="Source blur"
              onChange={(e) => updateFilters({ blur: Number(e.target.value) })}
              className="studio-slider w-full"
            />
          </div>
        </div>

        {/* Chroma Key toggle for camera / display */}
        {(source.kind === 'camera' || source.kind === 'display') && (
          <div className="pt-3 border-t border-white/[0.06] space-y-2.5">
            <div className="flex items-center justify-between text-xs text-[#E4E4E7]">
              <span>Chroma Key Filter</span>
              <ToggleSwitch
                checked={source.filters.chromaKeyEnabled}
                onChange={(v) => updateFilters({ chromaKeyEnabled: v })}
                ariaLabel="Toggle chroma key filter"
              />
            </div>
            {source.filters.chromaKeyEnabled && (
              <div>
                <div className="flex justify-between text-[11px] mb-1.5">
                  <span className="text-[#A1A1AA]">Key Similarity</span>
                  <span className="font-mono text-[#E4E4E7]">{source.filters.chromaKeySimilarity}%</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={95}
                  value={source.filters.chromaKeySimilarity}
                  aria-label="Chroma key similarity"
                  onChange={(e) => updateFilters({ chromaKeySimilarity: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </div>
            )}
          </div>
        )}

        {/* Reconstructed OBS Filters Metadata */}
        {source.obsFilters && source.obsFilters.length > 0 && (
          <div
            className="pt-3 border-t border-white/[0.06] space-y-2"
            data-testid="inspector-obs-filters"
          >
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-[#A1A1AA]">Reconstructed OBS Filters</span>
              <span className="font-mono text-[#71717A]">{source.obsFilters.length}</span>
            </div>
            <ul className="space-y-1">
              {source.obsFilters.map((f, idx) => (
                <li
                  key={`${f.obsId}-${idx}`}
                  className="flex items-center justify-between gap-2 px-2 py-1 rounded-md bg-[#0D0D10] border border-white/[0.06] text-[11px]"
                >
                  <span className={f.enabled ? 'text-[#E4E4E7] truncate' : 'text-[#52525B] line-through truncate'}>
                    {f.name}
                  </span>
                  <span
                    className={`font-mono text-[10px] shrink-0 ${
                      f.mappedTo ? 'text-[#34D399]' : 'text-[#71717A]'
                    }`}
                  >
                    {f.mappedTo || f.obsId}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
