import { useEffect, useRef, useState } from 'react';
import {
  computeFrameTimeStats,
  EMPTY_LIVE_INPUT_SNAPSHOT,
  formatHardwareTelemetryLine,
  HardwareTelemetryConfig,
  HardwareTelemetrySnapshot,
  InputOverlayConfig,
  LiveInputSnapshot,
  normalizeGamepadSnapshot,
  pushFrameTimeSample,
} from '../utils/nextGenSuite';

function normalizeKeyCode(code: string, key: string): string | null {
  switch (code) {
    case 'KeyW':
    case 'ArrowUp':
      return 'W';
    case 'KeyA':
    case 'ArrowLeft':
      return 'A';
    case 'KeyS':
    case 'ArrowDown':
      return 'S';
    case 'KeyD':
    case 'ArrowRight':
      return 'D';
    case 'ShiftLeft':
    case 'ShiftRight':
      return 'SHIFT';
    case 'ControlLeft':
    case 'ControlRight':
      return 'CTRL';
    case 'Space':
      return 'SPACE';
    case 'KeyE':
      return 'E';
    case 'KeyR':
      return 'R';
    case 'KeyF':
      return 'F';
    case 'KeyQ':
      return 'Q';
    case 'Tab':
      return 'TAB';
    default: {
      const upper = (key || '').toUpperCase();
      if (upper.length === 1 && /[A-Z0-9]/.test(upper)) return upper;
      return null;
    }
  }
}

const INITIAL_TELEMETRY: HardwareTelemetrySnapshot = {
  cpuLoadPct: 0,
  ramUsedGb: 0,
  ramTotalGb: 0,
  gpuName: '',
  gpuLoadPct: null,
  gpuTempC: null,
  vramUsedMb: null,
  vramTotalMb: null,
  frameTimesMs: [16.7, 16.6, 16.7, 16.8, 16.6],
  avgFrameMs: 16.7,
  p99FrameMs: 16.8,
  source: 'browser',
};

export function useLiveInputAndTelemetry({
  inputOverlay,
  hardwareTelemetry,
}: {
  inputOverlay: InputOverlayConfig;
  hardwareTelemetry: HardwareTelemetryConfig;
}) {
  const liveInputRef = useRef<LiveInputSnapshot>({ ...EMPTY_LIVE_INPUT_SNAPSHOT });
  const telemetryRef = useRef<HardwareTelemetrySnapshot>({ ...INITIAL_TELEMETRY });
  const [telemetrySnap, setTelemetrySnap] = useState<HardwareTelemetrySnapshot>(INITIAL_TELEMETRY);
  const [gamepadLabel, setGamepadLabel] = useState<string>('');

  // 1. Live Keyboard + Mouse + Gamepad Input Listener (zero-rerender ref updates for 60fps canvas)
  useEffect(() => {
    if (!inputOverlay.enabled) {
      liveInputRef.current = { ...EMPTY_LIVE_INPUT_SNAPSHOT };
      setGamepadLabel('');
      return;
    }

    const keys = new Set<string>();
    const buttons = new Set<number>();

    const syncKbm = () => {
      liveInputRef.current = {
        ...liveInputRef.current,
        pressedKeys: Array.from(keys),
        mouseButtons: Array.from(buttons),
      };
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const norm = normalizeKeyCode(e.code, e.key);
      if (norm && !keys.has(norm)) {
        keys.add(norm);
        syncKbm();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const norm = normalizeKeyCode(e.code, e.key);
      if (norm && keys.has(norm)) {
        keys.delete(norm);
        syncKbm();
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      if (!buttons.has(e.button)) {
        buttons.add(e.button);
        syncKbm();
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (buttons.has(e.button)) {
        buttons.delete(e.button);
        syncKbm();
      }
    };

    const onBlur = () => {
      keys.clear();
      buttons.clear();
      syncKbm();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('blur', onBlur);

    let lastPadName = '';
    const gamepadPoll = window.setInterval(() => {
      const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
      let activePad: Gamepad | null = null;
      if (pads) {
        for (let i = 0; i < pads.length; i++) {
          if (pads[i] && pads[i]!.connected) {
            activePad = pads[i];
            break;
          }
        }
      }
      const norm = normalizeGamepadSnapshot(activePad);
      liveInputRef.current = {
        ...liveInputRef.current,
        ...norm,
      };
      if (norm.gamepadName !== lastPadName) {
        lastPadName = norm.gamepadName;
        setGamepadLabel(norm.gamepadName);
      }
    }, 33);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('blur', onBlur);
      window.clearInterval(gamepadPoll);
    };
  }, [inputOverlay.enabled]);

  // 2. Live Hardware Telemetry + Frame-Time Graph Sampler
  useEffect(() => {
    if (!hardwareTelemetry.enabled) {
      return;
    }

    let rafId = 0;
    let lastFrameTs = performance.now();
    let frameTimes: number[] = [...telemetryRef.current.frameTimesMs];
    const needsFrameSampler =
      hardwareTelemetry.showFrameTimeGraph !== false || Boolean(hardwareTelemetry.showOnStreamCanvas);

    const onFrame = (now: number) => {
      if (typeof document !== 'undefined' && document.hidden) {
        rafId = 0;
        return;
      }
      const delta = now - lastFrameTs;
      lastFrameTs = now;
      if (delta >= 2 && delta <= 200) {
        frameTimes = pushFrameTimeSample(frameTimes, delta, 48);
        const stats = computeFrameTimeStats(frameTimes);
        telemetryRef.current = {
          ...telemetryRef.current,
          frameTimesMs: frameTimes,
          avgFrameMs: stats.avgFrameMs,
          p99FrameMs: stats.p99FrameMs,
        };
      }
      rafId = window.requestAnimationFrame(onFrame);
    };

    const startSamplerIfVisible = () => {
      if (!needsFrameSampler) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      if (!rafId) {
        lastFrameTs = performance.now();
        rafId = window.requestAnimationFrame(onFrame);
      }
    };

    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        startSamplerIfVisible();
      }
    };

    startSamplerIfVisible();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    let cancelled = false;
    const pollHardware = async () => {
      const stats = computeFrameTimeStats(frameTimes);
      const desktopApi = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
      if (desktopApi?.isNativeDesktop && desktopApi.getHardwareTelemetry) {
        try {
          const res = await desktopApi.getHardwareTelemetry();
          if (!cancelled && res?.ok) {
            const next: HardwareTelemetrySnapshot = {
              cpuLoadPct: res.cpuLoadPct,
              ramUsedGb: res.ramUsedGb,
              ramTotalGb: res.ramTotalGb,
              gpuName: res.gpuName || '',
              gpuLoadPct: res.gpuLoadPct,
              gpuTempC: res.gpuTempC,
              vramUsedMb: res.vramUsedGb !== null ? Math.round(res.vramUsedGb * 1024) : null,
              vramTotalMb: res.vramTotalGb !== null ? Math.round(res.vramTotalGb * 1024) : null,
              frameTimesMs: frameTimes,
              avgFrameMs: stats.avgFrameMs,
              p99FrameMs: stats.p99FrameMs,
              source: 'desktop',
            };
            telemetryRef.current = next;
            setTelemetrySnap(next);
            return;
          }
        } catch {
          // fallback to browser telemetry below
        }
      }

      if (cancelled) return;
      const perfMem = (
        performance as Performance & {
          memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number };
        }
      ).memory;
      const deviceRam =
        typeof navigator !== 'undefined' && 'deviceMemory' in navigator
          ? Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory) || 8
          : 8;
      const ramUsedGb = perfMem
        ? Number((perfMem.usedJSHeapSize / (1024 * 1024 * 1024)).toFixed(2))
        : Number((deviceRam * 0.32).toFixed(1));
      const frameBudgetLoad = Math.max(4, Math.min(95, Math.round((stats.avgFrameMs / 16.67) * 18)));
      const next: HardwareTelemetrySnapshot = {
        cpuLoadPct: frameBudgetLoad,
        ramUsedGb,
        ramTotalGb: deviceRam,
        gpuName: 'WebGL Compositor',
        gpuLoadPct: null,
        gpuTempC: null,
        vramUsedMb: null,
        vramTotalMb: null,
        frameTimesMs: frameTimes,
        avgFrameMs: stats.avgFrameMs,
        p99FrameMs: stats.p99FrameMs,
        source: 'browser',
      };
      telemetryRef.current = next;
      setTelemetrySnap(next);
    };

    void pollHardware();
    // Poll every 4.0s instead of 1.5s to minimize background IPC & driver wakeups during gameplay
    const timer = window.setInterval(() => {
      void pollHardware();
    }, 4000);

    return () => {
      cancelled = true;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      window.clearInterval(timer);
    };
  }, [
    hardwareTelemetry.enabled,
    hardwareTelemetry.showFrameTimeGraph,
    hardwareTelemetry.showOnStreamCanvas,
  ]);

  const hardwareTelemetryLine = hardwareTelemetry.enabled
    ? formatHardwareTelemetryLine(telemetrySnap)
    : '';

  return {
    liveInputRef,
    telemetryRef,
    telemetrySnap,
    hardwareTelemetryLine,
    gamepadLabel,
  };
}
