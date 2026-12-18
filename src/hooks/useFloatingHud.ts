import { useCallback, useEffect, useRef, useState } from 'react';
import { formatBytes, formatTimecode } from '../utils/studioLogic';

interface UseFloatingHudOptions {
  isRecording: boolean;
  isPaused: boolean;
  isLive: boolean;
  recordDurationSec: number;
  recordedBytes: number;
  liveFps: number;
  gameName: string;
  hotkeyStart: string;
  hotkeyPause: string;
  onToggleRecord: () => void;
  onTogglePause: () => void;
}

interface DocumentPiPWindow extends Window {
  document: Document;
}

type WindowWithDocumentPiP = Omit<Window, 'documentPictureInPicture'> & {
  documentPictureInPicture?: {
    requestWindow(options?: { width?: number; height?: number }): Promise<DocumentPiPWindow>;
  };
};

/**
 * Always-on-top Floating Game HUD using Document Picture-in-Picture (Chrome/Edge)
 * with an automatic Canvas-to-Video Picture-in-Picture fallback so gamers can see
 * RECORDING / PAUSED / NOT RECORDING status and GB written above borderless games.
 */
export function useFloatingHud(opts: UseFloatingHudOptions) {
  const [isOpen, setIsOpen] = useState(false);
  const pipWindowRef = useRef<DocumentPiPWindow | null>(null);
  const fallbackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fallbackVideoRef = useRef<HTMLVideoElement | null>(null);
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const renderDomPip = useCallback(() => {
    const win = pipWindowRef.current;
    if (!win || win.closed) return;
    const o = optsRef.current;
    const statusText = o.isRecording
      ? o.isPaused
        ? 'PAUSED'
        : 'RECORDING'
      : o.isLive
        ? 'LIVE'
        : 'NOT RECORDING';
    const dotColor =
      o.isRecording && !o.isPaused
        ? '#E11D48'
        : o.isRecording && o.isPaused
          ? '#F59E0B'
          : o.isLive
            ? '#FB7185'
            : '#52525B';

    const statusEl = win.document.getElementById('kexo-pip-status');
    const dotEl = win.document.getElementById('kexo-pip-dot');
    const timerEl = win.document.getElementById('kexo-pip-timer');
    const metaEl = win.document.getElementById('kexo-pip-meta');
    const recBtn = win.document.getElementById('kexo-pip-rec-btn');
    const pauseBtn = win.document.getElementById('kexo-pip-pause-btn');

    if (statusEl) statusEl.textContent = statusText;
    if (dotEl) dotEl.style.background = dotColor;
    if (timerEl) timerEl.textContent = formatTimecode(o.recordDurationSec);
    if (metaEl) {
      const sizeStr = o.isRecording ? ` · ${formatBytes(o.recordedBytes)}` : '';
      metaEl.textContent = `${o.gameName || 'No Game'} · ${o.liveFps} FPS${sizeStr}`;
    }
    if (recBtn) {
      recBtn.textContent = o.isRecording ? `Stop (${o.hotkeyStart})` : `Rec (${o.hotkeyStart})`;
      recBtn.style.background = o.isRecording ? '#E11D48' : '#FAFAFA';
      recBtn.style.color = o.isRecording ? '#FFFFFF' : '#09090B';
    }
    if (pauseBtn) {
      pauseBtn.textContent = o.isPaused ? `Resume (${o.hotkeyPause})` : `Pause (${o.hotkeyPause})`;
      (pauseBtn as HTMLButtonElement).disabled = !o.isRecording;
      pauseBtn.style.opacity = o.isRecording ? '1' : '0.4';
    }
  }, []);

  const renderFallbackCanvas = useCallback(() => {
    const canvas = fallbackCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const o = optsRef.current;
    ctx.fillStyle = '#09090B';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const isRecActive = o.isRecording && !o.isPaused;
    ctx.fillStyle = isRecActive
      ? 'rgba(225,29,72,0.22)'
      : o.isPaused
        ? 'rgba(245,158,11,0.22)'
        : 'rgba(255,255,255,0.06)';
    ctx.fillRect(10, 10, canvas.width - 20, 44);

    ctx.beginPath();
    ctx.arc(30, 32, 7, 0, Math.PI * 2);
    ctx.fillStyle = isRecActive ? '#E11D48' : o.isPaused ? '#F59E0B' : '#71717A';
    ctx.fill();

    ctx.fillStyle = '#FAFAFA';
    ctx.font = '700 18px system-ui, sans-serif';
    ctx.fillText(
      o.isRecording ? (o.isPaused ? 'PAUSED' : 'RECORDING') : 'NOT RECORDING',
      48,
      38
    );

    ctx.font = '700 18px monospace';
    ctx.fillText(formatTimecode(o.recordDurationSec), 220, 38);

    ctx.fillStyle = '#A1A1AA';
    ctx.font = '500 14px system-ui, sans-serif';
    const sizeStr = o.isRecording ? ` · ${formatBytes(o.recordedBytes)}` : '';
    ctx.fillText(
      `${o.gameName || 'No Game'} · ${o.liveFps} FPS${sizeStr}`,
      16,
      82
    );
    ctx.fillStyle = '#71717A';
    ctx.font = '500 12px monospace';
    ctx.fillText(`${o.hotkeyStart} Rec/Stop · ${o.hotkeyPause} Pause`, 16, 106);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    renderDomPip();
    renderFallbackCanvas();
  }, [
    isOpen,
    opts.isRecording,
    opts.isPaused,
    opts.isLive,
    opts.recordDurationSec,
    opts.recordedBytes,
    opts.liveFps,
    opts.gameName,
    renderDomPip,
    renderFallbackCanvas,
  ]);

  const closeFloatingHud = useCallback(async () => {
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.close();
      pipWindowRef.current = null;
    }
    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture().catch(() => {});
    }
    setIsOpen(false);
  }, []);

  const toggleFloatingHud = useCallback(async (): Promise<{
    ok: boolean;
    opened: boolean;
    error?: string;
  }> => {
    if (isOpen) {
      await closeFloatingHud();
      return { ok: true, opened: false };
    }

    const win = window as WindowWithDocumentPiP;
    if (win.documentPictureInPicture) {
      try {
        const pipWin = await win.documentPictureInPicture.requestWindow({
          width: 310,
          height: 112,
        });
        pipWindowRef.current = pipWin;
        pipWin.document.title = 'Kexo Game HUD';
        pipWin.document.body.style.cssText =
          'margin:0;background:#09090B;color:#FAFAFA;font-family:system-ui,-apple-system,sans-serif;padding:10px 12px;user-select:none;';
        pipWin.document.body.innerHTML = `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">
            <div style="display:flex;align-items:center;gap:8px;">
              <span id="kexo-pip-dot" style="width:9px;height:9px;border-radius:999px;background:#52525B;display:inline-block;"></span>
              <span id="kexo-pip-status" style="font-size:13px;font-weight:700;letter-spacing:0.04em;">NOT RECORDING</span>
            </div>
            <span id="kexo-pip-timer" style="font-family:monospace;font-size:13px;font-weight:700;">00:00:00</span>
          </div>
          <div id="kexo-pip-meta" style="font-size:11px;color:#A1A1AA;margin-bottom:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></div>
          <div style="display:flex;gap:6px;">
            <button id="kexo-pip-rec-btn" style="flex:1;border:0;border-radius:7px;padding:6px 8px;font-size:11px;font-weight:700;cursor:pointer;"></button>
            <button id="kexo-pip-pause-btn" style="flex:1;border:1px solid rgba(255,255,255,0.14);background:#18181D;color:#FAFAFA;border-radius:7px;padding:6px 8px;font-size:11px;font-weight:600;cursor:pointer;"></button>
          </div>
        `;
        pipWin.document.getElementById('kexo-pip-rec-btn')?.addEventListener('click', () => {
          optsRef.current.onToggleRecord();
        });
        pipWin.document.getElementById('kexo-pip-pause-btn')?.addEventListener('click', () => {
          optsRef.current.onTogglePause();
        });
        pipWin.addEventListener('pagehide', () => {
          pipWindowRef.current = null;
          setIsOpen(false);
        });
        setIsOpen(true);
        renderDomPip();
        return { ok: true, opened: true };
      } catch {
        // fall through to Canvas-Video PiP fallback
      }
    }

    // Fallback: Canvas-to-Video Picture-in-Picture
    try {
      if (!fallbackCanvasRef.current) {
        const c = document.createElement('canvas');
        c.width = 340;
        c.height = 122;
        fallbackCanvasRef.current = c;
      }
      renderFallbackCanvas();
      if (!fallbackVideoRef.current) {
        const v = document.createElement('video');
        v.muted = true;
        v.playsInline = true;
        v.style.position = 'fixed';
        v.style.opacity = '0';
        v.style.pointerEvents = 'none';
        v.style.width = '1px';
        v.style.height = '1px';
        document.body.appendChild(v);
        v.addEventListener('leavepictureinpicture', () => setIsOpen(false));
        fallbackVideoRef.current = v;
      }
      const video = fallbackVideoRef.current;
      video.srcObject = fallbackCanvasRef.current.captureStream(2);
      await video.play();
      if (typeof video.requestPictureInPicture === 'function') {
        await video.requestPictureInPicture();
        setIsOpen(true);
        return { ok: true, opened: true };
      }
      return { ok: false, opened: false, error: 'Floating PiP HUD is not supported in this browser.' };
    } catch (err) {
      return {
        ok: false,
        opened: false,
        error: err instanceof Error ? err.message : 'Could not open Floating HUD.',
      };
    }
  }, [closeFloatingHud, isOpen, renderDomPip, renderFallbackCanvas]);

  return {
    isFloatingHudOpen: isOpen,
    toggleFloatingHud,
    closeFloatingHud,
  };
}
