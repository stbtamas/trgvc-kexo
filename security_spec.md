# Kexo Friends & Squad Security Specification (Phase 0)

## 1. Data Invariants
1. **PII Isolation**: User emails live exclusively in `/users/{userId}` and are strictly readable and writable only by `request.auth.uid == userId`. No email or private credential is ever stored in `/profiles/{userId}`, `/tagDirectory/{tagKey}`, `/friendRequests/{requestId}`, or `/squadInvites/{inviteId}`.
2. **Zero Blanket List Scraping**: `/users`, `/profiles`, and `/tagDirectory` forbid `list` entirely. Friend discovery works strictly by exact `get` on `/tagDirectory/{tagKey}`.
3. **Verified Identity & Immutability**: All write operations mandate `request.auth.token.email_verified == true`, exact UID binding on `uid`/`fromUid`/`ownerUid`, server timestamp validation (`request.time`), and immutable `createdAt`/`fromUid`/`toUid`/`uid`.
4. **Master Gate & Atomic Friendship**: A `/users/{userId}/friends/{friendUid}` record can only be created when the parent `/users/{userId}` exists AND a valid pending `/friendRequests/{requestId}` is being atomically accepted by `toUid`.
5. **Terminal State Locking**: Once a `FriendRequest` or `SquadInvite` transitions from `pending` to `accepted` or `declined`, no further updates are permitted.
6. **Friend-Only Squad Invites**: Creating a `/squadInvites/{inviteId}` requires `exists(/databases/$(database)/documents/users/$(request.auth.uid)/friends/$(incoming().toUid))`.

## 2. The "Dirty Dozen" Attack Payloads (Must Return PERMISSION_DENIED)
1. **PII Cross-User Read**: User B attempts `get /users/userA`.
2. **Blanket Profile Scraping**: User B attempts `list /profiles`.
3. **Ghost / Shadow Field Injection**: User A creates `/profiles/userA` with extra field `isAdmin: true`.
4. **Identity Spoofing on Request**: User B creates `/friendRequests/req1` with `fromUid: "userA"`.
5. **Self-Friending**: User A creates `/friendRequests/self1` with `fromUid: "userA", toUid: "userA"`.
6. **Client Timestamp Forgery**: User A creates `/profiles/userA` with client-forged `createdAt` not matching `request.time`.
7. **State Shortcutting**: User A creates `/friendRequests/req2` directly with `status: "accepted"`.
8. **Unauthorized Acceptance**: Sender User A tries to update `/friendRequests/req3` from `pending` to `accepted` (only `toUid` may accept).
9. **Terminal State Mutation**: User B attempts to change an `accepted` friend request back to `pending`.
10. **Non-Atomic Friend Link Forgery**: User B attempts to write `/users/userA/friends/userB` without an accepted friend request.
11. **Stranger Squad Spam**: User B sends `/squadInvites/inv1` to User A without an existing `/users/userB/friends/userA` link.
12. **ID & Value Poisoning**: User A submits a 2KB string in `bio` or invalid symbols (`../admin`) in document ID `requestId`.
