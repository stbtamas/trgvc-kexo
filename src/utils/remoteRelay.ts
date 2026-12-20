import type { RemoteCommandType, RemoteDeckStateSnapshot } from './studioProFeatures';

export const REMOTE_SESSION_ID_REGEX = /^[A-Za-z0-9_-]{4,64}$/;

export const VALID_REMOTE_COMMANDS = new Set<RemoteCommandType>([
  'idle',
  'toggle_record',
  'toggle_pause',
  'save_replay',
  'instant_replay',
  'toggle_mic_mute',
  'toggle_privacy',
  'screenshot',
  'switch_scene',
  'play_sfx',
  'trigger_alert',
  'inc_win',
  'inc_kill',
  'inc_death',
  'toggle_timer',
  'reset_timer',
]);

export function sanitizeRemoteSessionId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return REMOTE_SESSION_ID_REGEX.test(trimmed) ? trimmed : null;
}

export function isValidRemoteCommand(raw: unknown): raw is RemoteCommandType {
  return typeof raw === 'string' && VALID_REMOTE_COMMANDS.has(raw as RemoteCommandType);
}

/**
 * Picks the best phone-reachable origin for the QR code.
 * - If already hosted on a public/LAN domain or IP (not localhost/127.0.0.1), uses currentOrigin.
 * - If running on localhost/127.0.0.1 and the server reports LAN IPv4 URLs, prefers the first LAN URL
 *   so phones on the same Wi-Fi network can scan and connect immediately.
 */
export function selectPreferredRemoteOrigin(
  currentOrigin: string,
  lanUrls: string[] = []
): string {
  const cleanCurrent = (currentOrigin || '').replace(/\/+$/, '');
  const cleanLan = lanUrls
    .map((u) => (typeof u === 'string' ? u.trim().replace(/\/+$/, '') : ''))
    .filter((u) => /^https?:\/\/[^/\s]+/i.test(u));

  try {
    const parsed = new URL(cleanCurrent);
    const host = parsed.hostname.toLowerCase();
    const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1';
    if (isLoopback && cleanLan.length > 0) {
      return cleanLan[0];
    }
    return cleanCurrent;
  } catch {
    return cleanLan[0] || cleanCurrent || 'https://kexo.trgvc.club';
  }
}

export interface QueuedRemoteCommand {
  seq: number;
  command: RemoteCommandType;
  arg: string;
  nonce: number;
  createdAt: number;
}

export type RelayEventListener = (event: {
  type: 'state' | 'command' | 'clients';
  data: unknown;
}) => void;

interface RemoteRelaySession {
  sessionId: string;
  updatedAt: number;
  hostLastSeenAt: number;
  snapshot: RemoteDeckStateSnapshot | null;
  nextSeq: number;
  commands: QueuedRemoteCommand[];
  phoneListeners: Set<RelayEventListener>;
  hostListeners: Set<RelayEventListener>;
}

const SESSION_TTL_MS = 60 * 60 * 1000;
const MAX_SESSIONS = 300;
const MAX_COMMANDS_PER_SESSION = 80;

export class RemoteRelayStore {
  private sessions = new Map<string, RemoteRelaySession>();

  private prune(now = Date.now()) {
    for (const [id, session] of this.sessions.entries()) {
      const hasListeners = session.phoneListeners.size > 0 || session.hostListeners.size > 0;
      if (!hasListeners && now - session.updatedAt > SESSION_TTL_MS) {
        this.sessions.delete(id);
      }
    }
  }

  private getOrCreate(sessionId: string, now = Date.now()): RemoteRelaySession {
    this.prune(now);
    let session = this.sessions.get(sessionId);
    if (!session) {
      if (this.sessions.size >= MAX_SESSIONS) {
        const oldest = this.sessions.keys().next().value;
        if (oldest) this.sessions.delete(oldest);
      }
      session = {
        sessionId,
        updatedAt: now,
        hostLastSeenAt: 0,
        snapshot: null,
        nextSeq: 1,
        commands: [],
        phoneListeners: new Set(),
        hostListeners: new Set(),
      };
      this.sessions.set(sessionId, session);
    }
    session.updatedAt = now;
    return session;
  }

  public updateHostState(
    sessionId: string,
    snapshot: RemoteDeckStateSnapshot,
    now = Date.now()
  ): { connectedPhones: number; updatedAt: number } {
    const session = this.getOrCreate(sessionId, now);
    session.snapshot = snapshot;
    session.hostLastSeenAt = now;
    session.updatedAt = now;
    for (const listener of session.phoneListeners) {
      try {
        listener({ type: 'state', data: { snapshot, hostLastSeenAt: now } });
      } catch {
        // ignore broken listener
      }
    }
    return {
      connectedPhones: session.phoneListeners.size,
      updatedAt: now,
    };
  }

  public getState(sessionId: string, now = Date.now()): {
    hostConnected: boolean;
    connectedPhones: number;
    snapshot: RemoteDeckStateSnapshot | null;
    lastCommandSeq: number;
  } {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return {
        hostConnected: false,
        connectedPhones: 0,
        snapshot: null,
        lastCommandSeq: 0,
      };
    }
    const hostConnected =
      session.hostListeners.size > 0 ||
      (session.hostLastSeenAt > 0 && now - session.hostLastSeenAt < 30_000);
    return {
      hostConnected,
      connectedPhones: session.phoneListeners.size,
      snapshot: session.snapshot,
      lastCommandSeq: session.nextSeq - 1,
    };
  }

  public pushCommand(
    sessionId: string,
    command: RemoteCommandType,
    arg = '',
    nonce = Date.now(),
    now = Date.now()
  ): QueuedRemoteCommand {
    const session = this.getOrCreate(sessionId, now);
    const entry: QueuedRemoteCommand = {
      seq: session.nextSeq++,
      command,
      arg: String(arg || '').slice(0, 128),
      nonce: Number.isFinite(nonce) && nonce > 0 ? Math.floor(nonce) : now,
      createdAt: now,
    };
    session.commands.push(entry);
    if (session.commands.length > MAX_COMMANDS_PER_SESSION) {
      session.commands = session.commands.slice(-MAX_COMMANDS_PER_SESSION);
    }
    for (const listener of session.hostListeners) {
      try {
        listener({ type: 'command', data: entry });
      } catch {
        // ignore broken listener
      }
    }
    return entry;
  }

  public getCommandsSince(sessionId: string, sinceSeq = 0): QueuedRemoteCommand[] {
    const session = this.sessions.get(sessionId);
    if (!session) return [];
    return session.commands.filter((c) => c.seq > sinceSeq);
  }

  public subscribe(
    sessionId: string,
    role: 'host' | 'phone',
    listener: RelayEventListener,
    now = Date.now()
  ): () => void {
    const session = this.getOrCreate(sessionId, now);
    if (role === 'host') {
      session.hostLastSeenAt = now;
      session.hostListeners.add(listener);
    } else {
      session.phoneListeners.add(listener);
    }
    this.broadcastClientsCount(session);

    return () => {
      if (role === 'host') {
        session.hostListeners.delete(listener);
      } else {
        session.phoneListeners.delete(listener);
      }
      session.updatedAt = Date.now();
      this.broadcastClientsCount(session);
    };
  }

  private broadcastClientsCount(session: RemoteRelaySession) {
    const payload = {
      connectedPhones: session.phoneListeners.size,
      hostConnected: session.hostListeners.size > 0 || session.hostLastSeenAt > 0,
    };
    for (const l of session.hostListeners) {
      try {
        l({ type: 'clients', data: payload });
      } catch {
        // ignore
      }
    }
    for (const l of session.phoneListeners) {
      try {
        l({ type: 'clients', data: payload });
      } catch {
        // ignore
      }
    }
  }
}
