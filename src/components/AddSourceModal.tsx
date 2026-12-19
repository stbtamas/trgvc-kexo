import React, { useState } from 'react';
import { Camera, Clapperboard, Globe, Image as ImageIcon, Monitor, Palette, Type, Users, X } from 'lucide-react';
import { CameraSlot, SourceKind, TrgvcMotionVariant } from '../types/studio';
import { TRGVC_SCENE_TEMPLATES } from '../utils/trgvcScenes';

interface AddSourceModalProps {
  open: boolean;
  onClose: () => void;
  onAdd: (
    kind: SourceKind,
    name: string,
    extra?: {
      text?: string;
      url?: string;
      color?: string;
      motionVariant?: TrgvcMotionVariant;
      cameraSlot?: CameraSlot;
    }
  ) => void;
}

const SOURCE_OPTIONS: {
  kind: SourceKind;
  label: string;
  obsId: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    kind: 'display',
    label: 'Display Capture',
    obsId: 'monitor_capture',
    desc: 'Share a monitor, application window, or browser tab.',
    icon: Monitor,
  },
  {
    kind: 'camera',
    label: 'Camera / Hand Cam',
    obsId: 'dshow_input',
    desc: 'Primary or 2nd webcam with Circle/Hex frames, Neon Ring & Chroma Key.',
    icon: Camera,
  },
  {
    kind: 'guest',
    label: 'Co-Stream Guest Cam',
    obsId: 'kexo_webrtc_guest',
    desc: 'Built-in VDO.Ninja-style live teammate camera & voice via invite link.',
    icon: Users,
  },
  {
    kind: 'browser',
    label: 'Browser Source',
    obsId: 'browser_source',
    desc: 'OBS-style HUD widget: clock, alert bar, or audio spectrum.',
    icon: Globe,
  },
  {
    kind: 'text',
    label: 'Text / Lower Third',
    obsId: 'text_gdiplus_v2',
    desc: 'Editable title plate, speaker caption, or broadcast banner.',
    icon: Type,
  },
  {
    kind: 'image',
    label: 'Image Overlay',
    obsId: 'image_source',
    desc: 'Logo, studio backdrop, or uploaded PNG/JPG graphic.',
    icon: ImageIcon,
  },
  {
    kind: 'color',
    label: 'Color Matte',
    obsId: 'color_source_v3',
    desc: 'Solid or gradient background layer for scene layouts.',
    icon: Palette,
  },
  {
    kind: 'motion',
    label: 'TRGVC Motion Graphic',
    obsId: 'trgvc_motion_v2',
    desc: 'Animated Starting Soon, BRB, Stream Ending, or Lobby backdrop.',
    icon: Clapperboard,
  },
];

export function AddSourceModal({ open, onClose, onAdd }: AddSourceModalProps) {
  const [selectedKind, setSelectedKind] = useState<SourceKind>('motion');
  const [name, setName] = useState('');
  const [textValue, setTextValue] = useState('');
  const [urlValue, setUrlValue] = useState('https://obs.local/widgets/alerts');
  const [colorValue, setColorValue] = useState('#141418');
  const [motionVariant, setMotionVariant] = useState<TrgvcMotionVariant>('starting-soon');
  const [cameraSlot, setCameraSlot] = useState<CameraSlot>('primary');
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a name for this source.');
      return;
    }
    onAdd(selectedKind, trimmed, {
      text: textValue.trim() || trimmed,
      url: urlValue.trim(),
      color: colorValue,
      motionVariant,
      cameraSlot: selectedKind === 'camera' ? cameraSlot : undefined,
    });
    setName('');
    setTextValue('');
    setError('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-source-heading"
    >
      <div className="w-full max-w-lg rounded-2xl kexo-panel shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.06]">
          <h2 id="add-source-heading" className="font-display text-base font-semibold text-[#FAFAFA]">
            Add Scene Source
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close add source dialog"
            className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          <div className="grid grid-cols-2 gap-2.5">
            {SOURCE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = selectedKind === opt.kind;
              return (
                <button
                  key={opt.kind}
                  type="button"
                  onClick={() => {
                    setSelectedKind(opt.kind);
                    setError('');
                  }}
                  className={`text-left p-3.5 rounded-xl border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30 ${
                    active
                      ? 'border-white/30 bg-white/[0.08]'
                      : 'border-white/[0.06] bg-[#16161B] hover:border-white/[0.15]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#FAFAFA]">
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#FAFAFA]' : 'text-[#A1A1AA]'}`} />
                    <span className="truncate">{opt.label}</span>
                  </div>
                  <p className="mt-1.5 text-[11px] text-[#71717A] leading-relaxed">{opt.desc}</p>
                </button>
              );
            })}
          </div>

          <div className="space-y-3">
            <div>
              <label htmlFor="source-name-input" className="block text-xs font-medium text-[#D4D4D8] mb-1.5">
                Source Name
              </label>
              <input
                id="source-name-input"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError('');
                }}
                placeholder="e.g. Live Demo Overlay"
                autoFocus
                className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.1] text-sm text-[#FAFAFA] placeholder-[#52525B] focus:outline-none focus:border-white/30"
              />
              {error && <p className="mt-1.5 text-xs text-[#FB7185]">{error}</p>}
            </div>

            {selectedKind === 'camera' && (
              <div>
                <span className="block text-xs font-medium text-[#D4D4D8] mb-1.5">Camera Feed Slot</span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'primary', label: 'Primary Facecam' },
                      { id: 'secondary', label: '2nd Cam / Hand Cam' },
                    ] as const
                  ).map((slot) => (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => setCameraSlot(slot.id)}
                      className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                        cameraSlot === slot.id
                          ? 'bg-[#E11D48]/15 border-[#E11D48]/40 text-[#FAFAFA]'
                          : 'bg-[#0D0D10] border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA]'
                      }`}
                    >
                      {slot.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {selectedKind === 'text' && (
              <div>
                <label htmlFor="source-text-input" className="block text-xs font-medium text-[#D4D4D8] mb-1.5">
                  Display Text
                </label>
                <input
                  id="source-text-input"
                  type="text"
                  value={textValue}
                  onChange={(e) => setTextValue(e.target.value)}
                  placeholder="Headline shown on canvas"
                  className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.1] text-sm text-[#FAFAFA] placeholder-[#52525B] focus:outline-none focus:border-white/30"
                />
              </div>
            )}

            {selectedKind === 'browser' && (
              <div>
                <label htmlFor="source-url-input" className="block text-xs font-medium text-[#D4D4D8] mb-1.5">
                  Browser Source URL
                </label>
                <input
                  id="source-url-input"
                  type="text"
                  value={urlValue}
                  onChange={(e) => setUrlValue(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.1] text-sm font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
                />
              </div>
            )}

            {selectedKind === 'color' && (
              <div className="flex items-center gap-3">
                <label htmlFor="source-color-input" className="text-xs font-medium text-[#D4D4D8]">
                  Base Color
                </label>
                <input
                  id="source-color-input"
                  type="color"
                  value={colorValue}
                  onChange={(e) => setColorValue(e.target.value)}
                  className="h-8 w-12 rounded-md border border-white/[0.14] bg-transparent cursor-pointer"
                />
                <span className="font-mono text-xs text-[#A1A1AA]">{colorValue}</span>
              </div>
            )}

            {selectedKind === 'motion' && (
              <div>
                <label htmlFor="source-motion-variant" className="block text-xs font-medium text-[#D4D4D8] mb-1.5">
                  TRGVC Animated Theme
                </label>
                <select
                  id="source-motion-variant"
                  value={motionVariant}
                  onChange={(e) => setMotionVariant(e.target.value as TrgvcMotionVariant)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.1] text-sm text-[#FAFAFA] focus:outline-none focus:border-white/30"
                >
                  {TRGVC_SCENE_TEMPLATES.map((tpl) => (
                    <option key={tpl.variant} value={tpl.variant}>
                      {tpl.name} — {tpl.shortDesc}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-white/[0.06]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#FAFAFA] hover:bg-white text-[#09090B] transition-colors whitespace-nowrap shrink-0"
            >
              Add Source
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
