import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Film,
  Flame,
  Gamepad2,
  LogIn,
  LogOut,
  Radio,
  Send,
  Share2,
  Shield,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { signInWithPopup, signOut, User } from 'firebase/auth';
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
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  buildDeterministicPairId,
  FriendLinkDoc,
  FriendRequestDoc,
  GamerProfileDoc,
  generateKexoTag,
  kexoTagToDirectoryKey,
  PresenceStatus,
  sanitizeProfileInput,
  SquadInviteDoc,
  SquadInviteMode,
} from '../utils/friendsLogic';
import { SquadClipDoc } from '../types/studio';
import { formatTimecode } from '../utils/studioLogic';

interface FriendsViewProps {
  user: User | null;
  authReady: boolean;
  activeGameName: string;
  isRecording: boolean;
  isLive: boolean;
  livePlatformName: string;
  onStatusNotice: (msg: string) => void;
}

const AVATAR_SWATCHES = ['#E11D48', '#2563EB', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899'];

const STATUS_LABELS: Record<PresenceStatus, string> = {
  online: 'Online',
  gaming: 'In Game',
  recording: 'Recording',
  live: 'Live Streaming',
  offline: 'Offline',
};

export function FriendsView({
  user,
  authReady,
  activeGameName,
  isRecording,
  isLive,
  livePlatformName,
  onStatusNotice,
}: FriendsViewProps) {
  const [profile, setProfile] = useState<GamerProfileDoc | null>(null);
  const [profileReady, setProfileReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Editable profile fields
  const [editName, setEditName] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editColor, setEditColor] = useState('#E11D48');
  const [editStatus, setEditStatus] = useState<PresenceStatus>('online');
  const [savingProfile, setSavingProfile] = useState(false);
  const [copiedTag, setCopiedTag] = useState(false);

  // Add friend form
  const [searchTag, setSearchTag] = useState('');
  const [addFeedback, setAddFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [sendingReq, setSendingReq] = useState(false);

  // Real-time social data
  const [friends, setFriends] = useState<FriendLinkDoc[]>([]);
  const [friendProfiles, setFriendProfiles] = useState<Record<string, GamerProfileDoc>>({});
  const [incomingRequests, setIncomingRequests] = useState<FriendRequestDoc[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequestDoc[]>([]);
  const [incomingInvites, setIncomingInvites] = useState<SquadInviteDoc[]>([]);
  const [inviteMode, setInviteMode] = useState<SquadInviteMode>('co-stream');
  const [squadClips, setSquadClips] = useState<SquadClipDoc[]>([]);
  const [clipGameFilter, setClipGameFilter] = useState<string>('all');
  const [hypedClipIds, setHypedClipIds] = useState<Record<string, boolean>>({});

  // Auto-provision or load user account + PII-free gamer profile
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setProfile(null);
      setProfileReady(false);
      setFriends([]);
      setIncomingRequests([]);
      setOutgoingRequests([]);
      setIncomingInvites([]);
      setSquadClips([]);
      return;
    }

    let cancelled = false;
    const ensureProfile = async () => {
      const profileRef = doc(db, 'profiles', user.uid);
      const userRef = doc(db, 'users', user.uid);
      try {
        const snap = await getDoc(profileRef);
        if (cancelled) return;
        if (snap.exists()) {
          const data = snap.data() as GamerProfileDoc;
          setProfile(data);
          setEditName(data.displayName);
          setEditBio(data.bio);
          setEditColor(data.avatarColor);
          setEditStatus(data.status);
          setProfileReady(true);
          return;
        }

        // First-time sign-in: provision /users/{uid}, /profiles/{uid}, and /tagDirectory/{tagKey} atomically
        const displayName = (user.displayName || user.email?.split('@')[0] || 'KexoPlayer')
          .trim()
          .slice(0, 48);
        const kexoTag = generateKexoTag(displayName, user.uid);
        const tagKey = kexoTagToDirectoryKey(kexoTag)!;
        const sanitized = sanitizeProfileInput({
          displayName,
          bio: 'Recording & streaming with Kexo',
          currentGame: activeGameName || 'Cyberpunk 2077',
          streamPlatform: '',
          avatarColor: '#E11D48',
        });

        const batch = writeBatch(db);
        batch.set(userRef, {
          uid: user.uid,
          email: user.email || '',
          kexoTag,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(profileRef, {
          uid: user.uid,
          kexoTag,
          displayName: sanitized.displayName,
          avatarColor: sanitized.avatarColor,
          status: 'online',
          currentGame: sanitized.currentGame,
          streamPlatform: '',
          bio: sanitized.bio,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'tagDirectory', tagKey), {
          uid: user.uid,
          kexoTag,
          displayName: sanitized.displayName,
          createdAt: serverTimestamp(),
        });
        await batch.commit();

        if (cancelled) return;
        const created: GamerProfileDoc = {
          uid: user.uid,
          kexoTag,
          displayName: sanitized.displayName,
          avatarColor: sanitized.avatarColor,
          status: 'online',
          currentGame: sanitized.currentGame,
          streamPlatform: '',
          bio: sanitized.bio,
        };
        setProfile(created);
        setEditName(created.displayName);
        setEditBio(created.bio);
        setEditColor(created.avatarColor);
        setEditStatus(created.status);
        setProfileReady(true);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `profiles/${user.uid}`);
      }
    };

    ensureProfile();
    return () => {
      cancelled = true;
    };
  }, [activeGameName, authReady, user]);

  // Real-time listeners for Friends, Incoming/Outgoing Requests, and Squad Invites
  useEffect(() => {
    if (!authReady || !user || !profileReady) return;

    const friendsQuery = query(
      collection(db, 'users', user.uid, 'friends'),
      where('ownerUid', '==', user.uid),
      limit(50)
    );
    const unsubFriends = onSnapshot(
      friendsQuery,
      (snap) => {
        const list: FriendLinkDoc[] = snap.docs.map((d) => d.data() as FriendLinkDoc);
        setFriends(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, `users/${user.uid}/friends`);
      }
    );

    const incomingReqQuery = query(
      collection(db, 'friendRequests'),
      where('toUid', '==', user.uid),
      limit(30)
    );
    const unsubIncomingReq = onSnapshot(
      incomingReqQuery,
      (snap) => {
        const list: FriendRequestDoc[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<FriendRequestDoc, 'id'>) }))
          .filter((r) => r.status === 'pending');
        setIncomingRequests(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'friendRequests');
      }
    );

    const outgoingReqQuery = query(
      collection(db, 'friendRequests'),
      where('fromUid', '==', user.uid),
      limit(30)
    );
    const unsubOutgoingReq = onSnapshot(
      outgoingReqQuery,
      (snap) => {
        const list: FriendRequestDoc[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<FriendRequestDoc, 'id'>) }))
          .filter((r) => r.status === 'pending');
        setOutgoingRequests(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'friendRequests');
      }
    );

    const invitesQuery = query(
      collection(db, 'squadInvites'),
      where('toUid', '==', user.uid),
      limit(20)
    );
    const unsubInvites = onSnapshot(
      invitesQuery,
      (snap) => {
        const list: SquadInviteDoc[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<SquadInviteDoc, 'id'>) }))
          .filter((inv) => inv.status === 'pending');
        setIncomingInvites(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'squadInvites');
      }
    );

    const squadClipsQuery = query(
      collection(db, 'squadClips'),
      where('visibility', '==', 'squad'),
      limit(24)
    );
    const unsubSquadClips = onSnapshot(
      squadClipsQuery,
      (snap) => {
        const list: SquadClipDoc[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<SquadClipDoc, 'id'>) }))
          .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
        setSquadClips(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'squadClips');
      }
    );

    return () => {
      unsubFriends();
      unsubIncomingReq();
      unsubOutgoingReq();
      unsubInvites();
      unsubSquadClips();
    };
  }, [authReady, profileReady, user]);

  // Fetch public PII-free profiles for each accepted friend
  useEffect(() => {
    if (!user || friends.length === 0) return;
    let cancelled = false;
    const loadProfiles = async () => {
      const next: Record<string, GamerProfileDoc> = {};
      await Promise.all(
        friends.map(async (f) => {
          try {
            const snap = await getDoc(doc(db, 'profiles', f.friendUid));
            if (snap.exists()) {
              next[f.friendUid] = snap.data() as GamerProfileDoc;
            }
          } catch {
            // ignore transient single-profile fetch error
          }
        })
      );
      if (!cancelled) setFriendProfiles(next);
    };
    loadProfiles();
    return () => {
      cancelled = true;
    };
  }, [friends, user]);

  // Automatically sync live / recording status to gamer profile when broadcasting or recording
  useEffect(() => {
    if (!user || !profileReady || !profile) return;
    const autoStatus: PresenceStatus = isLive
      ? 'live'
      : isRecording
        ? 'recording'
        : editStatus;
    const platform = isLive ? livePlatformName.slice(0, 32) : '';
    if (
      autoStatus === profile.status &&
      platform === profile.streamPlatform &&
      activeGameName.slice(0, 80) === profile.currentGame
    ) {
      return;
    }

    updateDoc(doc(db, 'profiles', user.uid), {
      status: autoStatus,
      currentGame: activeGameName.trim().slice(0, 80),
      streamPlatform: platform,
      updatedAt: serverTimestamp(),
    })
      .then(() => {
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                status: autoStatus,
                currentGame: activeGameName.trim().slice(0, 80),
                streamPlatform: platform,
              }
            : prev
        );
      })
      .catch(() => {
        // non-blocking background presence sync
      });
  }, [activeGameName, editStatus, isLive, isRecording, livePlatformName, profile, profileReady, user]);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      onStatusNotice('Signed in to Kexo Friends');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Sign-in popup was cancelled or blocked by the browser.';
      setAuthError(msg);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      onStatusNotice('Signed out of Kexo Friends');
    } catch {
      // ignore
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile) return;
    setSavingProfile(true);
    const sanitized = sanitizeProfileInput({
      displayName: editName,
      bio: editBio,
      currentGame: activeGameName || profile.currentGame,
      streamPlatform: isLive ? livePlatformName : '',
      avatarColor: editColor,
    });
    try {
      await updateDoc(doc(db, 'profiles', user.uid), {
        displayName: sanitized.displayName,
        avatarColor: sanitized.avatarColor,
        status: editStatus,
        currentGame: sanitized.currentGame,
        streamPlatform: sanitized.streamPlatform,
        bio: sanitized.bio,
        updatedAt: serverTimestamp(),
      });

      const tagKey = kexoTagToDirectoryKey(profile.kexoTag);
      if (tagKey && sanitized.displayName !== profile.displayName) {
        await updateDoc(doc(db, 'tagDirectory', tagKey), {
          displayName: sanitized.displayName,
        });
      }

      setProfile({
        ...profile,
        displayName: sanitized.displayName,
        avatarColor: sanitized.avatarColor,
        status: editStatus,
        currentGame: sanitized.currentGame,
        streamPlatform: sanitized.streamPlatform,
        bio: sanitized.bio,
      });
      onStatusNotice('Kexo profile updated');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `profiles/${user.uid}`);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSendFriendRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile) return;
    setAddFeedback(null);

    const tagKey = kexoTagToDirectoryKey(searchTag);
    if (!tagKey) {
      setAddFeedback({
        kind: 'err',
        text: 'Enter a valid Kexo Tag like Alex#4821.',
      });
      return;
    }

    setSendingReq(true);
    try {
      const dirSnap = await getDoc(doc(db, 'tagDirectory', tagKey));
      if (!dirSnap.exists()) {
        setAddFeedback({ kind: 'err', text: `No Kexo player found with tag ${searchTag.trim()}.` });
        return;
      }

      const target = dirSnap.data() as { uid: string; kexoTag: string; displayName: string };
      if (target.uid === user.uid) {
        setAddFeedback({ kind: 'err', text: 'You cannot send a friend request to yourself.' });
        return;
      }
      if (friends.some((f) => f.friendUid === target.uid)) {
        setAddFeedback({ kind: 'err', text: `${target.displayName} is already on your friends list.` });
        return;
      }

      const reqId = buildDeterministicPairId(user.uid, target.uid);
      await setDoc(doc(db, 'friendRequests', reqId), {
        fromUid: user.uid,
        toUid: target.uid,
        fromTag: profile.kexoTag,
        fromName: profile.displayName,
        toTag: target.kexoTag,
        toName: target.displayName,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setSearchTag('');
      setAddFeedback({ kind: 'ok', text: `Friend request sent to ${target.kexoTag}.` });
      onStatusNotice(`Sent friend request to ${target.kexoTag}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'friendRequests');
    } finally {
      setSendingReq(false);
    }
  };

  const handleAcceptRequest = async (req: FriendRequestDoc) => {
    if (!user || !profile) return;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'friendRequests', req.id), {
        status: 'accepted',
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'users', user.uid, 'friends', req.fromUid), {
        ownerUid: user.uid,
        friendUid: req.fromUid,
        friendTag: req.fromTag,
        friendName: req.fromName,
        requestId: req.id,
        addedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'users', req.fromUid, 'friends', user.uid), {
        ownerUid: req.fromUid,
        friendUid: user.uid,
        friendTag: profile.kexoTag,
        friendName: profile.displayName,
        requestId: req.id,
        addedAt: serverTimestamp(),
      });
      await batch.commit();
      onStatusNotice(`${req.fromName} added to your Kexo Friends`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `friendRequests/${req.id}`);
    }
  };

  const handleDeclineRequest = async (req: FriendRequestDoc) => {
    try {
      await updateDoc(doc(db, 'friendRequests', req.id), {
        status: 'declined',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `friendRequests/${req.id}`);
    }
  };

  const handleCancelOutgoing = async (reqId: string) => {
    try {
      await deleteDoc(doc(db, 'friendRequests', reqId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `friendRequests/${reqId}`);
    }
  };

  const handleRemoveFriend = async (friend: FriendLinkDoc) => {
    if (!user) return;
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'users', user.uid, 'friends', friend.friendUid));
      batch.delete(doc(db, 'users', friend.friendUid, 'friends', user.uid));
      await batch.commit();
      onStatusNotice(`Removed ${friend.friendName} from friends`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/friends/${friend.friendUid}`);
    }
  };

  const handleSendSquadInvite = async (friend: FriendLinkDoc) => {
    if (!user || !profile) return;
    const inviteId = `inv_${Date.now().toString(36)}_${friend.friendUid.slice(0, 8)}`;
    try {
      await setDoc(doc(db, 'squadInvites', inviteId), {
        fromUid: user.uid,
        toUid: friend.friendUid,
        fromTag: profile.kexoTag,
        fromName: profile.displayName,
        gameName: (activeGameName || profile.currentGame || 'Gameplay Session').slice(0, 80),
        mode: inviteMode,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      onStatusNotice(`Sent ${inviteMode} invite to ${friend.friendName}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `squadInvites/${inviteId}`);
    }
  };

  const handleRespondInvite = async (invite: SquadInviteDoc, status: 'accepted' | 'declined') => {
    try {
      await updateDoc(doc(db, 'squadInvites', invite.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      onStatusNotice(
        status === 'accepted'
          ? `Joined ${invite.fromName}'s ${invite.mode} for ${invite.gameName}`
          : `Declined invite from ${invite.fromName}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `squadInvites/${invite.id}`);
    }
  };

  const handleCopyTag = async () => {
    if (!profile) return;
    try {
      await navigator.clipboard.writeText(profile.kexoTag);
      setCopiedTag(true);
      window.setTimeout(() => setCopiedTag(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleHypeClip = async (clip: SquadClipDoc) => {
    if (!user || hypedClipIds[clip.id]) return;
    setHypedClipIds((prev) => ({ ...prev, [clip.id]: true }));
    try {
      await updateDoc(doc(db, 'squadClips', clip.id), {
        likesCount: (clip.likesCount || 0) + 1,
        updatedAt: serverTimestamp(),
      });
      onStatusNotice(`Hyped "${clip.title}"!`);
    } catch (err) {
      setHypedClipIds((prev) => ({ ...prev, [clip.id]: false }));
      handleFirestoreError(err, OperationType.UPDATE, `squadClips/${clip.id}`);
    }
  };

  const handleDeleteSquadClip = async (clip: SquadClipDoc) => {
    if (!user || clip.authorUid !== user.uid) return;
    try {
      await deleteDoc(doc(db, 'squadClips', clip.id));
      onStatusNotice(`Removed "${clip.title}" from Squad Clip Vault`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `squadClips/${clip.id}`);
    }
  };

  const handleCopyClipSummary = async (clip: SquadClipDoc) => {
    const summary = `[Kexo Clip] ${clip.title} (${clip.gameName} · ${formatTimecode(
      clip.durationSec
    )} · ${clip.aspect}) by ${clip.authorName} (${clip.authorTag})${
      clip.shareUrl ? ` — ${clip.shareUrl}` : ''
    }`;
    try {
      await navigator.clipboard.writeText(summary);
      onStatusNotice('Copied clip summary to clipboard');
    } catch {
      onStatusNotice(summary);
    }
  };

  const clipGames = useMemo(() => {
    const set = new Set<string>();
    for (const c of squadClips) {
      if (c.gameName) set.add(c.gameName);
    }
    return Array.from(set).sort();
  }, [squadClips]);

  const filteredSquadClips = useMemo(() => {
    if (clipGameFilter === 'all') return squadClips;
    return squadClips.filter((c) => c.gameName === clipGameFilter);
  }, [clipGameFilter, squadClips]);

  return (
    <main className="flex-1 overflow-y-auto bg-[#09090B]">
      <div className="max-w-6xl mx-auto px-5 md:px-8 py-8 space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.06] pb-6">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#FAFAFA]">
              Kexo Friends &amp; Squad
            </h1>
            <p className="text-sm text-[#A1A1AA] mt-1">
              Connect with teammates via private Kexo Tags, see live game and stream status, and launch co-stream squad invites.
            </p>
          </div>
          {user && (
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#16161B] hover:bg-[#1E1E24] border border-white/[0.08] text-xs font-medium text-[#D4D4D8] hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          )}
        </div>

        {/* Auth Gate */}
        {!authReady ? (
          <div className="rounded-2xl kexo-panel p-12 text-center text-xs text-[#A1A1AA]">
            Connecting to Kexo Friends network...
          </div>
        ) : !user ? (
          <section
            data-testid="friends-signin-card"
            className="max-w-xl mx-auto rounded-2xl kexo-panel p-8 space-y-6 text-center"
          >
            <div className="w-12 h-12 rounded-2xl bg-white/[0.06] border border-white/[0.1] flex items-center justify-center mx-auto">
              <Users className="w-6 h-6 text-[#FAFAFA]" />
            </div>

            <div className="space-y-2">
              <h2 className="font-display text-xl font-bold text-[#FAFAFA]">
                Sign in to unlock Kexo Friends
              </h2>
              <p className="text-xs text-[#A1A1AA] leading-relaxed max-w-md mx-auto">
                Claim your unique Kexo Tag (e.g. <span className="font-mono text-[#E4E4E7]">Player#4821</span>), add friends safely without exposing your email, share live recording/stream presence, and send co-stream squad invites.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left">
              <div className="rounded-xl bg-[#0D0D10] border border-white/[0.06] p-3">
                <Shield className="w-4 h-4 text-[#34D399] mb-1.5" />
                <div className="text-xs font-semibold text-[#FAFAFA]">Email Isolated</div>
                <p className="text-[11px] text-[#71717A] mt-0.5">
                  Friends only see your Kexo Tag and game status.
                </p>
              </div>
              <div className="rounded-xl bg-[#0D0D10] border border-white/[0.06] p-3">
                <Radio className="w-4 h-4 text-[#FB7185] mb-1.5" />
                <div className="text-xs font-semibold text-[#FAFAFA]">Live Presence</div>
                <p className="text-[11px] text-[#71717A] mt-0.5">
                  Auto-updates when you start recording or go live.
                </p>
              </div>
              <div className="rounded-xl bg-[#0D0D10] border border-white/[0.06] p-3">
                <Gamepad2 className="w-4 h-4 text-[#FAFAFA] mb-1.5" />
                <div className="text-xs font-semibold text-[#FAFAFA]">Squad Invites</div>
                <p className="text-[11px] text-[#71717A] mt-0.5">
                  Direct co-stream and gameplay invites for friends only.
                </p>
              </div>
            </div>

            {authError && <p className="text-xs text-[#FB7185]">{authError}</p>}

            <button
              type="button"
              data-testid="google-signin-btn"
              disabled={authBusy}
              onClick={handleGoogleSignIn}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#FAFAFA] hover:bg-white disabled:opacity-50 text-xs font-semibold text-[#09090B] transition-colors"
            >
              <LogIn className="w-4 h-4" />
              <span>{authBusy ? 'Signing in...' : 'Continue with Google'}</span>
            </button>
          </section>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Column: My Gamer Profile + Add Friend */}
            <div className="lg:col-span-5 space-y-5">
              {/* My Profile Card */}
              <section className="rounded-2xl kexo-panel p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-11 h-11 rounded-xl flex items-center justify-center text-sm font-bold text-white shrink-0"
                      style={{ backgroundColor: profile?.avatarColor || '#E11D48' }}
                    >
                      {(profile?.displayName || 'K').slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="font-display text-sm font-semibold text-[#FAFAFA] truncate">
                        {profile?.displayName || 'Loading...'}
                      </div>
                      <div className="font-mono text-xs text-[#A1A1AA]">
                        {profile?.kexoTag || '...'}
                      </div>
                    </div>
                  </div>

                  {profile && (
                    <button
                      type="button"
                      onClick={handleCopyTag}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.08] text-xs font-medium text-[#FAFAFA] shrink-0"
                    >
                      {copiedTag ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#34D399]" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Tag</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                <form onSubmit={handleSaveProfile} className="space-y-3 pt-2 border-t border-white/[0.06]">
                  <div>
                    <label htmlFor="profile-display-name" className="block text-xs text-[#A1A1AA] mb-1">
                      Display Name
                    </label>
                    <input
                      id="profile-display-name"
                      type="text"
                      maxLength={48}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
                    />
                  </div>

                  <div>
                    <label htmlFor="profile-status" className="block text-xs text-[#A1A1AA] mb-1">
                      Presence Status
                    </label>
                    <select
                      id="profile-status"
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value as PresenceStatus)}
                      className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
                    >
                      <option value="online">Online</option>
                      <option value="gaming">In Game ({activeGameName || 'Active'})</option>
                      <option value="recording">Recording Session</option>
                      <option value="live">Live Streaming</option>
                      <option value="offline">Appear Offline</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="profile-bio" className="block text-xs text-[#A1A1AA] mb-1">
                      Bio / Squad Note
                    </label>
                    <input
                      id="profile-bio"
                      type="text"
                      maxLength={160}
                      value={editBio}
                      onChange={(e) => setEditBio(e.target.value)}
                      placeholder="Looking for ranked duo or co-stream..."
                      className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      {AVATAR_SWATCHES.map((swatch) => (
                        <button
                          key={swatch}
                          type="button"
                          onClick={() => setEditColor(swatch)}
                          aria-label={`Select avatar color ${swatch}`}
                          className={`w-5 h-5 rounded-full transition-transform ${
                            editColor === swatch ? 'ring-2 ring-white scale-110' : 'opacity-70 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: swatch }}
                        />
                      ))}
                    </div>
                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="px-3.5 py-1.5 rounded-lg bg-[#FAFAFA] hover:bg-white disabled:opacity-50 text-xs font-semibold text-[#09090B]"
                    >
                      {savingProfile ? 'Saving...' : 'Save Profile'}
                    </button>
                  </div>
                </form>
              </section>

              {/* Add Friend by Kexo Tag */}
              <section className="rounded-2xl kexo-panel p-6 space-y-3">
                <div className="flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-[#FAFAFA]" aria-hidden="true" />
                  <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                    Add Friend by Kexo Tag
                  </h2>
                </div>
                <p className="text-xs text-[#A1A1AA]">
                  Enter a friend&apos;s exact Kexo Tag (e.g. <span className="font-mono text-[#D4D4D8]">Nova#1024</span>). Public player scraping is disabled for safety.
                </p>
                <form onSubmit={handleSendFriendRequest} className="flex gap-2">
                  <input
                    type="text"
                    value={searchTag}
                    onChange={(e) => setSearchTag(e.target.value)}
                    placeholder="PlayerName#1234"
                    aria-label="Friend Kexo Tag"
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] font-mono text-xs text-[#FAFAFA] placeholder-[#52525B] focus:outline-none focus:border-white/30"
                  />
                  <button
                    type="submit"
                    disabled={sendingReq}
                    className="px-3.5 py-2 rounded-lg bg-[#FAFAFA] hover:bg-white disabled:opacity-50 text-xs font-semibold text-[#09090B] whitespace-nowrap shrink-0"
                  >
                    {sendingReq ? 'Sending...' : 'Add Friend'}
                  </button>
                </form>
                {addFeedback && (
                  <p
                    className={`text-xs ${
                      addFeedback.kind === 'ok' ? 'text-[#34D399]' : 'text-[#FB7185]'
                    }`}
                  >
                    {addFeedback.text}
                  </p>
                )}
              </section>
            </div>

            {/* Right Column: Friends List, Requests, and Squad Invites */}
            <div className="lg:col-span-7 space-y-5">
              {/* Incoming Squad / Co-Stream Invites */}
              {incomingInvites.length > 0 && (
                <section className="rounded-2xl bg-[#16161B] border border-[#E11D48]/35 p-5 space-y-3">
                  <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                    Incoming Squad &amp; Co-Stream Invites ({incomingInvites.length})
                  </h2>
                  <ul className="space-y-2">
                    {incomingInvites.map((inv) => (
                      <li
                        key={inv.id}
                        className="rounded-xl bg-[#0D0D10] border border-white/[0.07] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="text-xs">
                          <span className="font-semibold text-[#FAFAFA]">{inv.fromName}</span>{' '}
                          <span className="font-mono text-[#71717A]">{inv.fromTag}</span>
                          <div className="text-[#A1A1AA] mt-0.5">
                            Invited you to <strong className="text-[#E4E4E7]">{inv.mode}</strong> ·{' '}
                            {inv.gameName}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleRespondInvite(inv, 'accepted')}
                            className="px-3 py-1.5 rounded-lg bg-[#FAFAFA] text-[#09090B] text-xs font-semibold"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRespondInvite(inv, 'declined')}
                            className="px-3 py-1.5 rounded-lg bg-[#18181D] border border-white/[0.08] text-xs text-[#A1A1AA] hover:text-[#FAFAFA]"
                          >
                            Decline
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Pending Friend Requests */}
              {(incomingRequests.length > 0 || outgoingRequests.length > 0) && (
                <section className="rounded-2xl kexo-panel p-5 space-y-3">
                  <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                    Friend Requests ({incomingRequests.length + outgoingRequests.length})
                  </h2>
                  <ul className="space-y-2">
                    {incomingRequests.map((req) => (
                      <li
                        key={req.id}
                        className="rounded-xl bg-[#0D0D10] border border-white/[0.07] px-4 py-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#FAFAFA] truncate">
                            {req.fromName}
                          </div>
                          <div className="font-mono text-[11px] text-[#71717A]">{req.fromTag}</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleAcceptRequest(req)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FAFAFA] text-[#09090B] text-xs font-semibold"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Accept</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeclineRequest(req)}
                            aria-label={`Decline request from ${req.fromName}`}
                            className="p-1.5 rounded-lg bg-[#18181D] border border-white/[0.08] text-[#A1A1AA] hover:text-[#FB7185]"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}

                    {outgoingRequests.map((req) => (
                      <li
                        key={req.id}
                        className="rounded-xl bg-[#0D0D10] border border-white/[0.06] px-4 py-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[#D4D4D8] truncate">
                            Sent to {req.toName}{' '}
                            <span className="font-mono text-[#71717A]">({req.toTag})</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCancelOutgoing(req.id)}
                          className="text-xs text-[#A1A1AA] hover:text-[#FB7185]"
                        >
                          Cancel
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Accepted Friends Roster */}
              <section className="rounded-2xl kexo-panel p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                      Friends ({friends.length})
                    </h2>
                    <p className="text-xs text-[#A1A1AA] mt-0.5">
                      Real-time status sync &amp; direct squad invites.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <label htmlFor="squad-invite-mode" className="text-[#A1A1AA]">
                      Invite Mode:
                    </label>
                    <select
                      id="squad-invite-mode"
                      value={inviteMode}
                      onChange={(e) => setInviteMode(e.target.value as SquadInviteMode)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
                    >
                      <option value="co-stream">Co-Stream</option>
                      <option value="gameplay-squad">Gameplay Squad</option>
                      <option value="watch-party">Watch Party</option>
                    </select>
                  </div>
                </div>

                {friends.length === 0 ? (
                  <div className="rounded-xl bg-[#0D0D10] border border-white/[0.06] p-8 text-center space-y-2">
                    <Users className="w-6 h-6 text-[#52525B] mx-auto" />
                    <p className="text-xs text-[#A1A1AA]">
                      No friends added yet. Share your Kexo Tag{' '}
                      <span className="font-mono text-[#FAFAFA]">{profile?.kexoTag}</span> or add a teammate on the left.
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-white/[0.06] border border-white/[0.07] rounded-xl bg-[#0D0D10] overflow-hidden">
                    {friends.map((friend) => {
                      const liveProf = friendProfiles[friend.friendUid];
                      const status = liveProf?.status || 'online';
                      const dotColor =
                        status === 'live' || status === 'recording'
                          ? 'bg-[#E11D48]'
                          : status === 'online' || status === 'gaming'
                            ? 'bg-[#10B981]'
                            : 'bg-[#52525B]';

                      return (
                        <li
                          key={friend.friendUid}
                          className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className="w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold text-white shrink-0 relative"
                              style={{ backgroundColor: liveProf?.avatarColor || '#27272A' }}
                            >
                              {(liveProf?.displayName || friend.friendName).slice(0, 2).toUpperCase()}
                              <span
                                className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#0D0D10] ${dotColor}`}
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-[#FAFAFA] truncate">
                                  {liveProf?.displayName || friend.friendName}
                                </span>
                                <span className="font-mono text-[11px] text-[#71717A]">
                                  {friend.friendTag}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#A1A1AA] truncate">
                                {STATUS_LABELS[status]}
                                {liveProf?.currentGame ? ` · ${liveProf.currentGame}` : ''}
                                {liveProf?.streamPlatform ? ` on ${liveProf.streamPlatform}` : ''}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleSendSquadInvite(friend)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.08] text-xs font-medium text-[#FAFAFA] transition-colors"
                            >
                              <Send className="w-3 h-3" />
                              <span>Invite</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveFriend(friend)}
                              aria-label={`Remove ${friend.friendName}`}
                              className="p-1.5 rounded-lg text-[#71717A] hover:text-[#FB7185] hover:bg-white/[0.06]"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          </div>
        )}

        {/* Cloud Squad Clip Vault */}
        <section
          data-testid="squad-clip-vault"
          className="rounded-2xl kexo-panel p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#E11D48]/15 border border-[#E11D48]/30 flex items-center justify-center text-[#FB7185] shrink-0">
                <Film className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-[#FAFAFA]">
                  Cloud Squad Clip Vault
                </h2>
                <p className="text-xs text-[#A1A1AA]">
                  Share highlights &amp; 9:16 Vertical Shorts directly from Recordings with lightweight cloud posters and Hype reactions.
                </p>
              </div>
            </div>

            {user && clipGames.length > 0 && (
              <select
                value={clipGameFilter}
                onChange={(e) => setClipGameFilter(e.target.value)}
                aria-label="Filter squad clips by game"
                className="px-3 py-1.5 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
              >
                <option value="all">All Games ({squadClips.length})</option>
                {clipGames.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            )}
          </div>

          {!user ? (
            <div className="rounded-xl bg-[#0D0D10] border border-white/[0.06] p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-[#FAFAFA]">
                  Sign in to browse &amp; publish Squad Clips
                </div>
                <p className="text-xs text-[#A1A1AA] max-w-xl">
                  Use the &ldquo;Share to Squad&rdquo; button on any recording or 9:16 Short in the Recordings tab to publish its poster frame, game tag, and duration to your squad feed.
                </p>
              </div>
              <button
                type="button"
                disabled={authBusy}
                onClick={handleGoogleSignIn}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </button>
            </div>
          ) : filteredSquadClips.length === 0 ? (
            <div className="rounded-xl bg-[#0D0D10] border border-white/[0.06] p-8 text-center space-y-2">
              <Share2 className="w-5 h-5 text-[#52525B] mx-auto" />
              <p className="text-xs text-[#A1A1AA] max-w-md mx-auto">
                No squad clips published yet. Open <strong className="text-[#FAFAFA]">Recordings</strong> and click <strong className="text-[#38BDF8]">Share to Squad</strong> on any capture or 9:16 Short to post it here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredSquadClips.map((clip) => (
                <article
                  key={clip.id}
                  className="rounded-xl bg-[#0D0D10] border border-white/[0.07] overflow-hidden flex flex-col"
                >
                  <div className="aspect-video bg-[#09090B] relative border-b border-white/[0.06] flex items-center justify-center overflow-hidden">
                    {clip.posterDataUrl ? (
                      <img
                        src={clip.posterDataUrl}
                        alt={clip.title}
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-1.5 text-[#52525B]">
                        <Film className="w-6 h-6" />
                        <span className="font-mono text-[10px] uppercase">{clip.gameName}</span>
                      </div>
                    )}
                    <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/75 border border-white/[0.1] font-mono text-[10px] text-[#E4E4E7]">
                      {formatTimecode(clip.durationSec)}
                    </span>
                    {clip.aspect === '9:16' && (
                      <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-[#E11D48] font-mono text-[10px] font-semibold text-white">
                        9:16 Short
                      </span>
                    )}
                  </div>

                  <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
                    <div className="space-y-1">
                      <h3 className="text-xs font-semibold text-[#FAFAFA] truncate" title={clip.title}>
                        {clip.title}
                      </h3>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#A1A1AA]">
                        <span className="truncate">{clip.gameName}</span>
                        <span className="font-mono text-[#71717A] shrink-0">{clip.resolution}</span>
                      </div>
                      <div className="text-[11px] text-[#71717A] truncate">
                        by <span className="text-[#D4D4D8]">{clip.authorName}</span>{' '}
                        <span className="font-mono">({clip.authorTag})</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleHypeClip(clip)}
                          disabled={Boolean(hypedClipIds[clip.id])}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                            hypedClipIds[clip.id]
                              ? 'bg-[#E11D48]/20 border border-[#E11D48]/40 text-[#FDA4AF]'
                              : 'bg-[#18181D] hover:bg-[#222229] border border-white/[0.08] text-[#FAFAFA]'
                          }`}
                        >
                          <Flame className="w-3 h-3 text-[#FB7185]" />
                          <span className="font-mono">{clip.likesCount || 0}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyClipSummary(clip)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.08] text-[11px] text-[#D4D4D8]"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </button>
                      </div>

                      {clip.authorUid === user.uid && (
                        <button
                          type="button"
                          onClick={() => handleDeleteSquadClip(clip)}
                          aria-label={`Delete shared clip ${clip.title}`}
                          className="p-1 rounded-lg text-[#71717A] hover:text-[#FB7185] hover:bg-white/[0.05]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
