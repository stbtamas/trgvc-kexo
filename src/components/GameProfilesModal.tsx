import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Gamepad2,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { ResolutionId, Scene } from '../types/studio';
import {
  buildCategoryTemplateProfile,
  DEFAULT_GAME_PROFILES,
  GAME_PROFILE_CATEGORY_LABELS,
  GameProfileCategory,
  GameRecordingProfile,
  normalizeGameKey,
} from '../utils/gameProfiles';

interface GameProfilesModalProps {
  isOpen: boolean;
  onClose: () => void;
  profiles: GameRecordingProfile[];
  activeGameName: string;
  autoApplyProfiles: boolean;
  scenes: Scene[];
  isRecording: boolean;
  onToggleAutoApply: (enabled: boolean) => void;
  onSaveProfile: (profile: GameRecordingProfile) => void;
  onDeleteProfile: (id: string) => void;
  onApplyProfile: (profile: GameRecordingProfile) => void;
}

const RESOLUTION_OPTIONS: Array<{ id: ResolutionId; label: string }> = [
  { id: '1280x720', label: '720p HD' },
  { id: '1920x1080', label: '1080p Full HD' },
  { id: '2560x1440', label: '1440p 2K QHD' },
  { id: '3840x2160', label: '4K Ultra HD' },
];

export const GameProfilesModal: React.FC<GameProfilesModalProps> = ({
  isOpen,
  onClose,
  profiles,
  activeGameName,
  autoApplyProfiles,
  scenes,
  isRecording,
  onToggleAutoApply,
  onSaveProfile,
  onDeleteProfile,
  onApplyProfile,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | GameProfileCategory>('all');
  const [selectedId, setSelectedId] = useState<string>(profiles[0]?.id || '');
  const [draft, setDraft] = useState<GameRecordingProfile | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const activeKey = normalizeGameKey(activeGameName);
    const matched =
      profiles.find((p) => normalizeGameKey(p.gameName) === activeKey) || profiles[0] || null;
    if (matched) {
      setSelectedId(matched.id);
      setDraft({ ...matched });
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const filteredProfiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (q && !p.gameName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [profiles, search, categoryFilter]);

  if (!isOpen) return null;

  const isBuiltIn = (id: string) => DEFAULT_GAME_PROFILES.some((d) => d.id === id);

  const handleSelectProfile = (p: GameRecordingProfile) => {
    setSelectedId(p.id);
    setDraft({ ...p });
    setSavedNotice(null);
  };

  const handleCreateNew = () => {
    const baseName =
      search.trim() && !profiles.some((p) => normalizeGameKey(p.gameName) === normalizeGameKey(search))
        ? search.trim()
        : 'New Game Profile';
    const created = {
      ...buildCategoryTemplateProfile(baseName),
      id: `gp-custom-${Date.now()}`,
      isCustom: true,
    };
    setSelectedId(created.id);
    setDraft(created);
    setSavedNotice(null);
  };

  const handleSave = () => {
    if (!draft || !draft.gameName.trim()) return;
    onSaveProfile(draft);
    setSavedNotice(`Saved profile for ${draft.gameName.trim()}`);
    window.setTimeout(() => setSavedNotice(null), 2400);
  };

  const handleApply = () => {
    if (!draft || !draft.gameName.trim()) return;
    onSaveProfile(draft);
    onApplyProfile(draft);
    setSavedNotice(`Applied ${draft.gameName.trim()} (${draft.resolution} · ${draft.fps} FPS)`);
    window.setTimeout(() => setSavedNotice(null), 2600);
  };

  return (
    <div
      data-testid="game-profiles-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="game-profiles-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-[min(86vh,700px)] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-[#0d1016] text-zinc-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-zinc-800/90 px-5 py-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/15 text-indigo-300">
              <Gamepad2 className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h2 id="game-profiles-title" className="text-base font-semibold text-white">
                Per-Game Auto-Profiles
              </h2>
              <p className="text-xs text-zinc-400 truncate">
                Automatically tune resolution, FPS, capture engine, audio, and scene when each game launches.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              data-testid="toggle-auto-apply-profiles"
              onClick={() => onToggleAutoApply(!autoApplyProfiles)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                autoApplyProfiles
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-400'
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              <span>Auto-Apply: {autoApplyProfiles ? 'ON' : 'OFF'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close game profiles"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 transition-colors hover:border-zinc-700 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Two-column studio layout */}
        <div className="flex flex-1 min-h-0 flex-col md:flex-row">
          {/* Left: Searchable profile library */}
          <div className="flex w-full md:w-72 shrink-0 flex-col border-b md:border-b-0 md:border-r border-zinc-800/80 bg-[#090c11]">
            <div className="p-3 space-y-2 border-b border-zinc-800/80">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search games..."
                    aria-label="Search game profiles"
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 py-1.5 pl-8 pr-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  data-testid="add-game-profile-btn"
                  onClick={handleCreateNew}
                  title="Create custom game profile"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-wrap gap-1">
                {(['all', 'competitive-fps', 'aaa-cinematic', 'sim-racing', 'coop-indie'] as const).map(
                  (cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                        categoryFilter === cat
                          ? 'bg-zinc-800 text-white'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {cat === 'all' ? 'All' : GAME_PROFILE_CATEGORY_LABELS[cat]}
                    </button>
                  )
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/50">
              {filteredProfiles.map((p) => {
                const isSelected = p.id === selectedId;
                const isActiveGame =
                  normalizeGameKey(p.gameName) === normalizeGameKey(activeGameName);
                return (
                  <button
                    key={p.id}
                    type="button"
                    data-testid={`game-profile-row-${p.id}`}
                    onClick={() => handleSelectProfile(p)}
                    className={`flex w-full flex-col gap-0.5 px-3.5 py-2.5 text-left transition-colors ${
                      isSelected ? 'bg-indigo-500/15' : 'hover:bg-zinc-900/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-zinc-100">
                        {p.gameName}
                      </span>
                      {isActiveGame && (
                        <span className="text-[10px] font-medium text-emerald-400 shrink-0">
                          Active
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 font-mono tabular-nums">
                      <span>{p.resolution.split('x')[1]}p</span>
                      <span aria-hidden="true">·</span>
                      <span>{p.fps} FPS</span>
                      <span aria-hidden="true">·</span>
                      <span>{Math.round(p.videoBitrateKbps / 1000)} Mbps</span>
                    </div>
                  </button>
                );
              })}
              {filteredProfiles.length === 0 && (
                <div className="px-4 py-8 text-center text-xs text-zinc-500">
                  No matching game profiles. Click + to create one for &ldquo;{search.trim()}&rdquo;.
                </div>
              )}
            </div>
          </div>

          {/* Right: Profile editor */}
          <div className="flex-1 overflow-y-auto p-5">
            {draft ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="gp-name-input"
                      className="block text-xs font-medium text-zinc-400 mb-1"
                    >
                      Game Title
                    </label>
                    <input
                      id="gp-name-input"
                      data-testid="gp-name-input"
                      type="text"
                      value={draft.gameName}
                      onChange={(e) => setDraft({ ...draft, gameName: e.target.value })}
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs font-medium text-white focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="gp-category-select"
                      className="block text-xs font-medium text-zinc-400 mb-1"
                    >
                      Genre Profile
                    </label>
                    <select
                      id="gp-category-select"
                      value={draft.category}
                      onChange={(e) =>
                        setDraft({ ...draft, category: e.target.value as GameProfileCategory })
                      }
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                    >
                      {(Object.keys(GAME_PROFILE_CATEGORY_LABELS) as GameProfileCategory[]).map(
                        (cat) => (
                          <option key={cat} value={cat}>
                            {GAME_PROFILE_CATEGORY_LABELS[cat]}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                </div>

                {/* Video output & FPS */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 pt-1">
                  <div>
                    <label
                      htmlFor="gp-res-select"
                      className="block text-xs font-medium text-zinc-400 mb-1"
                    >
                      Resolution
                    </label>
                    <select
                      id="gp-res-select"
                      data-testid="gp-res-select"
                      value={draft.resolution}
                      onChange={(e) =>
                        setDraft({ ...draft, resolution: e.target.value as ResolutionId })
                      }
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                    >
                      {RESOLUTION_OPTIONS.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="gp-fps-select"
                      className="block text-xs font-medium text-zinc-400 mb-1"
                    >
                      Target FPS
                    </label>
                    <select
                      id="gp-fps-select"
                      data-testid="gp-fps-select"
                      value={draft.fps}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          fps: Number(e.target.value) as 30 | 60 | 120,
                        })
                      }
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs font-mono tabular-nums text-white focus:border-indigo-500 focus:outline-none"
                    >
                      <option value={30}>30 FPS</option>
                      <option value={60}>60 FPS (Standard)</option>
                      <option value={120}>120 FPS (Esports)</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="gp-engine-select"
                      className="block text-xs font-medium text-zinc-400 mb-1"
                    >
                      Capture Engine
                    </label>
                    <select
                      id="gp-engine-select"
                      value={draft.recordingCaptureMode}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          recordingCaptureMode: e.target.value as GameRecordingProfile['recordingCaptureMode'],
                        })
                      }
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="direct-game">Direct Game (Best FPS)</option>
                      <option value="scene-compositor">Studio Scene (Overlays)</option>
                      <option value="native-gpu-ffmpeg">Native FFmpeg GPU</option>
                    </select>
                  </div>
                </div>

                {/* Bitrate & Replay buffer sliders */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 border-t border-zinc-800/80 pt-4">
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <label htmlFor="gp-bitrate-range" className="text-zinc-400">
                        Target Bitrate
                      </label>
                      <span className="font-mono tabular-nums font-semibold text-zinc-100">
                        {Math.round(draft.videoBitrateKbps / 1000)} Mbps
                      </span>
                    </div>
                    <input
                      id="gp-bitrate-range"
                      type="range"
                      min={10000}
                      max={80000}
                      step={2000}
                      value={draft.videoBitrateKbps}
                      onChange={(e) =>
                        setDraft({ ...draft, videoBitrateKbps: Number(e.target.value) })
                      }
                      className="w-full accent-emerald-500"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <label htmlFor="gp-replay-range" className="text-zinc-400">
                        Instant Replay Window
                      </label>
                      <span className="font-mono tabular-nums font-semibold text-zinc-100">
                        {draft.replayBufferSeconds}s
                      </span>
                    </div>
                    <input
                      id="gp-replay-range"
                      data-testid="gp-replay-range"
                      type="range"
                      min={15}
                      max={180}
                      step={15}
                      value={draft.replayBufferSeconds}
                      onChange={(e) =>
                        setDraft({ ...draft, replayBufferSeconds: Number(e.target.value) })
                      }
                      className="w-full accent-indigo-500"
                    />
                  </div>
                </div>

                {/* Linked Scene */}
                <div>
                  <label
                    htmlFor="gp-scene-select"
                    className="block text-xs font-medium text-zinc-400 mb-1"
                  >
                    Auto-Switch Studio Scene (Optional)
                  </label>
                  <select
                    id="gp-scene-select"
                    value={draft.linkedSceneId || ''}
                    onChange={(e) =>
                      setDraft({ ...draft, linkedSceneId: e.target.value || undefined })
                    }
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="">Keep Current Scene</option>
                    {scenes.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Toggles */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 border-t border-zinc-800/80 pt-4">
                  {(
                    [
                      ['autoRecord', 'Auto-Record on Launch'],
                      ['lowOverheadPreview', 'Low-Overhead Preview'],
                      ['recordSystemAudio', 'Capture Game Audio'],
                      ['recordMicAudio', 'Capture Microphone'],
                    ] as const
                  ).map(([field, label]) => (
                    <button
                      key={field}
                      type="button"
                      onClick={() => setDraft({ ...draft, [field]: !draft[field] })}
                      className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-xs transition-colors hover:border-zinc-700"
                    >
                      <span className="text-zinc-200">{label}</span>
                      <span
                        className={`font-mono text-[11px] font-semibold ${
                          draft[field] ? 'text-emerald-400' : 'text-zinc-500'
                        }`}
                      >
                        {draft[field] ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  ))}
                </div>

                {savedNotice && (
                  <div
                    data-testid="gp-saved-notice"
                    className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300"
                  >
                    <Check className="h-3.5 w-3.5 shrink-0" />
                    <span>{savedNotice}</span>
                  </div>
                )}

                {/* Action row */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteProfile(draft.id);
                      const fallback = DEFAULT_GAME_PROFILES.find((p) => p.id === draft.id);
                      if (fallback) {
                        setDraft({ ...fallback });
                      } else if (profiles[0]) {
                        setSelectedId(profiles[0].id);
                        setDraft({ ...profiles[0] });
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                  >
                    {isBuiltIn(draft.id) ? (
                      <>
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Reset Default</span>
                      </>
                    ) : (
                      <>
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </>
                    )}
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      data-testid="gp-save-btn"
                      onClick={handleSave}
                      className="rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-1.5 text-xs font-semibold text-zinc-100 hover:bg-zinc-800"
                    >
                      Save Profile
                    </button>
                    <button
                      type="button"
                      disabled={isRecording}
                      data-testid="gp-apply-btn"
                      onClick={handleApply}
                      className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-50"
                    >
                      Apply Now
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
};
