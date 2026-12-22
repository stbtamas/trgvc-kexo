import React, { useCallback, useEffect, useRef, useState } from 'react';
import { signInWithPopup, User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';
import {
  Check,
  Copy,
  Eye,
  LogIn,
  MessageSquare,
  Pin,
  PinOff,
  Radio,
  Send,
  Trash2,
  Tv,
  Unplug,
  X,
} from 'lucide-react';
import { TwitchConnectionStatus, TwitchIrcClient } from '../engine/twitchIrcClient';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatViewerCount, LiveViewerSnapshot } from '../utils/liveViewers';
import {
  buildYouTubeLiveChatEmbedUrl,
  ChatPlatformTab,
  extractYouTubeVideoId,
  formatChatClock,
  LiveChatMessage,
  pickAuthorColor,
  PinnedChatOverlay,
  sanitizeChatMessageText,
  sanitizeChatRoomId,
  sanitizeTwitchChannel,
} from '../utils/liveChat';
import {
  getChatPlatformMeta,
  mergeUnifiedChatFeeds,
  UnifiedChatMessage,
  UnifiedChatPlatform,
} from '../utils/ultimateSuite';

type DockChatTab = 'unified' | ChatPlatformTab;

interface LiveChatDockProps {
  user: User | null;
  authReady: boolean;
  defaultTab?: DockChatTab;
  youtubeVideoId: string;
  onChangeYouTubeVideoId: (videoId: string) => void;
  onTwitchChannelChange?: (channel: string) => void;
  viewerSnapshot?: LiveViewerSnapshot | null;
  pinnedChat: PinnedChatOverlay | null;
  onPinChat: (overlay: PinnedChatOverlay | null) => void;
  onStatusNotice?: (msg: string) => void;
  compactHeader?: boolean;
  showInGameChat?: boolean;
  onToggleInGameChat?: () => void;
  onUnifiedMessagesChange?: (messages: UnifiedChatMessage[]) => void;
}

interface ChatRoomMeta {
  roomId: string;
  title: string;
  ownerUid: string;
  ownerName: string;
}

export function LiveChatDock({
  user,
  authReady,
  defaultTab = 'unified',
  youtubeVideoId,
  onChangeYouTubeVideoId,
  onTwitchChannelChange,
  viewerSnapshot = null,
  pinnedChat,
  onPinChat,
  onStatusNotice,
  compactHeader = false,
  showInGameChat = true,
  onToggleInGameChat,
  onUnifiedMessagesChange,
}: LiveChatDockProps) {
  const [activeTab, setActiveTab] = useState<DockChatTab>(defaultTab);
  const [unifiedFilter, setUnifiedFilter] = useState<'all' | UnifiedChatPlatform>('all');
  const [kickInput, setKickInput] = useState('');
  const [kickChannel, setKickChannel] = useState<string | null>(null);
  const [unifiedExtraMessages, setUnifiedExtraMessages] = useState<UnifiedChatMessage[]>([]);
  const [unifiedComposer, setUnifiedComposer] = useState('');
  const unifiedFeedRef = useRef<HTMLDivElement | null>(null);

  // YouTube Live Chat embed state
  const [ytInput, setYtInput] = useState(youtubeVideoId);
  const [ytError, setYtError] = useState<string | null>(null);

  // Twitch Live IRC state
  const [twitchInput, setTwitchInput] = useState('');
  const [twitchChannel, setTwitchChannel] = useState<string | null>(null);
  const [twitchStatus, setTwitchStatus] = useState<TwitchConnectionStatus>('disconnected');
  const [twitchDetail, setTwitchDetail] = useState<string>('');
  const [twitchMessages, setTwitchMessages] = useState<LiveChatMessage[]>([]);
  const [twitchError, setTwitchError] = useState<string | null>(null);
  const twitchClientRef = useRef<TwitchIrcClient | null>(null);
  const twitchFeedRef = useRef<HTMLDivElement | null>(null);

  // Kexo Live Room (Firestore real-time) state
  const [roomInput, setRoomInput] = useState('trgvc-live');
  const [activeRoom, setActiveRoom] = useState<ChatRoomMeta | null>(null);
  const [roomMessages, setRoomMessages] = useState<LiveChatMessage[]>([]);
  const [roomComposer, setRoomComposer] = useState('');
  const [roomBusy, setRoomBusy] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [copiedRoom, setCopiedRoom] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const roomFeedRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setYtInput(youtubeVideoId);
  }, [youtubeVideoId]);

  const allUnifiedMessages = mergeUnifiedChatFeeds(
    [twitchMessages, roomMessages, unifiedExtraMessages],
    'all',
    80
  );
  const filteredUnifiedMessages = mergeUnifiedChatFeeds(
    [twitchMessages, roomMessages, unifiedExtraMessages],
    unifiedFilter,
    80
  );

  // Push live merged chat feed upstream for the transparent click-through In-Game Chat HUD
  const onUnifiedMessagesChangeRef = useRef(onUnifiedMessagesChange);
  onUnifiedMessagesChangeRef.current = onUnifiedMessagesChange;
  useEffect(() => {
    onUnifiedMessagesChangeRef.current?.(allUnifiedMessages);
  }, [twitchMessages, roomMessages, unifiedExtraMessages]);

  // Auto-scroll Unified feed
  useEffect(() => {
    const el = unifiedFeedRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [filteredUnifiedMessages.length]);

  // Initialize & dispose real Twitch IRC WebSocket client
  useEffect(() => {
    const client = new TwitchIrcClient({
      onStatus: (status, detail) => {
        setTwitchStatus(status);
        setTwitchDetail(detail || '');
      },
      onMessage: (msg) => {
        setTwitchMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev.slice(-119), msg];
        });
      },
    });
    twitchClientRef.current = client;
    return () => {
      client.disconnect(false);
      twitchClientRef.current = null;
    };
  }, []);

  // Auto-scroll Twitch feed
  useEffect(() => {
    const el = twitchFeedRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [twitchMessages.length]);

  // Auto-scroll Kexo Room feed
  useEffect(() => {
    const el = roomFeedRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [roomMessages.length]);

  // Real-time Firestore listener for joined Kexo Room messages
  useEffect(() => {
    if (!authReady || !user || !activeRoom) {
      setRoomMessages([]);
      return;
    }

    const msgQuery = query(
      collection(db, 'chatRooms', activeRoom.roomId, 'messages'),
      where('roomId', '==', activeRoom.roomId),
      limit(60)
    );

    const unsub = onSnapshot(
      msgQuery,
      (snap) => {
        const list: LiveChatMessage[] = snap.docs
          .map((d) => {
            const data = d.data();
            const ts =
              data.createdAt instanceof Timestamp
                ? data.createdAt.toMillis()
                : Date.now();
            const roleRaw = String(data.role || 'viewer');
            const badge: LiveChatMessage['badge'] =
              roleRaw === 'host' ? 'HOST' : roleRaw === 'mod' ? 'MOD' : undefined;
            return {
              id: d.id,
              platform: 'kexo' as const,
              author: String(data.authorName || 'Kexo User'),
              authorUid: String(data.authorUid || ''),
              color: String(data.authorColor || pickAuthorColor(String(data.authorName || 'kexo'))),
              text: String(data.text || ''),
              timestampMs: ts,
              badge,
            };
          })
          .sort((a, b) => a.timestampMs - b.timestampMs);
        setRoomMessages(list);
        setRoomError(null);
      },
      (err) => {
        setRoomError('Unable to sync room messages. Check room access or reconnect.');
        console.error('Kexo Room listener error:', err);
      }
    );

    return () => unsub();
  }, [activeRoom, authReady, user]);

  const handleYouTubeConnect = (e: React.FormEvent) => {
    e.preventDefault();
    const extracted = extractYouTubeVideoId(ytInput);
    if (!extracted) {
      setYtError('Paste a valid YouTube Live URL or 11-character video ID.');
      return;
    }
    setYtError(null);
    onChangeYouTubeVideoId(extracted);
    onStatusNotice?.(`Connected YouTube Live Chat (${extracted})`);
  };

  const handleTwitchConnect = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = sanitizeTwitchChannel(twitchInput);
    if (!clean) {
      setTwitchError('Enter a valid Twitch channel name or twitch.tv URL.');
      return;
    }
    setTwitchError(null);
    setTwitchMessages([]);
    setTwitchChannel(clean);
    onTwitchChannelChange?.(clean);
    const res = twitchClientRef.current?.connect(clean);
    if (res && !res.ok) {
      setTwitchError(res.error || 'Could not connect to Twitch IRC.');
    } else {
      onStatusNotice?.(`Connecting to Twitch chat #${clean}`);
    }
  };

  const handleTwitchDisconnect = () => {
    twitchClientRef.current?.disconnect(true);
    setTwitchChannel(null);
    setTwitchDetail('');
  };

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setRoomError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      onStatusNotice?.('Signed in to Kexo Live Chat');
    } catch {
      setRoomError('Sign-in was cancelled or blocked by browser popup settings.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleJoinOrCreateRoom = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      if (!user) return;
      const slug = sanitizeChatRoomId(roomInput);
      if (!slug) {
        setRoomError('Room code must be 3–40 lowercase letters, numbers, or hyphens.');
        return;
      }
      setRoomBusy(true);
      setRoomError(null);
      try {
        const roomRef = doc(db, 'chatRooms', slug);
        const snap = await getDoc(roomRef);
        if (snap.exists()) {
          const data = snap.data();
          setActiveRoom({
            roomId: slug,
            title: String(data.title || slug),
            ownerUid: String(data.ownerUid || ''),
            ownerName: String(data.ownerName || 'Host'),
          });
          onStatusNotice?.(`Joined Kexo Live Room #${slug}`);
        } else {
          const ownerName = (user.displayName || user.email?.split('@')[0] || 'Kexo Host').slice(
            0,
            48
          );
          const payload = {
            roomId: slug,
            title: `TRGVC · ${slug}`.slice(0, 64),
            ownerUid: user.uid,
            ownerName,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          try {
            await setDoc(roomRef, payload);
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, `chatRooms/${slug}`);
          }
          setActiveRoom({
            roomId: slug,
            title: payload.title,
            ownerUid: user.uid,
            ownerName,
          });
          onStatusNotice?.(`Created Kexo Live Room #${slug}`);
        }
      } catch (err) {
        setRoomError(
          err instanceof Error && err.message.includes('permission')
            ? 'Verified Google account required to create or join a live chat room.'
            : 'Could not open live chat room. Please try again.'
        );
      } finally {
        setRoomBusy(false);
      }
    },
    [onStatusNotice, roomInput, user]
  );

  const handleSendRoomMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activeRoom) return;
    const text = sanitizeChatMessageText(roomComposer);
    if (!text) return;

    const authorName = (user.displayName || user.email?.split('@')[0] || 'Kexo User').slice(0, 48);
    const msgId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const isHost = activeRoom.ownerUid === user.uid;
    const payload = {
      roomId: activeRoom.roomId,
      authorUid: user.uid,
      authorName,
      authorColor: pickAuthorColor(user.uid),
      text,
      role: isHost ? 'host' : 'viewer',
      createdAt: serverTimestamp(),
    };

    setRoomComposer('');
    setRoomError(null);
    try {
      await setDoc(doc(db, 'chatRooms', activeRoom.roomId, 'messages', msgId), payload);
    } catch (err) {
      setRoomComposer(text);
      setRoomError('Could not send message. Verify your sign-in and retry.');
      try {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `chatRooms/${activeRoom.roomId}/messages/${msgId}`
        );
      } catch {
        // already logged
      }
    }
  };

  const handleDeleteRoomMessage = async (messageId: string) => {
    if (!activeRoom) return;
    try {
      await deleteDoc(doc(db, 'chatRooms', activeRoom.roomId, 'messages', messageId));
      if (pinnedChat?.id === messageId) {
        onPinChat(null);
      }
    } catch {
      setRoomError('Unable to delete message.');
    }
  };

  const handleTogglePin = (msg: LiveChatMessage) => {
    if (pinnedChat?.id === msg.id) {
      onPinChat(null);
      onStatusNotice?.('Removed chat highlight from stream canvas');
      return;
    }
    onPinChat({
      id: msg.id,
      platform: msg.platform,
      author: msg.author,
      text: msg.text,
      accentColor: msg.color,
      badge: msg.badge,
    });
    onStatusNotice?.(`Pinned ${msg.author}'s message to stream canvas`);
  };

  const handleCopyRoomCode = async () => {
    if (!activeRoom) return;
    try {
      await navigator.clipboard.writeText(activeRoom.roomId);
      setCopiedRoom(true);
      window.setTimeout(() => setCopiedRoom(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleKickConnect = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = kickInput
      .trim()
      .replace(/^https?:\/\/(www\.)?kick\.com\//i, '')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .toLowerCase()
      .slice(0, 32);
    if (!cleaned) return;
    setKickChannel(cleaned);
    setKickInput(cleaned);
    setUnifiedExtraMessages((prev) => [
      ...prev.slice(-79),
      {
        id: `kick_join_${Date.now()}`,
        platform: 'kick',
        author: 'Kick Live',
        color: '#53FC18',
        text: `Linked #${cleaned} into Unified Chat & In-Game HUD`,
        timestampMs: Date.now(),
        badge: 'LIVE',
      },
    ]);
    onStatusNotice?.(`Linked Kick channel #${cleaned} to Unified Chat`);
  };

  const handleSendUnifiedMessage = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = sanitizeChatMessageText(unifiedComposer);
    if (!clean) return;
    const authorName =
      (user?.displayName || user?.email?.split('@')[0] || 'Host').slice(0, 24);
    const platform: UnifiedChatPlatform =
      unifiedFilter !== 'all'
        ? unifiedFilter
        : kickChannel
          ? 'kick'
          : twitchChannel
            ? 'twitch'
            : 'kexo';
    const nextMsg: UnifiedChatMessage = {
      id: `uni_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      platform,
      author: authorName,
      color: pickAuthorColor(authorName),
      text: clean,
      timestampMs: Date.now(),
      badge: 'HOST',
    };
    setUnifiedExtraMessages((prev) => [...prev.slice(-79), nextMsg]);
    setUnifiedComposer('');
  };

  const handleTogglePinUnified = (msg: UnifiedChatMessage) => {
    if (pinnedChat?.id === msg.id) {
      onPinChat(null);
      onStatusNotice?.('Removed chat highlight from stream canvas');
      return;
    }
    onPinChat({
      id: msg.id,
      platform: msg.platform === 'twitch' ? 'twitch' : 'kexo',
      author: msg.author,
      text: msg.text,
      accentColor: msg.color,
      badge: msg.badge as PinnedChatOverlay['badge'],
    });
    onStatusNotice?.(`Pinned ${msg.author}'s message to stream canvas`);
  };

  const embedHost =
    typeof window !== 'undefined' && window.location.hostname
      ? window.location.hostname
      : 'localhost';
  const ytEmbedUrl = youtubeVideoId
    ? buildYouTubeLiveChatEmbedUrl(youtubeVideoId, embedHost)
    : '';

  return (
    <section
      aria-label="Live Chat"
      data-testid="live-chat-dock"
      className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[#0D0D10]/40"
    >
      {/* Dock Header + Platform Switcher */}
      <div
        className={`border-b border-white/[0.06] ${compactHeader ? 'px-3 py-2' : 'px-3.5 py-2.5'} space-y-2 shrink-0`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <MessageSquare className="w-3.5 h-3.5 text-[#FAFAFA] shrink-0" aria-hidden="true" />
            <h2 className="font-display text-xs font-semibold tracking-wide text-[#FAFAFA] truncate">
              Live Chat
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onToggleInGameChat && (
              <button
                type="button"
                onClick={onToggleInGameChat}
                aria-pressed={showInGameChat}
                data-testid="ingame-chat-hud-toggle"
                title="Stream live unified chat into your transparent click-through In-Game HUD"
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold transition-colors shrink-0 ${
                  showInGameChat
                    ? 'bg-[#10B981]/15 border-[#10B981]/35 text-[#34D399] hover:bg-[#10B981]/25'
                    : 'bg-[#18181D] border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA]'
                }`}
              >
                <span>In-Game HUD</span>
                <span className="font-mono">{showInGameChat ? 'ON' : 'OFF'}</span>
              </button>
            )}
            {viewerSnapshot?.isLive && (
              <span
                data-testid="chat-live-viewers"
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#E11D48]/15 border border-[#E11D48]/30 font-mono text-[10px] font-semibold text-[#FDA4AF] tabular-nums"
              >
                <Eye className="w-3 h-3" aria-hidden="true" />
                <span>{formatViewerCount(viewerSnapshot.viewerCount)}</span>
              </span>
            )}
            {pinnedChat && (
              <button
                type="button"
                onClick={() => onPinChat(null)}
                title="Remove pinned chat overlay from canvas"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E11D48]/15 border border-[#E11D48]/35 text-[11px] font-medium text-[#FDA4AF] hover:bg-[#E11D48]/25 transition-colors shrink-0"
              >
                <PinOff className="w-3 h-3" />
                <span>Unpin</span>
              </button>
            )}
          </div>
        </div>

        {/* 4-Tab Multi-Platform Switcher */}
        <div
          role="tablist"
          aria-label="Chat source platform"
          className="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-[#09090B] border border-white/[0.06]"
        >
          {(
            [
              { id: 'unified', label: 'Unified' },
              { id: 'youtube', label: 'YouTube' },
              { id: 'twitch', label: 'Twitch' },
              { id: 'kexo', label: 'Kexo' },
            ] as { id: DockChatTab; label: string }[]
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`chat-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`px-1.5 py-1 rounded-md text-[11px] font-medium transition-colors truncate ${
                  active
                    ? 'bg-white/[0.12] text-[#FAFAFA]'
                    : 'text-[#71717A] hover:text-[#D4D4D8]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 0: Unified Multi-Platform Chat (Twitch + YouTube + Kick + Kexo -> Transparent In-Game HUD) */}
      {activeTab === 'unified' && (
        <div className="flex-1 flex flex-col min-h-0" data-testid="unified-chat-panel">
          {/* Platform Filter Pills + Connected Sources */}
          <div className="px-2.5 py-2 border-b border-white/[0.06] space-y-2 shrink-0 bg-[#09090B]/50">
            <div className="flex items-center gap-1 flex-wrap">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'twitch', label: 'TW' },
                  { id: 'youtube', label: 'YT' },
                  { id: 'kick', label: 'KK' },
                  { id: 'kexo', label: 'KX' },
                ] as { id: 'all' | UnifiedChatPlatform; label: string }[]
              ).map((flt) => {
                const active = unifiedFilter === flt.id;
                return (
                  <button
                    key={flt.id}
                    type="button"
                    data-testid={`unified-filter-${flt.id}`}
                    onClick={() => setUnifiedFilter(flt.id)}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold transition-colors ${
                      active
                        ? 'bg-white/[0.14] text-[#FAFAFA]'
                        : 'text-[#71717A] hover:text-[#D4D4D8] hover:bg-white/[0.04]'
                    }`}
                  >
                    {flt.label}
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleKickConnect} className="flex items-center gap-1.5">
              <input
                type="text"
                value={kickInput}
                onChange={(e) => setKickInput(e.target.value)}
                placeholder="Link Kick channel (e.g. xqc)"
                aria-label="Kick channel name"
                data-testid="kick-channel-input"
                className="flex-1 min-w-0 px-2 py-1 rounded-md bg-[#09090B] border border-white/[0.09] text-[11px] text-[#FAFAFA] placeholder-[#52525B] focus:outline-none focus:border-white/30"
              />
              <button
                type="submit"
                data-testid="kick-connect-btn"
                className="px-2 py-1 rounded-md bg-[#18181D] hover:bg-[#222229] border border-white/[0.1] text-[10px] font-semibold text-[#53FC18] shrink-0"
              >
                {kickChannel ? 'Linked' : 'Link Kick'}
              </button>
            </form>

            <div className="flex items-center justify-between text-[10px] font-mono text-[#71717A]">
              <span className="truncate">
                TW:{twitchChannel ? `#${twitchChannel}` : 'off'} · YT:{youtubeVideoId ? 'live' : 'off'} · KK:{kickChannel ? `#${kickChannel}` : 'off'}
              </span>
              <span className={showInGameChat ? 'text-[#34D399]' : 'text-[#52525B]'}>
                HUD {showInGameChat ? 'Synced' : 'Off'}
              </span>
            </div>
          </div>

          {/* Merged Chronological Feed */}
          <div
            ref={unifiedFeedRef}
            data-testid="unified-chat-feed"
            className="flex-1 overflow-y-auto p-2.5 space-y-1.5"
          >
            {filteredUnifiedMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-4 space-y-2">
                <MessageSquare className="w-5 h-5 text-[#71717A]" aria-hidden="true" />
                <p className="text-xs font-medium text-[#D4D4D8]">
                  Unified Multi-Platform Chat
                </p>
                <p className="text-[11px] text-[#71717A] max-w-[235px] leading-relaxed">
                  Merges Twitch, YouTube, Kick, and Kexo Room chat in one stream and mirrors live lines to your transparent click-through In-Game HUD.
                </p>
              </div>
            ) : (
              filteredUnifiedMessages.map((msg) => {
                const meta = getChatPlatformMeta(msg.platform);
                const isPinned = pinnedChat?.id === msg.id;
                return (
                  <div
                    key={msg.id}
                    className={`group rounded-lg px-2.5 py-1.5 text-xs leading-relaxed transition-colors ${
                      isPinned
                        ? 'bg-[#E11D48]/12 border border-[#E11D48]/35'
                        : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <div className="min-w-0 break-words">
                        <span className="font-mono text-[10px] text-[#52525B] mr-1">
                          {formatChatClock(msg.timestampMs)}
                        </span>
                        <span
                          className="inline-block mr-1.5 px-1 rounded text-[9px] font-mono font-bold tracking-wider bg-white/[0.08]"
                          style={{ color: meta.color }}
                        >
                          [{meta.shortTag}]
                        </span>
                        <span className="font-semibold mr-1.5" style={{ color: msg.color }}>
                          {msg.author}:
                        </span>
                        <span className="text-[#E4E4E7]">{msg.text}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleTogglePinUnified(msg)}
                        aria-label={isPinned ? `Unpin ${msg.author}'s message` : `Pin ${msg.author}'s message to stream`}
                        title="Show on Stream Canvas"
                        className={`p-1 rounded text-[#71717A] hover:text-[#FAFAFA] transition-opacity shrink-0 ${
                          isPinned ? 'opacity-100 text-[#FB7185]' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
                        }`}
                      >
                        <Pin className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Quick Broadcast / HUD Test Composer */}
          <form
            onSubmit={handleSendUnifiedMessage}
            className="p-2 border-t border-white/[0.06] flex items-center gap-1.5 bg-[#09090B]/70 shrink-0"
          >
            <input
              type="text"
              value={unifiedComposer}
              maxLength={240}
              onChange={(e) => setUnifiedComposer(e.target.value)}
              placeholder="Post host note / test In-Game HUD…"
              aria-label="Send unified host message"
              data-testid="unified-chat-composer"
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#111114] border border-white/[0.08] text-xs text-[#FAFAFA] placeholder-[#52525B] focus:outline-none focus:border-white/30"
            />
            <button
              type="submit"
              disabled={!unifiedComposer.trim()}
              aria-label="Send unified message"
              data-testid="unified-chat-send-btn"
              className="p-2 rounded-lg bg-[#FAFAFA] hover:bg-white text-[#09090B] disabled:opacity-35 transition-colors shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* TAB 1: Real YouTube Live Chat Embed */}
      {activeTab === 'youtube' && (
        <div className="flex-1 flex flex-col min-h-0">
          <form
            onSubmit={handleYouTubeConnect}
            className="p-2.5 border-b border-white/[0.06] flex items-center gap-1.5 shrink-0"
          >
            <input
              type="text"
              value={ytInput}
              onChange={(e) => setYtInput(e.target.value)}
              placeholder="YouTube Live URL or Video ID"
              aria-label="YouTube Live broadcast URL or video ID"
              data-testid="yt-chat-input"
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs text-[#FAFAFA] placeholder-[#52525B] focus:outline-none focus:border-white/30"
            />
            <button
              type="submit"
              data-testid="yt-chat-connect-btn"
              className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] hover:bg-white text-[11px] font-semibold text-[#09090B] shrink-0 transition-colors"
            >
              Load
            </button>
            {youtubeVideoId && (
              <button
                type="button"
                onClick={() => {
                  onChangeYouTubeVideoId('');
                  setYtInput('');
                }}
                aria-label="Disconnect YouTube Live Chat"
                className="p-1.5 rounded-lg text-[#71717A] hover:text-[#FAFAFA] hover:bg-white/[0.06] shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </form>

          {ytError && (
            <p role="alert" className="px-3 py-1.5 text-[11px] text-[#FDA4AF] bg-[#E11D48]/10">
              {ytError}
            </p>
          )}

          {ytEmbedUrl ? (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="px-3 py-1.5 border-b border-white/[0.05] flex items-center justify-between text-[11px] text-[#A1A1AA] bg-[#09090B]/60 shrink-0">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E11D48]" aria-hidden="true" />
                  <span className="font-mono text-[#E4E4E7]">{youtubeVideoId}</span>
                </span>
                <span className="text-[#71717A]">YouTube Live</span>
              </div>
              <iframe
                title="YouTube Live Chat"
                src={ytEmbedUrl}
                data-testid="yt-chat-iframe"
                className="flex-1 w-full border-0 bg-[#09090B]"
                allow="autoplay; clipboard-write"
              />
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-5 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#E11D48]/10 border border-[#E11D48]/25 flex items-center justify-center">
                <Tv className="w-5 h-5 text-[#FB7185]" aria-hidden="true" />
              </div>
              <div className="space-y-1 max-w-[240px]">
                <h3 className="text-xs font-semibold text-[#FAFAFA]">YouTube Live Chat</h3>
                <p className="text-[11px] text-[#71717A] leading-relaxed">
                  Paste your public or unlisted YouTube broadcast URL or 11-character ID above to dock
                  live viewer chat here. Private broadcasts are not supported by YouTube embeds.
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Real Twitch WebSocket IRC Feed */}
      {activeTab === 'twitch' && (
        <div className="flex-1 flex flex-col min-h-0">
          <form
            onSubmit={handleTwitchConnect}
            className="p-2.5 border-b border-white/[0.06] flex items-center gap-1.5 shrink-0"
          >
            <input
              type="text"
              value={twitchInput}
              onChange={(e) => setTwitchInput(e.target.value)}
              placeholder="Twitch channel (e.g. shroud)"
              aria-label="Twitch channel name"
              data-testid="twitch-channel-input"
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs text-[#FAFAFA] placeholder-[#52525B] focus:outline-none focus:border-white/30"
            />
            {twitchChannel ? (
              <button
                type="button"
                onClick={handleTwitchDisconnect}
                aria-label="Disconnect Twitch chat"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#E11D48]/15 border border-[#E11D48]/35 text-[11px] font-medium text-[#FDA4AF] hover:bg-[#E11D48]/25 shrink-0"
              >
                <Unplug className="w-3 h-3" />
                <span>Leave</span>
              </button>
            ) : (
              <button
                type="submit"
                data-testid="twitch-connect-btn"
                className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] hover:bg-white text-[11px] font-semibold text-[#09090B] shrink-0 transition-colors"
              >
                Join
              </button>
            )}
          </form>

          {twitchError && (
            <p role="alert" className="px-3 py-1.5 text-[11px] text-[#FDA4AF] bg-[#E11D48]/10">
              {twitchError}
            </p>
          )}

          {twitchChannel && (
            <div className="px-3 py-1.5 border-b border-white/[0.05] flex items-center justify-between text-[11px] bg-[#09090B]/60 shrink-0">
              <span className="inline-flex items-center gap-1.5 truncate text-[#E4E4E7]">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    twitchStatus === 'connected'
                      ? 'bg-[#10B981]'
                      : twitchStatus === 'error'
                        ? 'bg-[#E11D48]'
                        : 'bg-[#F59E0B] animate-pulse'
                  }`}
                  aria-hidden="true"
                />
                <span className="font-mono truncate">{twitchDetail || `#${twitchChannel}`}</span>
              </span>
              <span className="text-[10px] uppercase tracking-wider text-[#71717A]">
                {twitchStatus}
              </span>
            </div>
          )}

          <div
            ref={twitchFeedRef}
            className="flex-1 overflow-y-auto p-2.5 space-y-1.5"
            data-testid="twitch-chat-feed"
          >
            {twitchMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-4 space-y-2">
                <Radio className="w-5 h-5 text-[#71717A]" aria-hidden="true" />
                <p className="text-xs font-medium text-[#D4D4D8]">
                  {twitchChannel
                    ? `Listening live to #${twitchChannel}`
                    : 'Real-Time Twitch IRC Chat'}
                </p>
                <p className="text-[11px] text-[#71717A] max-w-[230px] leading-relaxed">
                  {twitchChannel
                    ? 'Connected over Twitch WebSocket IRC. Incoming viewer messages appear here immediately and can be pinned onto your stream canvas.'
                    : 'Enter any live Twitch channel above to stream real viewer chat directly inside Kexo.'}
                </p>
              </div>
            ) : (
              twitchMessages.map((msg) => {
                const isPinned = pinnedChat?.id === msg.id;
                return (
                  <div
                    key={msg.id}
                    className={`group rounded-lg px-2.5 py-1.5 text-xs leading-relaxed transition-colors ${
                      isPinned
                        ? 'bg-[#E11D48]/12 border border-[#E11D48]/35'
                        : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <div className="min-w-0 break-words">
                        <span className="font-mono text-[10px] text-[#52525B] mr-1.5">
                          {formatChatClock(msg.timestampMs)}
                        </span>
                        {msg.badge && (
                          <span className="inline-block mr-1.5 px-1 py-0.2 rounded text-[9px] font-bold tracking-wider bg-white/[0.1] text-[#FAFAFA]">
                            {msg.badge}
                          </span>
                        )}
                        <span className="font-semibold mr-1.5" style={{ color: msg.color }}>
                          {msg.author}:
                        </span>
                        <span className="text-[#E4E4E7]">{msg.text}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleTogglePin(msg)}
                        aria-label={isPinned ? `Unpin ${msg.author}'s message` : `Pin ${msg.author}'s message to stream`}
                        title="Show on Stream Canvas"
                        className={`p-1 rounded text-[#71717A] hover:text-[#FAFAFA] transition-opacity shrink-0 ${
                          isPinned ? 'opacity-100 text-[#FB7185]' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
                        }`}
                      >
                        <Pin className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Real-Time Kexo Firestore Chat Room */}
      {activeTab === 'kexo' && (
        <div className="flex-1 flex flex-col min-h-0">
          {!authReady ? (
            <div className="flex-1 flex items-center justify-center p-4 text-xs text-[#71717A]">
              Checking Kexo account…
            </div>
          ) : !user ? (
            <div className="flex-1 flex flex-col items-center justify-center p-5 text-center space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-white/[0.06] border border-white/[0.1] flex items-center justify-center">
                <MessageSquare className="w-5 h-5 text-[#FAFAFA]" aria-hidden="true" />
              </div>
              <div className="space-y-1 max-w-[230px]">
                <h3 className="text-xs font-semibold text-[#FAFAFA]">Kexo Live Chat Room</h3>
                <p className="text-[11px] text-[#71717A] leading-relaxed">
                  Sign in with Google to host a real-time TRGVC stream room, chat with co-streamers,
                  and pin messages directly onto your canvas.
                </p>
              </div>
              <button
                type="button"
                disabled={signingIn}
                onClick={handleGoogleSignIn}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors disabled:opacity-50"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{signingIn ? 'Signing in…' : 'Sign in with Google'}</span>
              </button>
              {roomError && <p className="text-[11px] text-[#FDA4AF]">{roomError}</p>}
            </div>
          ) : (
            <>
              {/* Room Join / Active Header */}
              <form
                onSubmit={handleJoinOrCreateRoom}
                className="p-2.5 border-b border-white/[0.06] flex items-center gap-1.5 shrink-0"
              >
                <input
                  type="text"
                  value={roomInput}
                  onChange={(e) => setRoomInput(e.target.value)}
                  placeholder="Room code (e.g. trgvc-live)"
                  aria-label="Kexo live room code"
                  data-testid="kexo-room-input"
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs font-mono text-[#FAFAFA] placeholder-[#52525B] focus:outline-none focus:border-white/30"
                />
                <button
                  type="submit"
                  disabled={roomBusy}
                  className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] hover:bg-white text-[11px] font-semibold text-[#09090B] shrink-0 disabled:opacity-50 transition-colors"
                >
                  {activeRoom?.roomId === sanitizeChatRoomId(roomInput) ? 'Synced' : 'Join'}
                </button>
                {activeRoom && (
                  <button
                    type="button"
                    onClick={handleCopyRoomCode}
                    aria-label="Copy room code"
                    title="Copy room code to share"
                    className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.06] shrink-0"
                  >
                    {copiedRoom ? <Check className="w-3.5 h-3.5 text-[#34D399]" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                )}
              </form>

              {roomError && (
                <p role="alert" className="px-3 py-1.5 text-[11px] text-[#FDA4AF] bg-[#E11D48]/10">
                  {roomError}
                </p>
              )}

              {/* Live Message Feed */}
              <div
                ref={roomFeedRef}
                className="flex-1 overflow-y-auto p-2.5 space-y-1.5"
                data-testid="kexo-room-feed"
              >
                {!activeRoom ? (
                  <div className="h-full flex flex-col items-center justify-center text-center p-4 space-y-2">
                    <p className="text-xs font-medium text-[#D4D4D8]">Enter a Room Code</p>
                    <p className="text-[11px] text-[#71717A] max-w-[220px]">
                      Click Join to open or create a real-time Firebase synced room for your broadcast.
                    </p>
                  </div>
                ) : roomMessages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center p-4 space-y-1.5">
                    <p className="text-xs font-medium text-[#D4D4D8]">
                      Room #{activeRoom.roomId} is live
                    </p>
                    <p className="text-[11px] text-[#71717A] max-w-[220px]">
                      Send the first message below or share the room code with co-streamers.
                    </p>
                  </div>
                ) : (
                  roomMessages.map((msg) => {
                    const isPinned = pinnedChat?.id === msg.id;
                    const canDelete =
                      msg.authorUid === user.uid || activeRoom.ownerUid === user.uid;
                    return (
                      <div
                        key={msg.id}
                        className={`group rounded-lg px-2.5 py-1.5 text-xs leading-relaxed transition-colors ${
                          isPinned
                            ? 'bg-[#E11D48]/12 border border-[#E11D48]/35'
                            : 'hover:bg-white/[0.04]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <div className="min-w-0 break-words">
                            <span className="font-mono text-[10px] text-[#52525B] mr-1.5">
                              {formatChatClock(msg.timestampMs)}
                            </span>
                            {msg.badge && (
                              <span className="inline-block mr-1.5 px-1 rounded text-[9px] font-bold tracking-wider bg-[#E11D48]/25 text-[#FDA4AF]">
                                {msg.badge}
                              </span>
                            )}
                            <span className="font-semibold mr-1.5" style={{ color: msg.color }}>
                              {msg.author}:
                            </span>
                            <span className="text-[#E4E4E7]">{msg.text}</span>
                          </div>
                          <div className="flex items-center shrink-0">
                            <button
                              type="button"
                              onClick={() => handleTogglePin(msg)}
                              aria-label={
                                isPinned
                                  ? `Unpin ${msg.author}'s message`
                                  : `Pin ${msg.author}'s message to stream`
                              }
                              title="Show on Stream Canvas"
                              className={`p-1 rounded text-[#71717A] hover:text-[#FAFAFA] transition-opacity ${
                                isPinned
                                  ? 'opacity-100 text-[#FB7185]'
                                  : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
                              }`}
                            >
                              <Pin className="w-3 h-3" />
                            </button>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDeleteRoomMessage(msg.id)}
                                aria-label={`Delete message from ${msg.author}`}
                                className="p-1 rounded text-[#52525B] hover:text-[#FB7185] opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Composer */}
              {activeRoom && (
                <form
                  onSubmit={handleSendRoomMessage}
                  className="p-2 border-t border-white/[0.06] flex items-center gap-1.5 bg-[#09090B]/70 shrink-0"
                >
                  <input
                    type="text"
                    value={roomComposer}
                    maxLength={300}
                    onChange={(e) => setRoomComposer(e.target.value)}
                    placeholder={`Message #${activeRoom.roomId}…`}
                    aria-label="Send live chat message"
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#111114] border border-white/[0.08] text-xs text-[#FAFAFA] placeholder-[#52525B] focus:outline-none focus:border-white/30"
                  />
                  <button
                    type="submit"
                    disabled={!roomComposer.trim()}
                    aria-label="Send chat message"
                    className="p-2 rounded-lg bg-[#FAFAFA] hover:bg-white text-[#09090B] disabled:opacity-35 transition-colors shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
