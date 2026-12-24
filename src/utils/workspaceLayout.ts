export type ResponsiveStudioTier = 'desktop' | 'compact' | 'mobile';

export interface StudioPaneSizes {
  leftWidth: number;
  rightWidth: number;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
}

export const PANE_LIMITS = {
  leftMin: 208,
  leftMax: 380,
  leftDefault: 256,
  rightMin: 272,
  rightMax: 440,
  rightDefault: 312,
  minCenterWidth: 460,
} as const;

export const DEFAULT_STUDIO_PANE_SIZES: StudioPaneSizes = {
  leftWidth: PANE_LIMITS.leftDefault,
  rightWidth: PANE_LIMITS.rightDefault,
  leftCollapsed: false,
  rightCollapsed: false,
};

/**
 * Classifies the current viewport width into an ergonomic responsive layout tier
 * so Kexo adapts smoothly whether fullscreen on 4K, snapped half-screen on a laptop,
 * or resized into a narrow side-monitor strip.
 */
export function resolveResponsiveStudioTier(viewportWidth: number): ResponsiveStudioTier {
  if (!Number.isFinite(viewportWidth) || viewportWidth >= 1080) {
    return 'desktop';
  }
  if (viewportWidth >= 720) {
    return 'compact';
  }
  return 'mobile';
}

/**
 * Clamps a dragged dock width to safe ergonomic bounds while guaranteeing
 * the central live canvas always preserves at least `minCenterWidth` pixels.
 */
export function clampPaneWidth(
  side: 'left' | 'right',
  requestedWidth: number,
  viewportWidth: number,
  otherPaneVisibleWidth: number
): number {
  const min = side === 'left' ? PANE_LIMITS.leftMin : PANE_LIMITS.rightMin;
  const max = side === 'left' ? PANE_LIMITS.leftMax : PANE_LIMITS.rightMax;
  const fallback = side === 'left' ? PANE_LIMITS.leftDefault : PANE_LIMITS.rightDefault;

  if (!Number.isFinite(requestedWidth)) return fallback;

  const availableForThisPane = Math.max(
    min,
    viewportWidth - otherPaneVisibleWidth - PANE_LIMITS.minCenterWidth - 40
  );
  const effectiveMax = Math.min(max, availableForThisPane);
  return Math.round(Math.max(min, Math.min(effectiveMax, requestedWidth)));
}

/**
 * Sanitizes persisted pane dimensions from localStorage against corrupt values.
 */
export function sanitizeStudioPaneSizes(raw: unknown): StudioPaneSizes {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_STUDIO_PANE_SIZES };
  const obj = raw as Record<string, unknown>;
  const leftWidth =
    typeof obj.leftWidth === 'number' && Number.isFinite(obj.leftWidth)
      ? Math.round(Math.max(PANE_LIMITS.leftMin, Math.min(PANE_LIMITS.leftMax, obj.leftWidth)))
      : PANE_LIMITS.leftDefault;
  const rightWidth =
    typeof obj.rightWidth === 'number' && Number.isFinite(obj.rightWidth)
      ? Math.round(Math.max(PANE_LIMITS.rightMin, Math.min(PANE_LIMITS.rightMax, obj.rightWidth)))
      : PANE_LIMITS.rightDefault;

  return {
    leftWidth,
    rightWidth,
    leftCollapsed: Boolean(obj.leftCollapsed),
    rightCollapsed: Boolean(obj.rightCollapsed),
  };
}

export type CommandGroup = 'Record & Quality' | 'Studio Workspace' | 'Broadcast & Social' | 'Settings & App';

export interface CommandPaletteAction {
  id: string;
  label: string;
  description: string;
  group: CommandGroup;
  shortcut?: string;
  keywords?: string[];
}

/**
 * Ranks and filters command palette menu items by query relevance across
 * label, group, description, and keywords.
 */
export function filterCommandPaletteActions<T extends CommandPaletteAction>(
  items: readonly T[],
  rawQuery: string
): T[] {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return [...items];

  const tokens = query.split(/\s+/).filter(Boolean);
  const scored: Array<{ item: T; score: number }> = [];

  for (const item of items) {
    const label = item.label.toLowerCase();
    const desc = item.description.toLowerCase();
    const group = item.group.toLowerCase();
    const keywords = (item.keywords || []).join(' ').toLowerCase();
    const haystack = `${label} ${desc} ${group} ${keywords}`;

    if (!tokens.every((t) => haystack.includes(t))) continue;

    let score = 0;
    if (label === query) score += 100;
    else if (label.startsWith(query)) score += 60;
    else if (label.includes(query)) score += 35;

    for (const token of tokens) {
      if (label.includes(token)) score += 15;
      else if (keywords.includes(token)) score += 8;
      else if (desc.includes(token)) score += 4;
    }
    scored.push({ item, score });
  }

  scored.sort((a, b) => b.score - a.score || a.item.label.localeCompare(b.item.label));
  return scored.map((s) => s.item);
}
