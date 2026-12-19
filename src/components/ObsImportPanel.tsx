import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  FileJson,
  Globe,
  Image as ImageIcon,
  Layers,
  Mic,
  Monitor,
  Palette,
  Sliders,
  Type,
  Upload,
  Users,
} from 'lucide-react';
import { SAMPLE_OBS_SCENE_COLLECTION } from '../data/defaultStudio';
import { Scene, SourceKind, TransitionKind } from '../types/studio';
import { importObsSceneCollection, ObsAudioImportPatch } from '../utils/obsCompat';

export interface ObsImportCommitPayload {
  collectionName: string;
  scenes: Scene[];
  mode: 'merge' | 'replace';
  currentSceneName: string | null;
  audioPatches: ObsAudioImportPatch[];
  transitionKind: TransitionKind | null;
  transitionDurationMs: number | null;
}

interface ObsImportPanelProps {
  onCommitImport: (payload: ObsImportCommitPayload) => void;
  compact?: boolean;
}

function KindBadgeIcon({ kind }: { kind: SourceKind }) {
  const cls = 'w-3 h-3 text-[#A1A1AA] shrink-0';
  switch (kind) {
    case 'display':
      return <Monitor className={cls} />;
    case 'camera':
      return <Camera className={cls} />;
    case 'guest':
      return <Users className={cls} />;
    case 'browser':
      return <Globe className={cls} />;
    case 'text':
      return <Type className={cls} />;
    case 'image':
      return <ImageIcon className={cls} />;
    case 'motion':
      return <Clapperboard className="w-3 h-3 text-[#E11D48] shrink-0" />;
    case 'color':
      return <Palette className={cls} />;
  }
}

export function ObsImportPanel({ onCommitImport, compact = false }: ObsImportPanelProps) {
  const [rawJson, setRawJson] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [syncAudio, setSyncAudio] = useState(true);
  const [syncTransition, setSyncTransition] = useState(true);
  const [deselectedIds, setDeselectedIds] = useState<Record<string, boolean>>({});
  const [expandedScenes, setExpandedScenes] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const parsed = useMemo(() => {
    if (!rawJson.trim()) return null;
    return importObsSceneCollection(rawJson);
  }, [rawJson]);

  const handleLoadJsonString = (content: string, label?: string) => {
    setRawJson(content);
    setFileName(label || null);
    setDeselectedIds({});
    setExpandedScenes({});
    setFeedback(null);
  };

  const readJsonFile = (file: File) => {
    if (file.size > 8 * 1024 * 1024) {
      setFeedback({ type: 'err', text: 'File exceeds the 8 MB safety limit.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        handleLoadJsonString(reader.result, file.name);
      }
    };
    reader.readAsText(file);
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) readJsonFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) readJsonFile(file);
  };

  const selectedScenes = useMemo(() => {
    if (!parsed || parsed.error) return [];
    return parsed.scenes.filter((s) => !deselectedIds[s.id]);
  }, [deselectedIds, parsed]);

  const handleCommit = () => {
    if (!parsed) {
      setFeedback({
        type: 'err',
        text: 'Upload an OBS Studio Scene Collection (.json), paste JSON, or load the sample first.',
      });
      return;
    }
    if (parsed.error) {
      setFeedback({ type: 'err', text: parsed.error });
      return;
    }
    if (selectedScenes.length === 0) {
      setFeedback({ type: 'err', text: 'Select at least one scene to import.' });
      return;
    }

    onCommitImport({
      collectionName: parsed.collectionName,
      scenes: selectedScenes,
      mode,
      currentSceneName: parsed.summary.currentSceneName,
      audioPatches: syncAudio ? parsed.audioPatches : [],
      transitionKind: syncTransition ? parsed.summary.transitionKind : null,
      transitionDurationMs: syncTransition ? parsed.summary.transitionDurationMs : null,
    });

    const filterNote =
      parsed.summary.videoFilterCount + parsed.summary.audioFilterCount > 0
        ? ` and ${parsed.summary.videoFilterCount + parsed.summary.audioFilterCount} filters`
        : '';
    setFeedback({
      type: 'ok',
      text: `Imported "${parsed.collectionName}" (${selectedScenes.length} scenes${filterNote}) into Studio.`,
    });
  };

  return (
    <div className="space-y-4" data-testid="obs-import-panel">
      {/* Dropzone & Quick Load Header */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-xl border border-dashed p-4 transition-colors ${
          isDragging
            ? 'border-[#E11D48] bg-[#E11D48]/10'
            : 'border-white/[0.14] bg-[#0D0D10]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <p className="text-xs font-semibold text-[#FAFAFA]">
              {fileName ? `Loaded: ${fileName}` : 'Drop an OBS Scene Collection (.json) here'}
            </p>
            <p className="text-[11px] text-[#71717A]">
              In OBS Studio: Scene Collection → Export → save `.json` · Reconstructs scenes, groups, transforms, and video/audio filters.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="obs-load-sample-btn"
              onClick={() => handleLoadJsonString(SAMPLE_OBS_SCENE_COLLECTION, 'OBS-Creator-Kit.json')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18181D] border border-white/[0.09] text-xs font-medium text-[#D4D4D8] hover:text-[#FAFAFA] hover:bg-[#222229] transition-colors whitespace-nowrap"
            >
              <FileJson className="w-3.5 h-3.5" />
              <span>Load Sample OBS JSON</span>
            </button>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] cursor-pointer transition-colors whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              <span>Choose .json File</span>
              <input
                type="file"
                accept=".json,application/json"
                data-testid="obs-file-input"
                onChange={handleFileInput}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        <textarea
          value={rawJson}
          onChange={(e) => {
            setRawJson(e.target.value);
            setFileName(null);
            setFeedback(null);
          }}
          rows={compact ? 5 : 7}
          aria-label="OBS Scene Collection JSON input"
          data-testid="obs-json-textarea"
          placeholder='Or paste standard OBS Studio Scene Collection JSON directly here...'
          className="mt-3 w-full p-3 rounded-lg bg-[#09090B] border border-white/[0.08] font-mono text-[11px] text-[#E4E4E7] placeholder-[#52525B] focus:outline-none focus:border-white/30"
        />
      </div>

      {/* Parse Error */}
      {parsed?.error && (
        <div
          role="alert"
          data-testid="obs-parse-error"
          className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-[#E11D48]/12 border border-[#E11D48]/35 text-xs text-[#FDA4AF]"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#FB7185]" />
          <span>{parsed.error}</span>
        </div>
      )}

      {/* Live Reconstructed Preview */}
      {parsed && !parsed.error && (
        <div className="rounded-xl bg-[#0D0D10] border border-white/[0.08] p-4 space-y-4" data-testid="obs-import-preview">
          {/* Collection Header & Metrics */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-[#E11D48]">
                Parsed OBS Scene Collection
              </p>
              <h3 className="font-display text-sm font-bold text-[#FAFAFA] mt-0.5">
                {parsed.collectionName}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-[#D4D4D8]">
              <span>
                <strong className="text-white">{parsed.summary.sceneCount}</strong>{' '}
                {parsed.summary.sceneCount === 1 ? 'scene' : 'scenes'}
              </span>
              <span className="text-[#52525B]">·</span>
              <span>
                <strong className="text-white">{parsed.summary.sourceCount}</strong>{' '}
                {parsed.summary.sourceCount === 1 ? 'source' : 'sources'}
              </span>
              {parsed.summary.groupCount > 0 && (
                <>
                  <span className="text-[#52525B]">·</span>
                  <span>
                    <strong className="text-white">{parsed.summary.groupCount}</strong>{' '}
                    {parsed.summary.groupCount === 1 ? 'group' : 'groups'} flattened
                  </span>
                </>
              )}
              <span className="text-[#52525B]">·</span>
              <span className="text-[#34D399]">
                <strong>{parsed.summary.videoFilterCount + parsed.summary.audioFilterCount}</strong>{' '}
                {parsed.summary.videoFilterCount + parsed.summary.audioFilterCount === 1
                  ? 'filter'
                  : 'filters'}{' '}
                reconstructed
              </span>
            </div>
          </div>

          {/* Scene Checklist with Expandable Sources & Filters */}
          <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1" data-testid="obs-preview-scenes">
            {parsed.scenes.map((scene) => {
              const checked = !deselectedIds[scene.id];
              const expanded = expandedScenes[scene.id] ?? true;
              const filterCount = scene.sources.reduce(
                (acc, src) => acc + (src.obsFilters?.length || 0),
                0
              );
              const isCurrent = scene.name === parsed.summary.currentSceneName;

              return (
                <div
                  key={scene.id}
                  className="rounded-lg bg-[#131318] border border-white/[0.06] overflow-hidden"
                >
                  <div className="flex items-center justify-between gap-2 px-3 py-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        aria-label={`Select scene ${scene.name}`}
                        onChange={() =>
                          setDeselectedIds((prev) => ({ ...prev, [scene.id]: !prev[scene.id] }))
                        }
                        className="accent-[#FAFAFA] rounded shrink-0"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedScenes((prev) => ({ ...prev, [scene.id]: !expanded }))
                        }
                        className="flex items-center gap-1.5 text-left min-w-0 text-xs font-semibold text-[#FAFAFA] hover:text-white"
                      >
                        {expanded ? (
                          <ChevronDown className="w-3.5 h-3.5 text-[#71717A] shrink-0" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-[#71717A] shrink-0" />
                        )}
                        <Layers className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" />
                        <span className="truncate">{scene.name}</span>
                        {isCurrent && (
                          <span className="px-1.5 py-0.5 rounded bg-white/[0.09] text-[10px] font-mono text-[#E4E4E7] shrink-0">
                            Active
                          </span>
                        )}
                      </button>
                    </div>
                    <span className="font-mono text-[11px] text-[#71717A] shrink-0">
                      {scene.sources.length} sources{filterCount > 0 ? ` · ${filterCount} filters` : ''}
                    </span>
                  </div>

                  {expanded && scene.sources.length > 0 && (
                    <div className="border-t border-white/[0.05] px-3 py-2 space-y-1.5 bg-[#0D0D10]/70">
                      {scene.sources.map((src) => (
                        <div
                          key={src.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <KindBadgeIcon kind={src.kind} />
                            <span
                              className={
                                src.visible ? 'text-[#E4E4E7] truncate' : 'text-[#52525B] line-through truncate'
                              }
                            >
                              {src.name}
                            </span>
                            <span className="font-mono text-[10px] text-[#52525B] shrink-0">
                              {src.transform.width}×{src.transform.height}
                            </span>
                          </div>
                          {src.obsFilters && src.obsFilters.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1">
                              {src.obsFilters.map((f, idx) => (
                                <span
                                  key={`${src.id}-f-${idx}`}
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono ${
                                    f.mappedTo
                                      ? 'bg-[#10B981]/15 text-[#6EE7B7] border border-[#10B981]/25'
                                      : 'bg-white/[0.06] text-[#A1A1AA]'
                                  }`}
                                >
                                  <Sliders className="w-2.5 h-2.5" />
                                  <span>{f.mappedTo || f.name}</span>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Reconstructed Audio Filters Preview */}
          {parsed.audioPatches.length > 0 && (
            <div className="rounded-lg bg-[#131318] border border-white/[0.06] px-3 py-2.5 space-y-1.5">
              <label className="flex items-center justify-between gap-2 cursor-pointer text-xs text-[#E4E4E7]">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Mic className="w-3.5 h-3.5 text-[#34D399]" />
                  <span>
                    Apply OBS Audio Mixer Levels &amp; Filters ({parsed.audioPatches.length}{' '}
                    {parsed.audioPatches.length === 1 ? 'channel' : 'channels'})
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={syncAudio}
                  onChange={(e) => setSyncAudio(e.target.checked)}
                  className="accent-[#FAFAFA] rounded"
                />
              </label>
              <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-[#A1A1AA]">
                {parsed.audioPatches.map((a, idx) => (
                  <span key={`ap-${idx}`} className="px-2 py-0.5 rounded bg-[#0D0D10] border border-white/[0.06]">
                    {a.sourceName} ({a.volumeDb} dB
                    {a.obsFilters.length > 0
                      ? ` · ${a.obsFilters.map((f) => f.mappedTo || f.name).join(', ')}`
                      : ''}
                    )
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Warnings (if any missing source definitions or local file references) */}
          {parsed.warnings.length > 0 && (
            <div className="rounded-lg bg-[#F59E0B]/10 border border-[#F59E0B]/25 px-3 py-2 space-y-1 text-[11px] text-[#FDE68A]">
              {parsed.warnings.slice(0, 4).map((w, i) => (
                <p key={i}>• {w}</p>
              ))}
              {parsed.warnings.length > 4 && (
                <p className="text-[#F59E0B]">+ {parsed.warnings.length - 4} more notices</p>
              )}
            </div>
          )}

          {/* Import Strategy Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-3 text-xs text-[#D4D4D8]">
              <div
                role="radiogroup"
                aria-label="Import mode"
                className="inline-flex items-center p-0.5 rounded-lg bg-[#16161B] border border-white/[0.08]"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={mode === 'merge'}
                  data-testid="obs-mode-merge"
                  onClick={() => setMode('merge')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                    mode === 'merge' ? 'bg-white/[0.14] text-[#FAFAFA]' : 'text-[#71717A] hover:text-[#D4D4D8]'
                  }`}
                >
                  Merge Scenes
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={mode === 'replace'}
                  data-testid="obs-mode-replace"
                  onClick={() => setMode('replace')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                    mode === 'replace' ? 'bg-white/[0.14] text-[#FAFAFA]' : 'text-[#71717A] hover:text-[#D4D4D8]'
                  }`}
                >
                  Replace All
                </button>
              </div>

              {parsed.summary.transitionKind && (
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] text-[#A1A1AA]">
                  <input
                    type="checkbox"
                    checked={syncTransition}
                    onChange={(e) => setSyncTransition(e.target.checked)}
                    className="accent-[#FAFAFA] rounded"
                  />
                  <span>
                    Sync transition ({parsed.summary.transitionKind}
                    {parsed.summary.transitionDurationMs ? ` · ${parsed.summary.transitionDurationMs}ms` : ''})
                  </span>
                </label>
              )}
            </div>

            <button
              type="button"
              onClick={handleCommit}
              data-testid="obs-commit-import-btn"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors whitespace-nowrap shrink-0"
            >
              <Check className="w-3.5 h-3.5" />
              <span>
                Import {selectedScenes.length} {selectedScenes.length === 1 ? 'Scene' : 'Scenes'} into Studio
              </span>
            </button>
          </div>
        </div>
      )}

      {feedback && (
        <p
          role="status"
          data-testid="obs-import-feedback"
          className={`text-xs font-medium ${
            feedback.type === 'ok' ? 'text-[#34D399]' : 'text-[#FB7185]'
          }`}
        >
          {feedback.text}
        </p>
      )}
    </div>
  );
}
