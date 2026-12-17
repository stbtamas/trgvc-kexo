import React, { useRef, useState } from 'react';
import {
  Check,
  Code2,
  Download,
  FileJson,
  Play,
  Plug,
  Plus,
  Search,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { SAMPLE_OBS_SCENE_COLLECTION } from '../data/defaultStudio';
import {
  ObsLogEntry,
  PluginCategory,
  Scene,
  StudioPlugin,
  StudioState,
} from '../types/studio';
import {
  exportObsSceneCollection,
  importObsSceneCollection,
} from '../utils/obsCompat';
import { validateCustomPluginManifest } from '../utils/studioLogic';
import { ToggleSwitch } from './ToggleSwitch';

interface PluginsViewProps {
  state: StudioState;
  obsLogs: ObsLogEntry[];
  onTogglePluginEnabled: (pluginId: string) => void;
  onTogglePluginInstalled: (pluginId: string) => void;
  onUpdatePluginConfig: (pluginId: string, key: string, value: string | number | boolean) => void;
  onAddCustomPlugin: (plugin: StudioPlugin) => void;
  onRemoveCustomPlugin: (pluginId: string) => void;
  onImportObsScenes: (scenes: Scene[], collectionName: string) => void;
  onExecuteObsCommand: (requestType: string, requestData: Record<string, unknown>) => void;
  onClearObsLogs: () => void;
}

type PluginSubTab = 'catalog' | 'collections' | 'websocket' | 'custom';

const CUSTOM_PLUGIN_TEMPLATE = JSON.stringify(
  {
    name: 'Broadcast Frame Overlay',
    author: 'Kexo Studio',
    version: '1.0.0',
    obsCompatId: 'custom-broadcast-frame',
    description: 'Draws a crisp broadcast border around the composited program output.',
    effect: 'frame',
    color: '#FAFAFA',
    intensity: 50,
    label: 'KEXO LIVE',
  },
  null,
  2
);

export function PluginsView({
  state,
  obsLogs,
  onTogglePluginEnabled,
  onTogglePluginInstalled,
  onUpdatePluginConfig,
  onAddCustomPlugin,
  onRemoveCustomPlugin,
  onImportObsScenes,
  onExecuteObsCommand,
  onClearObsLogs,
}: PluginsViewProps) {
  const [subTab, setSubTab] = useState<PluginSubTab>('catalog');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | PluginCategory>('all');
  const [expandedConfigId, setExpandedConfigId] = useState<string | null>('obs-streamfx-grade');

  // OBS Scene Collection state
  const [obsJsonInput, setObsJsonInput] = useState('');
  const [importFeedback, setImportFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // OBS WebSocket v5 Bridge state
  const [wsUrl, setWsUrl] = useState('ws://localhost:4455');
  const [wsStatus, setWsStatus] = useState<'disconnected' | 'connecting' | 'connected' | 'error'>('disconnected');
  const [wsError, setWsError] = useState('');
  const wsRef = useRef<WebSocket | null>(null);
  const [selectedRequestType, setSelectedRequestType] = useState('GetSceneList');
  const [requestPayloadText, setRequestPayloadText] = useState('{}');
  const [payloadError, setPayloadError] = useState('');

  // Custom Plugin Loader state
  const [customJson, setCustomJson] = useState(CUSTOM_PLUGIN_TEMPLATE);
  const [customFeedback, setCustomFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const filteredPlugins = state.plugins.filter((p) => {
    const matchesCat = categoryFilter === 'all' || p.category === categoryFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      p.obsCompatId.toLowerCase().includes(q);
    return matchesCat && matchesSearch;
  });

  const handleImportCollection = () => {
    if (!obsJsonInput.trim()) {
      setImportFeedback({ type: 'err', text: 'Paste an OBS Scene Collection JSON or load the sample first.' });
      return;
    }
    const result = importObsSceneCollection(obsJsonInput);
    if (result.error) {
      setImportFeedback({ type: 'err', text: result.error });
      return;
    }
    onImportObsScenes(result.scenes, result.collectionName);
    setImportFeedback({
      type: 'ok',
      text: `Imported "${result.collectionName}" (${result.scenes.length} scenes added to Studio).`,
    });
  };

  const handleUploadObsFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setObsJsonInput(reader.result);
        setImportFeedback(null);
      }
    };
    reader.readAsText(file);
  };

  const handleExportCollection = () => {
    const json = exportObsSceneCollection(state.scenes, state.settings, 'Kexo Scene Collection');
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kexo-obs-scene-collection.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConnectExternalWs = () => {
    if (wsStatus === 'connected' || wsStatus === 'connecting') {
      wsRef.current?.close();
      wsRef.current = null;
      setWsStatus('disconnected');
      setWsError('');
      return;
    }
    setWsStatus('connecting');
    setWsError('');
    try {
      const socket = new WebSocket(wsUrl);
      wsRef.current = socket;
      socket.onopen = () => {
        setWsStatus('connected');
      };
      socket.onerror = () => {
        setWsStatus('error');
        setWsError('Could not reach external OBS WebSocket server. Local Kexo OBS v5 engine remains active below.');
      };
      socket.onclose = () => {
        setWsStatus((prev) => (prev === 'error' ? 'error' : 'disconnected'));
      };
    } catch {
      setWsStatus('error');
      setWsError('Invalid WebSocket URL. Expected format: ws://localhost:4455');
    }
  };

  const handleRunObsRequest = (e: React.FormEvent) => {
    e.preventDefault();
    let parsed: Record<string, unknown> = {};
    try {
      const val = JSON.parse(requestPayloadText || '{}');
      if (val && typeof val === 'object' && !Array.isArray(val)) {
        parsed = val as Record<string, unknown>;
      } else {
        setPayloadError('Request payload must be a JSON object.');
        return;
      }
    } catch {
      setPayloadError('Invalid JSON payload.');
      return;
    }
    setPayloadError('');
    onExecuteObsCommand(selectedRequestType, parsed);
  };

  const handlePresetCommand = (reqType: string, data: Record<string, unknown>) => {
    setSelectedRequestType(reqType);
    setRequestPayloadText(JSON.stringify(data));
    setPayloadError('');
    onExecuteObsCommand(reqType, data);
  };

  const handleInstallCustomPlugin = (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateCustomPluginManifest(customJson);
    if (res.error || !res.plugin) {
      setCustomFeedback({ type: 'err', text: res.error || 'Could not load plugin manifest.' });
      return;
    }
    onAddCustomPlugin(res.plugin);
    setCustomFeedback({
      type: 'ok',
      text: `Installed and enabled "${res.plugin.name}" in the live compositor pipeline.`,
    });
  };

  const activeCount = state.plugins.filter((p) => p.installed && p.enabled).length;

  return (
    <main className="flex-1 overflow-y-auto bg-[#09090B]">
      <div className="max-w-6xl mx-auto px-5 md:px-8 py-8 space-y-6">
        {/* Header & Sub-navigation */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.06] pb-6">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold text-[#FAFAFA] tracking-tight">
              OBS Plugins &amp; Compatibility
            </h1>
            <p className="mt-1 text-sm text-[#A1A1AA]">
              Manage live compositor plugins, import OBS Studio Scene Collections, and run OBS WebSocket v5 commands.
              <span className="ml-2 font-mono text-xs text-[#E4E4E7]">
                {activeCount} active
              </span>
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Plugin workspace sections"
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#111114] border border-white/[0.07] self-start md:self-auto shrink-0 overflow-x-auto max-w-full"
          >
            {(
              [
                { id: 'catalog', label: 'Plugins' },
                { id: 'collections', label: 'OBS Collections' },
                { id: 'websocket', label: 'WebSocket v5' },
                { id: 'custom', label: 'Custom Script' },
              ] as { id: PluginSubTab; label: string }[]
            ).map((t) => (
              <button
                key={t.id}
                role="tab"
                type="button"
                aria-selected={subTab === t.id}
                onClick={() => setSubTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  subTab === t.id
                    ? 'bg-white/[0.12] text-[#FAFAFA]'
                    : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* SUB-TAB 1: Installed & Available Plugins */}
        {subTab === 'catalog' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter plugins or OBS IDs..."
                  aria-label="Filter plugins"
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#111114] border border-white/[0.08] text-sm text-[#FAFAFA] placeholder-[#52525B] focus:outline-none focus:border-white/30"
                />
              </div>

              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#111114] border border-white/[0.07] overflow-x-auto no-scrollbar">
                {(['all', 'transitions', 'filters', 'overlays', 'automation', 'custom'] as const).map(
                  (cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                        categoryFilter === cat
                          ? 'bg-white/[0.12] text-[#FAFAFA]'
                          : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                      }`}
                    >
                      {cat}
                    </button>
                  )
                )}
              </div>
            </div>

            <div className="divide-y divide-white/[0.06] rounded-2xl kexo-panel overflow-hidden">
              {filteredPlugins.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#A1A1AA]">
                  No plugins match your current search filter.
                </div>
              ) : (
                filteredPlugins.map((plugin) => {
                  const isOpen = expandedConfigId === plugin.id;
                  return (
                    <div key={plugin.id} className="p-5 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                              {plugin.name}
                            </h2>
                            <span className="text-xs text-[#71717A]">
                              {plugin.author} · v{plugin.version} ·{' '}
                              <code className="text-[11px] text-[#A1A1AA]">{plugin.obsCompatId}</code>
                            </span>
                          </div>
                          <p className="text-xs text-[#A1A1AA] leading-relaxed max-w-2xl">
                            {plugin.description}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {plugin.installed ? (
                            <>
                              <button
                                type="button"
                                onClick={() => onTogglePluginEnabled(plugin.id)}
                                aria-pressed={plugin.enabled}
                                aria-label={
                                  plugin.enabled ? `Disable ${plugin.name}` : `Enable ${plugin.name}`
                                }
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                                  plugin.enabled
                                    ? 'bg-[#FAFAFA] text-[#09090B] hover:bg-white'
                                    : 'bg-[#18181D] text-[#A1A1AA] border border-white/[0.08] hover:text-[#FAFAFA]'
                                }`}
                              >
                                {plugin.enabled ? 'Enabled' : 'Disabled'}
                              </button>

                              {plugin.schema.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setExpandedConfigId(isOpen ? null : plugin.id)}
                                  aria-expanded={isOpen}
                                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-[#D4D4D8] hover:text-[#FAFAFA] hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
                                >
                                  {isOpen ? 'Hide Settings' : 'Configure'}
                                </button>
                              )}

                              {plugin.isCustom ? (
                                <button
                                  type="button"
                                  onClick={() => onRemoveCustomPlugin(plugin.id)}
                                  aria-label={`Remove custom plugin ${plugin.name}`}
                                  className="p-1.5 rounded-lg text-[#71717A] hover:text-[#FB7185] hover:bg-white/[0.05]"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onTogglePluginInstalled(plugin.id)}
                                  className="px-2.5 py-1.5 rounded-lg text-xs text-[#71717A] hover:text-[#FB7185] hover:bg-white/[0.04] transition-colors whitespace-nowrap shrink-0"
                                >
                                  Uninstall
                                </button>
                              )}
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onTogglePluginInstalled(plugin.id)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#FAFAFA] text-[#09090B] hover:bg-white transition-colors whitespace-nowrap shrink-0"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Install Plugin</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Inline Live Configuration Parameters */}
                      {plugin.installed && isOpen && plugin.schema.length > 0 && (
                        <div className="pt-4 border-t border-white/[0.06] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                          {plugin.schema.map((field) => {
                            const val = plugin.config[field.key];
                            return (
                              <div key={field.key} className="space-y-1.5">
                                <div className="flex items-center justify-between text-xs text-[#D4D4D8]">
                                  <span>{field.label}</span>
                                  {field.type === 'range' && (
                                    <span className="font-mono text-[11px] text-[#A1A1AA]">
                                      {String(val)}
                                      {field.unit || ''}
                                    </span>
                                  )}
                                </div>

                                {field.type === 'range' && (
                                  <input
                                    type="range"
                                    min={field.min}
                                    max={field.max}
                                    step={field.step || 1}
                                    value={Number(val ?? field.min ?? 0)}
                                    onChange={(e) =>
                                      onUpdatePluginConfig(plugin.id, field.key, Number(e.target.value))
                                    }
                                    className="studio-slider w-full"
                                  />
                                )}

                                {field.type === 'select' && (
                                  <select
                                    value={String(val ?? '')}
                                    onChange={(e) =>
                                      onUpdatePluginConfig(plugin.id, field.key, e.target.value)
                                    }
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
                                  >
                                    {field.options?.map((o) => (
                                      <option key={o.value} value={o.value}>
                                        {o.label}
                                      </option>
                                    ))}
                                  </select>
                                )}

                                {field.type === 'boolean' && (
                                  <div className="flex items-center gap-2.5 text-xs text-[#A1A1AA] pt-0.5">
                                    <ToggleSwitch
                                      checked={Boolean(val)}
                                      onChange={(next) =>
                                        onUpdatePluginConfig(plugin.id, field.key, next)
                                      }
                                      ariaLabel={`${plugin.name} ${field.label}`}
                                    />
                                    <span>{Boolean(val) ? 'Active' : 'Off'}</span>
                                  </div>
                                )}

                                {field.type === 'text' && (
                                  <input
                                    type="text"
                                    value={String(val ?? '')}
                                    onChange={(e) =>
                                      onUpdatePluginConfig(plugin.id, field.key, e.target.value)
                                    }
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
                                  />
                                )}

                                {field.type === 'color' && (
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="color"
                                      value={String(val ?? '#FAFAFA')}
                                      onChange={(e) =>
                                        onUpdatePluginConfig(plugin.id, field.key, e.target.value)
                                      }
                                      className="w-8 h-7 rounded-md border border-white/[0.12] bg-transparent cursor-pointer"
                                    />
                                    <span className="font-mono text-xs text-[#A1A1AA]">
                                      {String(val)}
                                    </span>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* SUB-TAB 2: OBS Scene Collections Importer & Exporter */}
        {subTab === 'collections' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 rounded-2xl kexo-panel p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                    Import OBS Studio Scene Collection (.json)
                  </h2>
                  <p className="text-xs text-[#A1A1AA] mt-0.5">
                    Parses standard OBS `scene_order`, `sources`, transforms, and GDI/Browser/Capture definitions.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setObsJsonInput(SAMPLE_OBS_SCENE_COLLECTION);
                      setImportFeedback(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18181D] border border-white/[0.09] text-xs font-medium text-[#D4D4D8] hover:text-[#FAFAFA] hover:bg-[#222229] transition-colors whitespace-nowrap shrink-0"
                  >
                    <FileJson className="w-3.5 h-3.5" />
                    <span>Load Sample OBS JSON</span>
                  </button>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18181D] border border-white/[0.09] text-xs font-medium text-[#D4D4D8] hover:text-[#FAFAFA] hover:bg-[#222229] cursor-pointer transition-colors whitespace-nowrap shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload .json</span>
                    <input type="file" accept=".json,application/json" onChange={handleUploadObsFile} className="sr-only" />
                  </label>
                </div>
              </div>

              <textarea
                value={obsJsonInput}
                onChange={(e) => setObsJsonInput(e.target.value)}
                rows={12}
                aria-label="OBS Scene Collection JSON input"
                placeholder='Paste exported OBS Studio Scene Collection JSON here (Scene Collection -> Export in OBS)...'
                className="w-full p-3.5 rounded-xl bg-[#0D0D10] border border-white/[0.09] font-mono text-xs text-[#E4E4E7] placeholder-[#52525B] focus:outline-none focus:border-white/30"
              />

              {importFeedback && (
                <p
                  role="status"
                  className={`text-xs font-medium ${
                    importFeedback.type === 'ok' ? 'text-[#34D399]' : 'text-[#FB7185]'
                  }`}
                >
                  {importFeedback.text}
                </p>
              )}

              <div className="flex items-center justify-end">
                <button
                  type="button"
                  onClick={handleImportCollection}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors whitespace-nowrap shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Import Scenes into Studio</span>
                </button>
              </div>
            </div>

            <div className="rounded-2xl kexo-panel p-6 space-y-4 self-start">
              <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">Export to OBS Studio</h2>
              <p className="text-xs text-[#A1A1AA] leading-relaxed">
                Export all {state.scenes.length} Kexo scenes, source layers, coordinates, and text overlays as a standard OBS Studio Scene Collection file.
              </p>
              <div className="text-xs text-[#D4D4D8] space-y-1.5 border-t border-white/[0.06] pt-3">
                {state.scenes.map((s) => (
                  <div key={s.id} className="flex items-center justify-between">
                    <span className="truncate">{s.name}</span>
                    <span className="font-mono text-[#71717A]">{s.sources.length} sources</span>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={handleExportCollection}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#FAFAFA] hover:bg-white text-[#09090B] text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download OBS .json</span>
              </button>
            </div>
          </div>
        )}

        {/* SUB-TAB 3: OBS WebSocket v5 Bridge & Protocol Console */}
        {subTab === 'websocket' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl kexo-panel p-6 space-y-5">
              <div className="space-y-2">
                <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                  External OBS WebSocket v5 Host
                </h2>
                <p className="text-xs text-[#A1A1AA]">
                  Optionally bridge to a desktop OBS Studio instance running obs-websocket v5, or test commands directly against Kexo&apos;s built-in OBS v5 protocol engine below.
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={wsUrl}
                    onChange={(e) => setWsUrl(e.target.value)}
                    aria-label="OBS WebSocket URL"
                    className="flex-1 px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] font-mono text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
                  />
                  <button
                    type="button"
                    onClick={handleConnectExternalWs}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      wsStatus === 'connected'
                        ? 'bg-[#10B981]/20 text-[#34D399]'
                        : 'bg-[#18181D] border border-white/[0.09] text-[#FAFAFA] hover:bg-[#222229]'
                    }`}
                  >
                    {wsStatus === 'connected' ? (
                      <>
                        <Wifi className="w-3.5 h-3.5" />
                        <span>Disconnect</span>
                      </>
                    ) : (
                      <>
                        <WifiOff className="w-3.5 h-3.5" />
                        <span>{wsStatus === 'connecting' ? 'Connecting...' : 'Connect Host'}</span>
                      </>
                    )}
                  </button>
                </div>
                {wsError && <p className="text-xs text-[#F59E0B]">{wsError}</p>}
              </div>

              <div className="border-t border-white/[0.06] pt-4 space-y-3">
                <h3 className="text-xs font-semibold text-[#E4E4E7]">
                  Quick OBS v5 Commands (Live Studio)
                </h3>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handlePresetCommand('GetSceneList', {})}
                    className="px-2.5 py-1.5 rounded-lg bg-[#18181D] border border-white/[0.08] hover:border-white/25 font-mono text-[11px] text-[#D4D4D8] hover:text-[#FAFAFA] transition-colors"
                  >
                    GetSceneList
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handlePresetCommand('SetCurrentProgramScene', {
                        sceneName: state.scenes[1]?.name || state.scenes[0]?.name,
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-[#18181D] border border-white/[0.08] hover:border-white/25 font-mono text-[11px] text-[#D4D4D8] hover:text-[#FAFAFA] transition-colors"
                  >
                    SetCurrentProgramScene
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handlePresetCommand('ToggleInputMute', { inputName: 'Microphone / Aux' })
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-[#18181D] border border-white/[0.08] hover:border-white/25 font-mono text-[11px] text-[#D4D4D8] hover:text-[#FAFAFA] transition-colors"
                  >
                    ToggleInputMute
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePresetCommand('GetRecordStatus', {})}
                    className="px-2.5 py-1.5 rounded-lg bg-[#18181D] border border-white/[0.08] hover:border-white/25 font-mono text-[11px] text-[#D4D4D8] hover:text-[#FAFAFA] transition-colors"
                  >
                    GetRecordStatus
                  </button>
                </div>

                <form onSubmit={handleRunObsRequest} className="space-y-3 pt-2">
                  <div>
                    <label htmlFor="obs-req-type" className="block text-xs text-[#A1A1AA] mb-1">
                      Request Type
                    </label>
                    <select
                      id="obs-req-type"
                      value={selectedRequestType}
                      onChange={(e) => setSelectedRequestType(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] font-mono text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
                    >
                      <option value="GetVersion">GetVersion</option>
                      <option value="GetSceneList">GetSceneList</option>
                      <option value="SetCurrentProgramScene">SetCurrentProgramScene</option>
                      <option value="GetSceneItemList">GetSceneItemList</option>
                      <option value="SetSceneItemEnabled">SetSceneItemEnabled</option>
                      <option value="GetInputList">GetInputList</option>
                      <option value="ToggleInputMute">ToggleInputMute</option>
                      <option value="GetRecordStatus">GetRecordStatus</option>
                      <option value="StartRecord">StartRecord</option>
                      <option value="StopRecord">StopRecord</option>
                      <option value="GetSourceScreenshot">GetSourceScreenshot</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="obs-req-data" className="block text-xs text-[#A1A1AA] mb-1">
                      requestData (JSON)
                    </label>
                    <textarea
                      id="obs-req-data"
                      rows={3}
                      value={requestPayloadText}
                      onChange={(e) => setRequestPayloadText(e.target.value)}
                      className="w-full p-2.5 rounded-lg bg-[#0D0D10] border border-white/[0.09] font-mono text-xs text-[#E4E4E7] focus:outline-none focus:border-white/30"
                    />
                    {payloadError && <p className="mt-1 text-xs text-[#FB7185]">{payloadError}</p>}
                  </div>

                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Run OBS Request</span>
                  </button>
                </form>
              </div>
            </div>

            {/* Protocol Response Console */}
            <div className="rounded-2xl kexo-panel p-6 flex flex-col min-h-[380px]">
              <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
                <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">Protocol Console</h2>
                {obsLogs.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearObsLogs}
                    className="text-xs text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors"
                  >
                    Clear Log
                  </button>
                )}
              </div>

              <div className="flex-1 mt-3 space-y-2.5 overflow-y-auto max-h-[440px]" data-testid="obs-console-log">
                {obsLogs.length === 0 ? (
                  <div className="py-12 text-center text-xs text-[#71717A]">
                    Run any OBS WebSocket v5 command on the left to inspect structured responses and mutate Studio state live.
                  </div>
                ) : (
                  obsLogs.map((entry) => (
                    <div
                      key={entry.id}
                      className="p-3 rounded-xl bg-[#0D0D10] border border-white/[0.06] space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono">
                        <span className={entry.ok ? 'text-[#34D399]' : 'text-[#FB7185]'}>
                          {entry.direction.toUpperCase()} · {entry.requestType}
                        </span>
                        <span className="text-[#52525B]">{entry.timestamp}</span>
                      </div>
                      <pre className="text-[11px] font-mono text-[#D4D4D8] whitespace-pre-wrap break-words overflow-x-auto">
                        {entry.payload}
                      </pre>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* SUB-TAB 4: Custom Plugin / Script Loader */}
        {subTab === 'custom' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <form
              onSubmit={handleInstallCustomPlugin}
              className="lg:col-span-2 rounded-2xl kexo-panel p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                    Load Custom OBS Effect / Script Plugin
                  </h2>
                  <p className="text-xs text-[#A1A1AA] mt-0.5">
                    Define a declarative plugin manifest with effect type (`frame`, `watermark`, `vignette`, `tint`, `scanlines`) to inject directly into the canvas compositor.
                  </p>
                </div>
                <Code2 className="w-4 h-4 text-[#A1A1AA] shrink-0" />
              </div>

              <textarea
                value={customJson}
                onChange={(e) => {
                  setCustomJson(e.target.value);
                  setCustomFeedback(null);
                }}
                rows={13}
                aria-label="Custom plugin JSON manifest"
                className="w-full p-3.5 rounded-xl bg-[#0D0D10] border border-white/[0.09] font-mono text-xs text-[#E4E4E7] focus:outline-none focus:border-white/30"
              />

              {customFeedback && (
                <p
                  role="status"
                  className={`text-xs font-medium ${
                    customFeedback.type === 'ok' ? 'text-[#34D399]' : 'text-[#FB7185]'
                  }`}
                >
                  {customFeedback.text}
                </p>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCustomJson(CUSTOM_PLUGIN_TEMPLATE)}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.06] transition-colors"
                >
                  Reset Template
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors"
                >
                  <Plug className="w-3.5 h-3.5" />
                  <span>Install &amp; Enable Plugin</span>
                </button>
              </div>
            </form>

            <div className="rounded-2xl kexo-panel p-6 space-y-3 self-start">
              <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">Supported Effect Hooks</h2>
              <ul className="space-y-2.5 text-xs text-[#A1A1AA]">
                <li>
                  <span className="font-mono text-[#FAFAFA]">frame</span> — Broadcast border frame around program edges.
                </li>
                <li>
                  <span className="font-mono text-[#FAFAFA]">watermark</span> — Persistent lower-left studio watermark label.
                </li>
                <li>
                  <span className="font-mono text-[#FAFAFA]">vignette</span> — Custom-tinted radial studio vignette.
                </li>
                <li>
                  <span className="font-mono text-[#FAFAFA]">tint</span> — Color wash grading layer at configurable opacity.
                </li>
                <li>
                  <span className="font-mono text-[#FAFAFA]">scanlines</span> — Subtle retro CRT broadcast scanline pass.
                </li>
              </ul>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
