import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Search, X } from 'lucide-react';
import {
  CommandGroup,
  CommandPaletteAction,
  filterCommandPaletteActions,
} from '../utils/workspaceLayout';

export interface ExecutableCommandAction extends CommandPaletteAction {
  onSelect: () => void;
}

interface CommandPaletteModalProps {
  open: boolean;
  actions: ExecutableCommandAction[];
  onClose: () => void;
}

const GROUP_ORDER: CommandGroup[] = [
  'Record & Quality',
  'Studio Workspace',
  'Broadcast & Social',
  'Settings & App',
];

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  open,
  actions,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(
    () => filterCommandPaletteActions(actions, query),
    [actions, query]
  );

  const grouped = useMemo(() => {
    const map = new Map<CommandGroup, ExecutableCommandAction[]>();
    for (const g of GROUP_ORDER) map.set(g, []);
    for (const item of filtered) {
      const list = map.get(item.group) || [];
      list.push(item);
      map.set(item.group, list);
    }
    return GROUP_ORDER.map((g) => ({ group: g, items: map.get(g) || [] })).filter(
      (entry) => entry.items.length > 0
    );
  }, [filtered]);

  const flatOrdered = useMemo(
    () => grouped.flatMap((g) => g.items),
    [grouped]
  );

  useEffect(() => {
    if (!open) {
      setQuery('');
      setSelectedIndex(0);
      return;
    }
    const id = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((cur) => (flatOrdered.length === 0 ? 0 : (cur + 1) % flatOrdered.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((cur) =>
          flatOrdered.length === 0 ? 0 : (cur - 1 + flatOrdered.length) % flatOrdered.length
        );
      } else if (e.key === 'Enter' && flatOrdered[selectedIndex]) {
        e.preventDefault();
        const action = flatOrdered[selectedIndex];
        onClose();
        action.onSelect();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [flatOrdered, onClose, open, selectedIndex]);

  if (!open) return null;

  let runningIndex = -1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick menu search"
      data-testid="command-palette-modal"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 backdrop-blur-sm px-4 pt-[10vh] pb-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-2xl kexo-menu-popover overflow-hidden flex flex-col max-h-[76vh]">
        {/* Search Input Header */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/[0.08]">
          <Search className="w-4 h-4 text-[#A1A1AA] shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to any menu, preset, setting, or tool…"
            aria-label="Search commands and menus"
            data-testid="command-palette-input"
            className="flex-1 bg-transparent text-sm text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none min-w-0"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick menu"
            className="p-1.5 rounded-lg text-[#71717A] hover:text-[#FAFAFA] hover:bg-white/[0.06] transition-colors shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Grouped Menu List */}
        <div className="overflow-y-auto p-2 space-y-3" data-testid="command-palette-list">
          {grouped.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#71717A]">
              No matching menu item for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            grouped.map(({ group, items }) => (
              <div key={group} className="space-y-0.5">
                <div className="px-3 py-1 text-[11px] font-medium text-[#71717A]">
                  {group}
                </div>
                {items.map((item) => {
                  runningIndex += 1;
                  const idx = runningIndex;
                  const isActive = idx === selectedIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`command-item-${item.id}`}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => {
                        onClose();
                        item.onSelect();
                      }}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                        isActive
                          ? 'bg-white/[0.1] text-[#FAFAFA]'
                          : 'text-[#D4D4D8] hover:bg-white/[0.05]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#FAFAFA] truncate">
                          {item.label}
                        </div>
                        <div className="text-[11px] text-[#71717A] truncate mt-0.5">
                          {item.description}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {item.shortcut && (
                          <kbd className="font-mono text-[10px] text-[#A1A1AA] px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/[0.08]">
                            {item.shortcut}
                          </kbd>
                        )}
                        <ArrowRight
                          className={`w-3.5 h-3.5 transition-opacity ${
                            isActive ? 'opacity-100 text-[#FAFAFA]' : 'opacity-0'
                          }`}
                          aria-hidden="true"
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Keyboard Navigation Hint Footer */}
        <div className="px-4 py-2.5 border-t border-white/[0.07] bg-[#0A0A0E] flex items-center justify-between text-[11px] text-[#71717A]">
          <span>Use ↑↓ arrows and Enter to jump</span>
          <span className="font-mono">Esc to close</span>
        </div>
      </div>
    </div>
  );
};
