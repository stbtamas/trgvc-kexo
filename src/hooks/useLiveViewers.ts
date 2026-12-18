import { useCallback, useEffect, useRef, useState } from 'react';
import {
  LiveViewerSnapshot,
  mergeViewerSnapshot,
  sanitizeViewerTarget,
  ViewerPlatform,
} from '../utils/liveViewers';

interface UseLiveViewersOptions {
  platform: ViewerPlatform;
  target: string;
  enabled: boolean;
  pollIntervalMs?: number;
}

export function useLiveViewers({
  platform,
  target,
  enabled,
  pollIntervalMs = 15000,
}: UseLiveViewersOptions) {
  const [snapshot, setSnapshot] = useState<LiveViewerSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const cleanTarget = sanitizeViewerTarget(platform, target);

  const refresh = useCallback(async () => {
    if (!enabled || !cleanTarget) {
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);

    try {
      const url = `/api/live-viewers?platform=${encodeURIComponent(platform)}&target=${encodeURIComponent(cleanTarget)}`;
      const res = await fetch(url, { signal: controller.signal, cache: 'no-store' });
      if (!res.ok) {
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        platform: ViewerPlatform;
        target: string;
        isLive: boolean;
        viewerCount: number | null;
        checkedAt: number;
        statusText: string;
      };
      if (data?.ok) {
        setSnapshot((prev) =>
          mergeViewerSnapshot(prev, {
            platform: data.platform,
            target: data.target,
            isLive: Boolean(data.isLive),
            viewerCount: typeof data.viewerCount === 'number' ? data.viewerCount : null,
            checkedAt: data.checkedAt || Date.now(),
            statusText: data.statusText || (data.isLive ? 'Live' : 'Offline'),
          })
        );
      }
    } catch {
      // Ignore abort / transient network hiccups
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }, [cleanTarget, enabled, platform]);

  useEffect(() => {
    if (!enabled || !cleanTarget) {
      abortRef.current?.abort();
      setSnapshot(null);
      setLoading(false);
      return;
    }

    void refresh();
    const id = window.setInterval(() => {
      void refresh();
    }, pollIntervalMs);

    return () => {
      window.clearInterval(id);
      abortRef.current?.abort();
    };
  }, [cleanTarget, enabled, pollIntervalMs, refresh]);

  return {
    snapshot,
    loading,
    hasTarget: Boolean(cleanTarget),
    refresh,
  };
}
