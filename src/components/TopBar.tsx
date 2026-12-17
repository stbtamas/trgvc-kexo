import { Circle, Square } from 'lucide-react';
import { AppTab } from '../types/studio';
import { formatTimecode } from '../utils/studioLogic';

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  isRecording: boolean;
  isPaused: boolean;
  isLive: boolean;
  recordDurationSec: number;
  recordingsCount: number;
  activePluginsCount: number;
  pendingFriendCount: number;
  onToggleRecord: () => void;
}

const NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: 'studio', label: 'Studio' },
  { id: 'live', label: 'Go Live' },
  { id: 'presets', label: 'Presets' },
  { id: 'friends', label: 'Friends' },
  { id: 'plugins', label: 'Plugins' },
  { id: 'recordings', label: 'Recordings' },
  { id: 'settings', label: 'Settings' },
];

export function TopBar({
  activeTab,
  onSelectTab,
  isRecording,
  isPaused,
  isLive,
  recordDurationSec,
  recordingsCount,
  activePluginsCount,
  pendingFriendCount,
  onToggleRecord,
}: TopBarProps) {
  return (
    <header className="h-14 border-b border-white/[0.06] bg-[#09090B]/95 backdrop-blur-xl px-4 md:px-6 flex items-center justify-between gap-4 md:gap-6 shrink-0">
      {/* Zone 1: Crisp single-word Kexo wordmark */}
      <button
        type="button"
        onClick={() => onSelectTab('studio')}
        className="text-[19px] font-bold tracking-tight text-[#FAFAFA] hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 rounded"
        style={{ fontFamily: 'var(--font-display)' }}
      >
        Kexo
      </button>

      {/* Zone 2: Clean single-line text navigation links */}
      <nav
        aria-label="Primary"
        className="flex items-center gap-4 md:gap-6 overflow-x-auto no-scrollbar"
      >
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          const suffix =
            item.id === 'recordings' && recordingsCount > 0
              ? ` (${recordingsCount})`
              : item.id === 'plugins' && activePluginsCount > 0
                ? ` (${activePluginsCount})`
                : item.id === 'friends' && pendingFriendCount > 0
                  ? ` (${pendingFriendCount})`
                  : '';
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative h-14 px-1 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-white ${
                active ? 'text-[#FAFAFA]' : 'text-[#71717A] hover:text-[#D4D4D8]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                {item.id === 'live' && isLive && (
                  <span
                    aria-hidden="true"
                    className="w-1.5 h-1.5 rounded-full bg-[#E11D48] animate-pulse"
                  />
                )}
                <span>{item.label}</span>
                {suffix && (
                  <span className="font-mono text-[11px] text-[#52525B]">{suffix}</span>
                )}
              </span>
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#FAFAFA] rounded-full"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single primary recording action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onToggleRecord}
          data-testid="primary-record-btn"
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090B] ${
            isRecording
              ? 'bg-[#E11D48] hover:bg-[#BE123C] text-white shadow-[0_0_20px_rgba(225,29,72,0.35)] focus-visible:ring-[#E11D48]'
              : 'bg-[#FAFAFA] hover:bg-white text-[#09090B] shadow-sm focus-visible:ring-white'
          }`}
        >
          {isRecording ? (
            <>
              <Square className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
              <span>{isPaused ? 'Paused' : 'Stop'}</span>
              <span className="font-mono text-xs pl-1.5 border-l border-white/25">
                {formatTimecode(recordDurationSec)}
              </span>
            </>
          ) : (
            <>
              <Circle className="w-3 h-3 fill-[#E11D48] text-[#E11D48] shrink-0" aria-hidden="true" />
              <span className="sm:hidden">Record</span>
              <span className="hidden sm:inline">Start Recording</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
}
