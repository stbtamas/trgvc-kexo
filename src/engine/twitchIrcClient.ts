import { LiveChatMessage, parseTwitchIrcMessage, sanitizeTwitchChannel } from '../utils/liveChat';

export type TwitchConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export interface TwitchIrcClientCallbacks {
  onStatus: (status: TwitchConnectionStatus, detail?: string) => void;
  onMessage: (message: LiveChatMessage) => void;
}

const TWITCH_WS_URL = 'wss://irc-ws.chat.twitch.tv:443';

/**
 * Lightweight, real browser WebSocket IRCv3 client connecting read-only
 * (`justinfan`) to Twitch's public IRC gateway with PING/PONG keepalive
 * and bounded exponential-backoff reconnection.
 */
export class TwitchIrcClient {
  private ws: WebSocket | null = null;
  private channel: string | null = null;
  private closedByUser = false;
  private reconnectTimer: number | null = null;
  private reconnectAttempt = 0;
  private callbacks: TwitchIrcClientCallbacks;

  constructor(callbacks: TwitchIrcClientCallbacks) {
    this.callbacks = callbacks;
  }

  connect(rawChannel: string): { ok: boolean; channel?: string; error?: string } {
    const clean = sanitizeTwitchChannel(rawChannel);
    if (!clean) {
      return { ok: false, error: 'Enter a valid Twitch channel name (2–25 letters, numbers, or _).' };
    }

    this.disconnect(false);
    this.channel = clean;
    this.closedByUser = false;
    this.reconnectAttempt = 0;
    this.openSocket();
    return { ok: true, channel: clean };
  }

  disconnect(notify = true): void {
    this.closedByUser = true;
    this.channel = null;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
          this.ws.close();
        }
      } catch {
        // ignore close errors
      }
      this.ws = null;
    }
    if (notify) {
      this.callbacks.onStatus('disconnected');
    }
  }

  private openSocket(): void {
    const channel = this.channel;
    if (!channel || this.closedByUser) return;

    this.callbacks.onStatus(
      this.reconnectAttempt > 0 ? 'reconnecting' : 'connecting',
      `#${channel}`
    );

    try {
      const ws = new WebSocket(TWITCH_WS_URL);
      this.ws = ws;

      ws.onopen = () => {
        if (this.ws !== ws || !this.channel) return;
        this.reconnectAttempt = 0;
        const anonNick = `justinfan${Math.floor(10000 + Math.random() * 89999)}`;
        ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
        ws.send('PASS SCHMOOPIIE');
        ws.send(`NICK ${anonNick}`);
        ws.send(`JOIN #${this.channel}`);
        this.callbacks.onStatus('connected', `#${this.channel}`);
      };

      ws.onmessage = (event) => {
        if (this.ws !== ws) return;
        const payload = typeof event.data === 'string' ? event.data : '';
        if (!payload) return;

        const lines = payload.split(/\r?\n/);
        for (const line of lines) {
          if (!line) continue;
          if (line.startsWith('PING')) {
            const token = line.slice(4).trim() || ':tmi.twitch.tv';
            try {
              ws.send(`PONG ${token}`);
            } catch {
              // ignore
            }
            continue;
          }
          const parsed = parseTwitchIrcMessage(line);
          if (parsed) {
            this.callbacks.onMessage(parsed);
          }
        }
      };

      ws.onerror = () => {
        if (this.ws !== ws || this.closedByUser) return;
        this.callbacks.onStatus('error', 'WebSocket connection error');
      };

      ws.onclose = () => {
        if (this.ws !== ws) return;
        this.ws = null;
        if (this.closedByUser || !this.channel) {
          this.callbacks.onStatus('disconnected');
          return;
        }
        if (this.reconnectAttempt >= 5) {
          this.callbacks.onStatus('error', 'Unable to reach Twitch IRC. Retry when ready.');
          return;
        }
        const delayMs = Math.min(15000, 1200 * Math.pow(2, this.reconnectAttempt));
        this.reconnectAttempt += 1;
        this.callbacks.onStatus('reconnecting', `Reconnecting to #${this.channel}…`);
        this.reconnectTimer = window.setTimeout(() => {
          this.reconnectTimer = null;
          this.openSocket();
        }, delayMs);
      };
    } catch {
      this.callbacks.onStatus('error', 'Browser blocked WebSocket connection.');
    }
  }
}
