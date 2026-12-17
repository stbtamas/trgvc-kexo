/**
 * Pure Kexo Friends & Squad validation helpers synchronized verbatim with
 * firebase-blueprint.json and firestore.rules constraints.
 */

export const KEXO_TAG_PATTERN = /^[a-zA-Z0-9_]{2,20}#[0-9]{4}$/;
export const VALID_ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
export const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

export const MAX_DISPLAY_NAME_LEN = 48;
export const MAX_BIO_LEN = 160;
export const MAX_GAME_LEN = 80;
export const MAX_PLATFORM_LEN = 32;

export type PresenceStatus = 'online' | 'gaming' | 'recording' | 'live' | 'offline';
export type SquadInviteMode = 'co-stream' | 'gameplay-squad' | 'watch-party';

export interface GamerProfileDoc {
  uid: string;
  kexoTag: string;
  displayName: string;
  avatarColor: string;
  status: PresenceStatus;
  currentGame: string;
  streamPlatform: string;
  bio: string;
}

export interface FriendLinkDoc {
  ownerUid: string;
  friendUid: string;
  friendTag: string;
  friendName: string;
  requestId: string;
}

export interface FriendRequestDoc {
  id: string;
  fromUid: string;
  toUid: string;
  fromTag: string;
  fromName: string;
  toTag: string;
  toName: string;
  status: 'pending' | 'accepted' | 'declined';
}

export interface SquadInviteDoc {
  id: string;
  fromUid: string;
  toUid: string;
  fromTag: string;
  fromName: string;
  gameName: string;
  mode: SquadInviteMode;
  status: 'pending' | 'accepted' | 'declined';
}

/**
 * Generates a deterministic, blueprint-compliant Kexo Tag (e.g. Alex#4821)
 * from a display name and UID.
 */
export function generateKexoTag(displayName: string, uid: string): string {
  const cleaned = displayName
    .replace(/[^a-zA-Z0-9_]/g, '')
    .slice(0, 14);
  const base = cleaned.length >= 2 ? cleaned : 'Player';
  let hash = 0;
  for (let i = 0; i < uid.length; i++) {
    hash = (hash * 31 + uid.charCodeAt(i)) % 10000;
  }
  const suffix = String(Math.abs(hash)).padStart(4, '0');
  return `${base}#${suffix}`;
}

/**
 * Normalizes a Kexo Tag into a Firestore-safe document ID for /tagDirectory/{tagKey}.
 */
export function kexoTagToDirectoryKey(tag: string): string | null {
  const trimmed = tag.trim();
  if (!KEXO_TAG_PATTERN.test(trimmed)) return null;
  return trimmed.toLowerCase().replace('#', '_');
}

export function sanitizeProfileInput(input: {
  displayName: string;
  bio: string;
  currentGame: string;
  streamPlatform: string;
  avatarColor: string;
}): {
  displayName: string;
  bio: string;
  currentGame: string;
  streamPlatform: string;
  avatarColor: string;
} {
  const displayName = input.displayName.trim().slice(0, MAX_DISPLAY_NAME_LEN) || 'Kexo Player';
  const bio = input.bio.trim().slice(0, MAX_BIO_LEN);
  const currentGame = input.currentGame.trim().slice(0, MAX_GAME_LEN);
  const streamPlatform = input.streamPlatform.trim().slice(0, MAX_PLATFORM_LEN);
  const avatarColor = HEX_COLOR_PATTERN.test(input.avatarColor) ? input.avatarColor : '#E11D48';
  return { displayName, bio, currentGame, streamPlatform, avatarColor };
}

export function buildDeterministicPairId(uidA: string, uidB: string): string {
  const cleanA = uidA.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  const cleanB = uidB.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  const [first, second] = [cleanA, cleanB].sort();
  return `req_${first}_${second}`.slice(0, 128);
}
