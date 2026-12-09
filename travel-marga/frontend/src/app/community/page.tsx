'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api-client';
import { createBrowserClient } from '@/lib/supabase';
import { useAuth } from '@/context/auth-context';
import type {
  CommunityMessage,
  DirectMessage,
  FriendCard,
  GroupPreference,
  Trip,
  User,
} from '@/types/api';
import {
  CommunityMessageBubble,
  TripInviteCard,
} from '@/components/community/TripInviteCard';
import { ApplyToJoinDialog } from '@/components/community/ApplyToJoinDialog';
import { TravelerProfileModal } from '@/components/profile/TravelerProfileModal';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/avatar';
import { Navbar } from '@/components/layout/navbar';
import {
  Send,
  Plus,
  Loader2,
  X,
  ArrowRight,
  Users,
  Trash2,
  Edit,
  ShieldCheck,
  UserCheck,
  UsersRound,
  MessageCircle,
  UserPlus,
  ShieldAlert,
  Mail,
  MapPin,
  Phone,
  Clock,
  RefreshCw,
} from 'lucide-react';

type UserRole = 'host' | 'member' | 'visitor' | 'applicant' | 'accepted';

interface RoleCache {
  [tripId: string]: UserRole;
}

/** Extract the group_preference snapshot from a trip_invite message. */
function getMessageGroupPreference(message: CommunityMessage): GroupPreference {
  if (message.message_type !== 'trip_invite') return 'both';
  try {
    const parsed = JSON.parse(message.content) as { group_preference?: GroupPreference };
    return parsed.group_preference ?? 'both';
  } catch {
    return 'both';
  }
}

const FILTER_OPTIONS: { value: 'all' | GroupPreference; label: string; color: 'orange' | 'green' }[] = [
  { value: 'all', label: 'All', color: 'orange' },
  { value: 'ladies_only', label: 'Ladies Only', color: 'green' },
  { value: 'gents_only', label: 'Gents Only', color: 'orange' },
  { value: 'both', label: 'General', color: 'green' },
];

const filterColor = (color: 'orange' | 'green', active: boolean) =>
  active
    ? color === 'orange'
      ? 'bg-[#FF8832] text-white border-[#FF8832]'
      : 'bg-[#15803D] text-white border-[#15803D]'
    : 'bg-[#FFFFFF] text-[#0A0A0A] border-neutral-200 hover:border-[#FF8832]/40 hover:text-[#FF8832]';

export default function CommunityPage() {
  const { user, isAuthenticated, isReady } = useAuth();
  const supabase = createBrowserClient();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const dmEndRef = useRef<HTMLDivElement>(null);
  const channelRef = useRef<any>(null);

  const [messages, setMessages] = useState<CommunityMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [composerText, setComposerText] = useState('');
  const [shareNote, setShareNote] = useState('');
  const [shareTripMode, setShareTripMode] = useState<boolean>(false);
  const [editProfileOpen, setEditProfileOpen] = useState<boolean>(false);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  const [userTrips, setUserTrips] = useState<Trip[]>([]);
  const [applyOpen, setApplyOpen] = useState(false);
  const [applyTripId, setApplyTripId] = useState<string | null>(null);
  const [roleCache, setRoleCache] = useState<RoleCache>({});
  const [submittingApplication, setSubmittingApplication] = useState(false);
  const [groupPreference, setGroupPreference] = useState<GroupPreference>('both');
  const [filter, setFilter] = useState<'all' | GroupPreference>('all');
  const [applyGroupPreference, setApplyGroupPreference] = useState<GroupPreference>('both');

  // ---- Identity / profile-completion gate ----
  const [profileComplete, setProfileComplete] = useState<boolean | null>(null);
  const [myProfile, setMyProfile] = useState<any>(null);

  // ---- Friends & direct messaging ----
  const [friends, setFriends] = useState<FriendCard[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendCard[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendCard[]>([]);
  const [friendsDrawerOpen, setFriendsDrawerOpen] = useState(false);
  const [viewingProfileUserId, setViewingProfileUserId] = useState<string | null>(null);

  // ---- 1-on-1 direct message conversation ----
  const [dmFriend, setDmFriend] = useState<FriendCard | null>(null);
  const [dmMessages, setDmMessages] = useState<DirectMessage[]>([]);
  const [dmText, setDmText] = useState('');
  const [dmPosting, setDmPosting] = useState(false);

  // NOTE: The auth/readiness gate is rendered *after* every hook below so the
  // Rules of Hooks are never violated (an early return here previously skipped
  // the useCallback/useEffect hooks declared further down and crashed the page).

  // ------------------------------------------------------------------
  // Load trips owned by the user (for the "Share My Trip" picker)
  // ------------------------------------------------------------------
  const loadUserTrips = useCallback(async () => {
    try {
      const trips = await api.listTrips();
      setUserTrips(Array.isArray(trips?.items) ? trips.items : []);
    } catch {
      // Ignore: share picker is optional
    }
  }, []);

  useEffect(() => {
    if (!isReady || !isAuthenticated || !user) return;
    loadUserTrips();
  }, [loadUserTrips, isReady, isAuthenticated, user]);

  // ------------------------------------------------------------------
  // Profile-completion gate: shows the World Chat lock banner when the
  // viewer has not completed photo + display name + home city + >=1 style
  // + >=1 language.
  // ------------------------------------------------------------------
  const checkProfileComplete = useCallback(async () => {
    if (!user) return;
    try {
      const p = await api.getMyTravelerProfile();
      setMyProfile(p);
      const complete = Boolean(
        p.avatar_url &&
          p.display_name &&
          (p.display_name ?? "").trim().length > 0 &&
          p.home_city &&
          (p.home_city ?? "").trim().length > 0 &&
          Array.isArray(p.travel_styles) &&
          (p.travel_styles ?? []).length >= 1 &&
          Array.isArray(p.languages) &&
          (p.languages ?? []).length >= 1
      );
      setProfileComplete(complete);
    } catch {
      setProfileComplete(null);
    }
  }, [user]);

  useEffect(() => {
    if (!isReady || !isAuthenticated || !user) return;
    checkProfileComplete();
  }, [checkProfileComplete, isReady, isAuthenticated, user]);

  // ------------------------------------------------------------------
  // Friends / incoming / outgoing requests
  // ------------------------------------------------------------------
  const loadFriends = useCallback(async () => {
    if (!user) return;
    try {
      const fl = await api.getFriends();
      setFriends(fl.friends ?? []);
      setIncomingRequests(fl.incoming_requests ?? []);
      setOutgoingRequests(fl.outgoing_requests ?? []);
    } catch {
      /* friends list is a nice-to-have; never break the chat */
    }
  }, [user]);

  useEffect(() => {
    if (!isReady || !isAuthenticated || !user) return;
    loadFriends();
  }, [loadFriends, isReady, isAuthenticated, user]);

  // ------------------------------------------------------------------
  // Respond to an incoming friend request (Accept / Decline)
  // ------------------------------------------------------------------
  const handleRespondRequest = useCallback(
    async (friendshipId: string, status: 'accepted' | 'declined') => {
      try {
        await api.respondToFriendRequest(friendshipId, status);
        await loadFriends();
      } catch (err) {
        alert(err instanceof Error ? err.message : 'Could not respond to request.');
      }
    },
    [loadFriends],
  );

  // ------------------------------------------------------------------
  // 1-on-1 direct message conversation
  // ------------------------------------------------------------------
  const loadDmMessages = useCallback(async (friendId: string) => {
    try {
      const res = await api.getDirectMessages(friendId);
      setDmMessages(res.messages ?? []);
    } catch {
      setDmMessages([]);
    }
  }, []);

  useEffect(() => {
    if (dmFriend) loadDmMessages(dmFriend.user_id);
    else setDmMessages([]);
  }, [dmFriend, loadDmMessages]);

  const handleDmSend = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dmText.trim() || !dmFriend) return;
    setDmPosting(true);
    try {
      const sent = await api.postDirectMessage(dmFriend.user_id, dmText.trim());
      setDmMessages((prev) => [...prev, sent]);
      setDmText('');
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setDmPosting(false);
    }
  }, [dmText, dmFriend]);

  // ------------------------------------------------------------------
  // Determine a viewer's role for a given trip (cached)
  // ------------------------------------------------------------------
  const getUserRole = useCallback(
    async (tripId: string): Promise<UserRole> => {
      if (roleCache[tripId]) return roleCache[tripId];
      if (!user) return 'visitor';
      try {
        const trip = await api.getTrip(tripId);
        if (trip.owner_id === user.id) {
          setRoleCache((prev) => ({ ...prev, [tripId]: 'host' }));
          return 'host';
        }
        // If we can fetch the trip, the viewer is at least a member
        setRoleCache((prev) => ({ ...prev, [tripId]: 'member' }));
        return 'member';
      } catch {
        // Not accessible → visitor
        setRoleCache((prev) => ({ ...prev, [tripId]: 'visitor' }));
        return 'visitor';
      }
    },
    [user, roleCache]
  );

  // ------------------------------------------------------------------
  // Load initial messages
  // ------------------------------------------------------------------
  const loadMessages = useCallback(async () => {
    setLoading(true);
    try {
      const loaded = await api.getCommunityMessages(100);
      setMessages(Array.isArray(loaded) ? loaded : []);
    } catch (err) {
      alert('Failed to load community messages.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isReady || !isAuthenticated || !user) return;
    loadMessages();
  }, [loadMessages, isReady, isAuthenticated, user]);

  // ------------------------------------------------------------------
  // Silent background sync — merges messages without a spinner/alert.
  // Complements Supabase Realtime so two deployed users stay in sync even
  // when WebSockets are restricted by mobile networks or firewalls.
  // ------------------------------------------------------------------
  const syncMessages = useCallback(async () => {
    // Never call /community/messages before auth has hydrated: the initial
    // page load must wait for isReady && isAuthenticated so the very first
    // request carries a valid Authorization header (no 401 race).
    if (!isReady || !isAuthenticated || !user) return;
    try {
      const loaded = await api.getCommunityMessages(100);
      if (!Array.isArray(loaded)) return;
      setMessages((prev) => {
        const byId = new Map<string, CommunityMessage>();
        for (const m of prev) byId.set(m.id, m);
        for (const m of loaded) byId.set(m.id, m);
        return Array.from(byId.values()).sort((a, b) =>
          (a.created_at || '').localeCompare(b.created_at || ''),
        );
      });
    } catch {
      /* silent background sync — never disrupt the UI */
    }
  }, [user, isReady, isAuthenticated]);

  // 5-second polling fallback while the tab is visible (works even if the
  // Realtime WebSocket is blocked). Realtime still delivers instantly when up.
  useEffect(() => {
    if (!user || !isReady || !isAuthenticated) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') syncMessages();
    }, 5000);
    return () => window.clearInterval(id);
  }, [user, syncMessages, isReady, isAuthenticated]);

  // ------------------------------------------------------------------
  // Supabase Realtime subscription for new messages
  // ------------------------------------------------------------------
  useEffect(() => {
    if (!user || !isReady || !isAuthenticated) return;

    const channel = supabase
      .channel('community-chat-messages')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'community_messages',
        },
        (payload: any) => {
          const newMsg = payload.new as CommunityMessage;
          setMessages((prev) => {
            // Avoid duplicates
            if (prev.some((m) => m.id === newMsg.id)) return prev;
            return [...prev, newMsg];
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'trip_applications',
          filter: `applicant_id=eq.${user.id}`,
        },
        (payload: any) => {
          // Applicant's application status changed → update local role cache
          const app = payload.new as { trip_id: string; status: string };
          if (app.status === 'accepted') {
            setRoleCache((prev) => ({ ...prev, [app.trip_id]: 'accepted' }));
          } else if (app.status === 'declined') {
            setRoleCache((prev) => ({ ...prev, [app.trip_id]: 'visitor' }));
          }
        }
      )
      .subscribe();

    channelRef.current = channel;

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, supabase, isReady, isAuthenticated]);

  // ------------------------------------------------------------------
  // Scroll to bottom
  // ------------------------------------------------------------------
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // ------------------------------------------------------------------
  // Post a text message or trip invite
  // ------------------------------------------------------------------
  const handlePost = useCallback(async () => {
    const text = composerText.trim();
    if (!text && !selectedTripId) return;

    setPosting(true);
    setPostError(null);
    try {
      let res: CommunityMessage | null = null;
      if (selectedTripId) {
        res = await api.postCommunityMessage({
          content: shareNote.trim(),
          message_type: 'trip_invite',
          trip_id: selectedTripId,
          group_preference: groupPreference,
        });
      } else if (text) {
        res = await api.postCommunityMessage({
          content: text,
          message_type: 'text',
        });
      }
      // Gracefully handle a missing/invalid server response instead of
      // crashing (e.g. reading .id / .length on undefined).
      if (!res || !res.id) {
        const msg = 'The server did not confirm the message. Please try again.';
        setPostError(msg);
        alert(msg);
        setComposerText('');
        setShareNote('');
        setShareTripMode(false);
        setSelectedTripId(null);
        return;
      }
      setComposerText('');
      setShareNote('');
      setShareTripMode(false);
      setSelectedTripId(null);
      // Surface the sent message immediately. Realtime may also deliver it;
      // the subscription dedups by id so it never appears twice.
      setMessages((prev) => (prev.some((m) => m.id === res.id) ? prev : [...prev, res]));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to post message.';
      if (/incomplete|profile|security|403/i.test(message)) {
        setProfileComplete(false);
        alert(
          'Complete your profile & photo for security before posting in World Chat. ' +
            'Add a photo, display name, home city, a travel style and a language.',
        );
      } else {
        alert(message);
      }
    } finally {
      setPosting(false);
    }
  }, [composerText, shareNote, shareTripMode, selectedTripId, groupPreference]);

  // ------------------------------------------------------------------
  // Apply to join a trip (from an invite card)
  // ------------------------------------------------------------------
  const handleApply = useCallback(
    (tripId: string, preference?: GroupPreference) => {
      setApplyTripId(tripId);
      setApplyGroupPreference(preference ?? 'both');
      setApplyOpen(true);
    },
    []
  );

  const handleApplicationSuccess = useCallback(
    (application: any) => {
      // Optimistically mark the user as an applicant for this trip
      setRoleCache((prev) => ({ ...prev, [application.trip_id]: 'applicant' }));
    },
    []
  );

  // ------------------------------------------------------------------
  // Render a single message with the correct user role for invites
  // ------------------------------------------------------------------
  const renderMessage = useCallback(
    (msg: CommunityMessage) => {
      if (!user) return null;
      if (msg.message_type !== 'trip_invite' || !msg.trip_id) {
        return (
          <CommunityMessageBubble
            key={msg.id}
            message={msg}
            userRole="visitor"
            isMine={msg.sender_id === user.id}
            onViewProfile={(senderId) => setViewingProfileUserId(senderId)}
          />
        );
      }
      // Determine role for this trip (async, cached)
      return (
        <CommunityMessageRoleBubble
          key={msg.id}
          message={msg}
          tripId={msg.trip_id}
          user={user}
          onApply={handleApply}
          onViewProfile={(senderId) => setViewingProfileUserId(senderId)}
        />
      );
    },
    [user, handleApply]
  );

  // ------------------------------------------------------------------
  // Auth readiness gate — rendered only after every hook has run.
  // ------------------------------------------------------------------
  if (!isReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FFFFFF]">
        <Loader2 className="w-8 h-8 animate-spin text-[#0A0A0A]" />
      </div>
    );
  }
  if (!isAuthenticated || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FFFFFF] text-[#0A0A0A]">
        Please <Link href="/login" className="text-[#FF8832] hover:underline font-medium">
          sign in
        </Link> to view the community chat.
      </div>
    );
  }

  const selectedTrip = userTrips.find((t) => t.id === selectedTripId);
  const filteredMessages =
    filter === 'all'
      ? messages
      : messages.filter((m) => getMessageGroupPreference(m) === filter);

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#0A0A0A]">
      <Navbar />

      {/* Top hero header — pure white canvas, flows directly into the workspace */}
      <section className="mx-auto max-w-7xl px-6 lg:px-10 py-8">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-serif text-3xl sm:text-4xl font-bold leading-tight text-[#0A0A0A] inline-flex items-center gap-2">
              <Users size={26} className="shrink-0 text-[#15803D]" /> World Chat
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#0A0A0A]/85">
              Talk live with fellow travelers around the world. Share trip invites and find
              co-travelers.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditProfileOpen(true)}
              className="shrink-0 bg-[#FFFFFF] border-neutral-200 text-[#0A0A0A] hover:bg-[#FFF4EA] hover:text-[#FF8832]"
            >
              <ShieldCheck size={14} /> <span className="hidden sm:inline">Edit Traveler Profile</span><span className="sm:hidden">Profile</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setFriendsDrawerOpen(true)}
              className={`shrink-0 bg-[#FFFFFF] border-neutral-200 text-[#0A0A0A] hover:bg-[#FFF4EA] hover:text-[#FF8832] relative ${
                (incomingRequests ?? []).length > 0 ? '' : ''
              }`}
            >
              <Users size={14} className="shrink-0" />{' '}
              <span className="hidden sm:inline">Friends &amp; Requests</span><span className="sm:hidden">Friends</span>
              {(incomingRequests ?? []).length > 0 && (
                <span className="absolute top-0 right-0 flex h-[18px] w-[18px] items-center justify-center rounded-full bg-[#FF8832] text-white text-[10px] font-bold border border-white">
                  {(incomingRequests ?? []).length}
                </span>
              )}
            </Button>
          </div>
        </div>
      </section>

      {/* Profile-completion lock banner */}
      {user && profileComplete === false && (
        <div className="mx-auto w-full max-w-7xl px-6 lg:px-10 py-4">
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-[#FF8832]/30 bg-[#FFF4EA] px-4 py-3 text-[#C25E12] shadow-sm"
          >
            <ShieldAlert size={20} className="shrink-0 mt-0.5" />
            <div className="leading-relaxed">
              <p className="font-semibold text-[#0A0A0A]">Complete Your Profile &amp; Photo for Security</p>
              <p className="text-[12.5px] mt-1 text-[#0A0A0A]/85">
                You need a profile photo, display name, home city, at least one travel
                style and one language before you can post in World Chat.
              </p>
              <Link
                href="/profile?complete=1"
                className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-[#FF8832] hover:underline"
              >
                Go to My Profile <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        </div>
      )}

      {user && (
        <TravelerProfileModal
          userId={user.id}
          open={editProfileOpen}
          editable
          onClose={() => setEditProfileOpen(false)}
        />
      )}

      {/* Full-width 2-column white SaaS lounge */}
      <div className="max-w-7xl w-full mx-auto px-6 lg:px-10 py-8 grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-8 min-h-[600px]">
        {/* ================= LEFT: Live Chat Card ================= */}
        <div className="bg-[#FFFFFF] border border-neutral-200 rounded-2xl shadow-sm overflow-hidden flex flex-col h-full">
          {/* Top Channel & Room Bar */}
          <div className="border-b border-neutral-200 px-6 py-4 bg-[#FFFFFF]">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex items-center gap-2">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#15803D]/40" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-[#15803D]" />
                </span>
                <span className="font-bold text-[#0A0A0A]">Live World Lounge</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {/* Channel filter pills */}
                {FILTER_OPTIONS.map(({ value, label, color }) => {
                  const active = filter === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setFilter(value)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${filterColor(color, active)}`}
                    >
                      {label}
                    </button>
                  );
                })}
                {/* My Trip Groups pills */}
                {(userTrips ?? []).length > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                      My Trip Groups
                    </span>
                    {userTrips.map((trip) => (
                      <Link
                        key={trip.id}
                        href={`/trips/${trip.id}`}
                        className="flex items-center gap-1.5 shrink-0 px-3 py-1.5 rounded-lg border border-neutral-200 bg-[#FFFFFF] text-xs font-semibold text-[#0A0A0A] hover:border-[#FF8832] hover:text-[#FF8832] transition-colors"
                      >
                        <MessageCircle size={12} className="text-[#FF8832] shrink-0" />
                        {trip.title}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Elevated Message Stream */}
          <div className="bg-neutral-50/60 p-6 space-y-4 min-h-[420px] max-h-[560px] overflow-y-auto flex-1">
            {loading ? (
              <div className="flex flex-col items-center justify-center h-48 text-[#0A0A0A]/50">
                <Loader2 className="w-6 h-6 animate-spin mb-2" />
                <p className="text-sm">Loading messages…</p>
              </div>
            ) : (
              <div className="space-y-2">
                {(filteredMessages ?? []).length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-48 text-[#0A0A0A]/50">
                    <Users size={28} className="mb-2 opacity-60" />
                    <p className="text-sm">No messages match this filter yet.</p>
                  </div>
                ) : (
                  filteredMessages.map((msg) => renderMessage(msg))
                )}
                <div ref={messagesEndRef} />
              </div>
            )}
          </div>

          {postError && (
            <div className="mb-3 p-3 rounded-xl border border-[#FF8832]/30 bg-[#FFF4EA] text-[#C25E12] text-sm">
              {postError}
            </div>
          )}

          {/* Docked Bottom Composer */}
          <div className="border-t border-neutral-200 p-4 bg-[#FFFFFF]">
            {/* Share My Trip picker */}
            <div className="flex flex-wrap items-end gap-2 mb-3">
              <div className="relative inline-block">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShareTripMode((prev) => !prev)}
                  disabled={posting}
                  className="text-xs px-3 py-2 bg-[#FFFFFF] border-neutral-200 text-[#0A0A0A] hover:bg-[#FFF4EA]"
                >
                  {shareTripMode ? (
                    <>
                      <X size={14} className="mr-1" /> Cancel Share
                    </>
                  ) : (
                    <span className="flex items-center gap-1">
                      <Plus size={14} className="shrink-0" /> Share My Trip
                    </span>
                  )}
                </Button>
                {shareTripMode && (userTrips ?? []).length > 0 && (
                  <div className="fixed inset-0 z-[60] bg-[#0A0A0A]/40 backdrop-blur-sm" onClick={() => setShareTripMode(false)}>
                    <div className="fixed left-[5%] top-[8%] w-[90%] h-[84%] bg-[#FFFFFF] rounded-2xl shadow-2xl flex flex-col border border-neutral-200" onClick={(e) => e.stopPropagation()}>
                      <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
                        <h3 className="font-bold text-[#0A0A0A]">Select a Trip to Share</h3>
                        <button
                          type="button"
                          onClick={() => setShareTripMode(false)}
                          className="p-1.5 rounded-lg text-[#0A0A0A]/50 hover:text-[#FF8832]"
                          aria-label="Close trip picker"
                        >
                          <X size={18} />
                        </button>
                      </div>
                      <div className="overflow-y-auto flex-1 p-6">
                        {(userTrips ?? []).length === 0 ? (
                          <div className="flex flex-col items-center justify-center h-64 text-[#0A0A0A]/50">
                            <Plus size={32} className="mb-2 opacity-40" />
                            <p className="text-sm">No trips to share yet. Create a trip first.</p>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {userTrips.map((trip) => {
                              const durationDays = trip.start_date && trip.end_date
                                ? Math.max(1, Math.ceil((new Date(trip.end_date).getTime() - new Date(trip.start_date).getTime()) / (1000 * 60 * 60 * 24)) + 1)
                                : null;
                              const groupPref = (trip as any).group_preference || 'both';
                              const GROUP_PREFERENCE_MODAL_META: Record<string, { label: string; color: string }> = {
                                ladies_only: { label: 'Ladies Only', color: 'text-terracotta-700 border-terracotta-200' },
                                gents_only: { label: 'Gents Only', color: 'text-forest-700 border-forest-200' },
                                both: { label: 'Both Allowed', color: 'text-ink-700 border-ink-200' },
                              };
                              const meta = GROUP_PREFERENCE_MODAL_META[groupPref] ?? GROUP_PREFERENCE_MODAL_META.both;
                              return (
                                <button
                                  key={trip.id}
                                  onClick={() => {
                                    setSelectedTripId(trip.id);
                                    setShareNote('');
                                    setShareTripMode(false);
                                  }}
                                  className="flex flex-col gap-3 p-4 rounded-xl border border-neutral-200 bg-[#FFFFFF] hover:border-[#FF8832]/50 hover:shadow-card transition-all cursor-pointer"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="flex-1 min-w-0">
                                      <h4 className="font-bold text-[#0A0A0A] truncate">{trip.title}</h4>
                                      <p className="text-[12px] text-[#0A0A0A]/60 truncate">
                                        <MapPin size={12} className="shrink-0 mr-1" /> {trip.destination}
                                      </p>
                                    </div>
                                    <Badge variant="neutral" className="text-[10px] px-2 py-0.5">
                                      {meta.label}
                                    </Badge>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-3 text-xs text-[#0A0A0A]/70 mt-1">
                                    <span className="flex items-center gap-1">
                                      <Users size={13} className="shrink-0" /> {trip.travelers} traveler{trip.travelers === 1 ? '' : 's'}
                                    </span>
                                    {durationDays && (
                                      <span className="flex items-center gap-1">
                                        <Clock size={13} className="shrink-0" /> {durationDays} day{durationDays === 1 ? '' : 's'}
                                      </span>
                                    )}
                                    <span className="flex items-center gap-1">
                                      <span className="shrink-0">{new Intl.NumberFormat('en-US', { style: 'currency', currency: trip.currency, minimumFractionDigits: 0, maximumFractionDigits: 0 }).format((trip.budget_minor || 0) / 100)}</span>
                                    </span>
                                  </div>
                                  <div className="mt-2 flex items-center gap-1 text-[11px] font-medium text-terracotta-600">
                                    <span className="flex items-center gap-1">
                                      {trip.start_date && trip.end_date ? (
                                        <span>{new Date(trip.start_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – {new Date(trip.end_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
                                      ) : (
                                        <span>Dates TBA</span>
                                      )}
                                    </span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
                {shareTripMode && (userTrips ?? []).length === 0 && (
                  <div className="fixed inset-0 z-[60] bg-[#0A0A0A]/40 backdrop-blur-sm" onClick={() => setShareTripMode(false)}>
                    <div className="fixed left-[35%] top-[40%] w-[30%] bg-[#FFFFFF] rounded-2xl shadow-2xl flex flex-col items-center justify-center p-6 border border-neutral-200" onClick={(e) => e.stopPropagation()}>
                      <Plus size={32} className="mb-3 opacity-40" />
                      <h4 className="font-bold text-[#0A0A0A] mb-1">No trips to share yet</h4>
                      <p className="text-xs text-[#0A0A0A]/60 text-center">Create a trip first, then share it here.</p>
                      <button
                        type="button"
                        onClick={() => setShareTripMode(false)}
                        className="mt-4 px-4 py-2 rounded-xl border border-neutral-200 text-[#0A0A0A] hover:bg-[#FFF4EA] text-sm"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {selectedTrip ? (
                <>
                  <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-[#FF8832]/30 bg-[#FFF4EA] text-sm text-[#C25E12]">
                    <span>Sharing: {selectedTrip.title}</span>
                    <button
                      onClick={() => {
                        setSelectedTripId(null);
                        setShareTripMode(false);
                        setShareNote('');
                      }}
                      className="text-[10px] text-[#FF8832] hover:underline font-semibold"
                    >
                      Remove
                    </button>
                  </div>

                  <textarea
                    value={shareNote}
                    onChange={(e) => setShareNote(e.target.value)}
                    placeholder='Add a note about your trip (e.g. "Hey everyone! Join our Belagavi Rajyotsava trip!")…'
                    rows={2}
                    className="flex-1 px-4 py-3 text-sm text-[#0A0A0A] bg-[#FFFFFF] border border-neutral-200 rounded-xl focus:ring-2 focus:ring-[#FF8832] focus:border-transparent outline-none resize-none mb-2"
                    disabled={posting}
                  />
                  <Button
                    onClick={handlePost}
                    disabled={posting || !selectedTripId}
                    isLoading={posting}
                    className="bg-[#FF8832] text-white border-[#E8741F] hover:bg-[#E8741F] w-full"
                  >
                    <Send size={18} className="mr-1" /> {posting ? 'Posting…' : 'Share Trip to World Chat'}
                  </Button>
                </>
              ) : (
                <>
                  <textarea
                    value={composerText}
                    onChange={(e) => setComposerText(e.target.value)}
                    placeholder='Say something…'
                    rows={1}
                    className="flex-1 px-4 py-3 text-sm text-[#0A0A0A] bg-[#FFFFFF] border border-neutral-200 rounded-xl focus:ring-2 focus:ring-[#FF8832] focus:border-transparent outline-none resize-none"
                    disabled={posting}
                  />
                  <Button
                    onClick={handlePost}
                    disabled={posting || !composerText.trim()}
                    isLoading={posting}
                    className="bg-[#FF8832] text-white border-[#E8741F] hover:bg-[#E8741F]"
                  >
                    <Send size={18} className="mr-1" /> {posting ? 'Posting…' : 'Send Message'}
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* ================= RIGHT: Sticky Sidebar Panel ================= */}
        <div className="lg:sticky lg:top-24 space-y-6">
          {/* Card 1 — Connections, Followers & Requests */}
          <div className="bg-[#FFFFFF] border border-neutral-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-neutral-200 bg-[#FFFFFF]">
              <h3 className="font-bold text-[#0A0A0A]">Connections, Followers &amp; Requests</h3>
            </div>
            <div className="p-4 space-y-4">
              {/* Pending requests */}
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-2">
                  Friend requests
                </p>
                {(incomingRequests ?? []).length === 0 ? (
                  <p className="text-[12px] text-[#0A0A0A]/50 text-center py-4">
                    No pending friend requests.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {incomingRequests.map((f) => (
                      <div
                        key={f.user_id}
                        className="flex items-center gap-3 p-3 rounded-xl border border-neutral-200 bg-[#FFFFFF]"
                      >
                        <Avatar name={f.display_name} src={f.avatar_url || undefined} size="sm" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-[#0A0A0A] truncate">
                            {f.display_name}
                          </p>
                          {f.home_city && (
                            <p className="text-[11px] text-[#0A0A0A]/60">{f.home_city}</p>
                          )}
                        </div>
                        <div className="flex gap-1">
                          <Button
                            size="sm"
                            onClick={() => handleRespondRequest(f.friendship_id || '', 'accepted')}
                            disabled={!f.friendship_id}
                            className="flex-1 bg-[#15803D] text-white text-[11px] border-[#116B33] hover:bg-[#116B33] px-3 py-1.5"
                          >
                            Accept
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleRespondRequest(f.friendship_id || '', 'declined')}
                            disabled={!f.friendship_id}
                            className="text-[11px] text-[#0A0A0A] border-neutral-200 hover:border-[#FF8832] hover:text-[#FF8832] px-3 py-1.5"
                          >
                            Decline
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Accepted friends */}
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-2">
                  Friends
                </p>
                {(friends ?? []).length === 0 ? (
                  <p className="text-[12px] text-[#0A0A0A]/50 text-center py-4">
                    No friends yet. Send a friend request from a traveler's profile in World Chat.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {friends.map((f) => (
                      <div
                        key={f.user_id}
                        className="flex items-center gap-3 p-3 rounded-xl border border-neutral-200 bg-[#FFFFFF] cursor-pointer hover:bg-[#FFF4EA] transition-colors"
                        onClick={() => {
                          setDmFriend(f);
                          setFriendsDrawerOpen(false);
                        }}
                      >
                        <Avatar name={f.display_name} src={f.avatar_url || undefined} size="sm" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-[#0A0A0A] truncate">
                            {f.display_name}
                          </p>
                          {f.home_city && (
                            <p className="text-[11px] text-[#0A0A0A]/60">{f.home_city}</p>
                          )}
                        </div>
                        <MessageCircle size={14} className="text-[#FF8832] shrink-0" />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-2">
                <Button
                  onClick={() => setFriendsDrawerOpen(true)}
                  className="w-full bg-[#FF8832] text-white border-[#E8741F] text-sm font-semibold hover:bg-[#E8741F]"
                >
                  Open Connections Drawer
                </Button>
              </div>
            </div>
          </div>

          {/* Card 2 — My Trip Rooms & Safety Rules */}
          <div className="bg-[#FFFFFF] border border-neutral-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-neutral-200 bg-[#FFFFFF]">
              <h3 className="font-bold text-[#0A0A0A]">My Trip Rooms &amp; Safety Rules</h3>
            </div>
            <div className="p-4 space-y-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-2">
                  Active trip rooms
                </p>
                {(userTrips ?? []).length === 0 ? (
                  <p className="text-[12px] text-[#0A0A0A]/50 text-center py-4 text-sm">
                    No active trip rooms yet. Create a trip to start a room.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {userTrips.map((trip) => (
                      <div
                        key={trip.id}
                        className="flex items-center justify-between gap-2 p-3 rounded-xl border border-neutral-200 bg-[#FFFFFF]"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-[#0A0A0A] truncate">
                            {trip.title}
                          </p>
                          <p className="text-[11px] text-[#0A0A0A]/60">
                            {trip.destination}
                          </p>
                        </div>
                        <Link
                          href={`/trips/${trip.id}`}
                          className="text-xs font-semibold text-[#15803D] hover:underline"
                        >
                          Open
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-2">
                  Privacy guidelines
                </p>
                <ul className="space-y-2 text-sm text-[#0A0A0A]/85 leading-relaxed list-disc list-inside">
                  <li>
                    Emails &amp; phone numbers are never shared with other travelers.
                  </li>
                  <li>
                    Full profiles unlock only after photo, display name &amp; safety details are approved.
                  </li>
                  <li>
                    Friend &amp; follower connections require mutual acceptance.
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>

      {applyOpen && applyTripId && (
        <ApplyToJoinDialog
          open={applyOpen}
          onOpenChange={(open) => {
            setApplyOpen(open);
            if (!open) setApplyTripId(null);
          }}
          tripId={applyTripId}
          groupPreference={applyGroupPreference}
          onSuccess={handleApplicationSuccess}
        />
      )}

      {/* View another traveler's privacy-gated profile & safety card */}
      {viewingProfileUserId && (
        <TravelerProfileModal
          userId={viewingProfileUserId}
          open={Boolean(viewingProfileUserId)}
          onClose={() => setViewingProfileUserId(null)}
          onFriendChange={loadFriends}
        />
      )}

      {/* Friends & Requests drawer */}
      {friendsDrawerOpen && (
        <div
          className="fixed inset-0 z-[60] bg-[#0A0A0A]/40 backdrop-blur-sm"
          onClick={() => setFriendsDrawerOpen(false)}
        >
          <div
            className="fixed top-0 right-0 h-full w-full sm:w-96 bg-[#FFFFFF] shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
              <h3 className="font-bold text-[#0A0A0A]">Friends &amp; Requests</h3>
              <button
                type="button"
                onClick={() => setFriendsDrawerOpen(false)}
                className="p-1.5 rounded-lg text-[#0A0A0A]/50 hover:text-[#FF8832]"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <div className="overflow-y-auto flex-1 p-4 space-y-6">
              {/* Incoming requests */}
              <div>
                <h4 className="text-[11px] uppercase tracking-wider font-semibold text-neutral-500 mb-3">
                  Friend requests
                </h4>
                {(incomingRequests ?? []).length === 0 ? (
                  <p className="text-[12px] text-[#0A0A0A]/50 text-center py-4">
                    No pending friend requests.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {incomingRequests.map((f) => (
                      <div
                        key={f.user_id}
                        className="flex items-center gap-3 p-3 rounded-xl border border-neutral-200 bg-[#FFFFFF]"
                      >
                        <Avatar name={f.display_name} src={f.avatar_url || undefined} size="sm" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-[#0A0A0A] truncate">
                            {f.display_name}
                          </p>
                          {f.home_city && (
                            <p className="text-[11px] text-[#0A0A0A]/60">{f.home_city}</p>
                          )}
                        </div>
                        <div className="flex gap-1">
                          <Button
                            size="sm"
                            onClick={() => handleRespondRequest(f.friendship_id || '', 'accepted')}
                            disabled={!f.friendship_id}
                            className="flex-1 bg-[#15803D] text-white text-[11px] border-[#116B33] hover:bg-[#116B33] px-3 py-1.5"
                          >
                            Accept
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleRespondRequest(f.friendship_id || '', 'declined')}
                            disabled={!f.friendship_id}
                            className="text-[11px] text-[#0A0A0A] border-neutral-200 hover:border-[#FF8832] hover:text-[#FF8832] px-3 py-1.5"
                          >
                            Decline
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Accepted friends */}
              <div>
                <h4 className="text-[11px] uppercase tracking-wider font-semibold text-neutral-500 mb-3">
                  Friends
                </h4>
                {(friends ?? []).length === 0 ? (
                  <p className="text-[12px] text-[#0A0A0A]/50 text-center py-4">
                    No friends yet. Send a friend request from a traveler's profile in World Chat.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {friends.map((f) => (
                      <div
                        key={f.user_id}
                        className="flex items-center gap-3 p-3 rounded-xl border border-neutral-200 bg-[#FFFFFF] cursor-pointer hover:bg-[#FFF4EA] transition-colors"
                        onClick={() => {
                          setDmFriend(f);
                          setFriendsDrawerOpen(false);
                        }}
                      >
                        <Avatar name={f.display_name} src={f.avatar_url || undefined} size="sm" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-[#0A0A0A] truncate">
                            {f.display_name}
                          </p>
                          {f.home_city && (
                            <p className="text-[11px] text-[#0A0A0A]/60">{f.home_city}</p>
                          )}
                        </div>
                        <MessageCircle size={14} className="text-[#FF8832] shrink-0" />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Outgoing requests */}
              <div>
                <h4 className="text-[11px] uppercase tracking-wider font-semibold text-neutral-500 mb-3">
                  Requests sent
                </h4>
                {(outgoingRequests ?? []).length === 0 ? (
                  <p className="text-[12px] text-[#0A0A0A]/50 text-center py-4">
                    No outgoing requests.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {outgoingRequests.map((f) => (
                      <div key={f.user_id} className="flex items-center gap-3 p-3 rounded-xl border border-neutral-200 bg-[#FFFFFF]">
                        <Avatar name={f.display_name} src={f.avatar_url || undefined} size="sm" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-[#0A0A0A] truncate">
                            {f.display_name}
                          </p>
                          <p className="text-[11px] text-[#0A0A0A]/50">Pending…</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 1-on-1 direct message panel */}
      {dmFriend && (
        <div
          className="fixed inset-0 z-[60] bg-[#0A0A0A]/40 backdrop-blur-sm"
          onClick={() => setDmFriend(null)}
        >
          <div
            className="fixed top-0 right-0 h-full w-full sm:w-96 bg-[#FFFFFF] shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setDmFriend(null)}
                className="flex items-center gap-1 p-1.5 rounded-lg text-[#0A0A0A]/50 hover:text-[#FF8832]"
              >
                <ArrowRight className="rotate-180 shrink-0" size={16} /> Back
              </button>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-[#0A0A0A] truncate">{dmFriend.display_name}</p>
                <p className="text-[11px] text-[#0A0A0A]/60">
                  Direct message <span className="w-1.5 h-1.5 rounded-full bg-[#15803D] ml-1" />
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDmFriend(null)}
                className="p-1.5 rounded-lg text-[#0A0A0A]/50 hover:text-[#FF8832]"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3 pr-2">
              {(dmMessages ?? []).length === 0 ? (
                <div className="flex flex-col items-center justify-center h-48 text-[#0A0A0A]/50">
                  <MessageCircle size={28} className="mb-2 opacity-60" />
                  <p className="text-[12px]">No messages yet. Say hello!</p>
                </div>
              ) : (
                <>
                  {dmMessages.map((m) => (
                    <div
                      key={m.id}
                      className={`max-w-[80%] rounded-xl p-3 text-sm ${
                        m.sender_id === user?.id
                          ? 'ml-auto bg-[#FFFFFF] border-[#FF8832] text-[#0A0A0A]'
                          : 'mr-auto bg-[#FFFFFF] border-neutral-200 text-[#0A0A0A]'
                      }`}
                    >
                      <p className="leading-relaxed whitespace-pre-wrap break-words">{m.body}</p>
                      <p className="text-[10px] text-[#0A0A0A]/50 mt-1 text-right">
                        {new Date(m.created_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                  ))}
                  <div ref={dmEndRef} />
                </>
              )}
            </div>
            <form onSubmit={handleDmSend} className="p-4 border-t border-neutral-200">
              <div className="flex gap-2">
                <input
                  value={dmText}
                  onChange={(e) => setDmText(e.target.value)}
                  placeholder="Message…"
                  className="flex-1 px-4 py-2.5 rounded-xl border border-neutral-200 bg-[#FFFFFF] text-[#0A0A0A] focus:ring-2 focus:ring-[#FF8832] outline-none"
                  disabled={dmPosting}
                />
                <Button
                  type="submit"
                  disabled={dmPosting || !dmText.trim()}
                  isLoading={dmPosting}
                  className="px-4 bg-[#FF8832] text-white border-[#E8741F] hover:bg-[#E8741F]"
                >
                  Send
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Inner component that resolves the viewer's role for a trip invite before
 * rendering the bubble. Keeps the async role lookup out of the list render.
 */
function CommunityMessageRoleBubble({
  message,
  tripId,
  user,
  onApply,
  onViewProfile,
}: {
  message: CommunityMessage;
  tripId: string;
  user: User;
  onApply: (tripId: string, preference?: GroupPreference) => void;
  onViewProfile: (senderId: string) => void;
}) {
  const [role, setRole] = useState<UserRole>('visitor');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const r = await (async () => {
        if (tripId) {
          try {
            const trip = await api.getTrip(tripId);
            if (trip.owner_id === user.id) return 'host';
            return 'member';
          } catch {
            return 'visitor';
          }
        }
        return 'visitor';
      })();
      if (!cancelled) setRole(r);
    })();
    return () => {
      cancelled = true;
    };
  }, [tripId, user]);

  return (
    <CommunityMessageBubble
      message={message}
      userRole={role}
      onApply={onApply}
      onViewProfile={onViewProfile}
    />
  );
}
