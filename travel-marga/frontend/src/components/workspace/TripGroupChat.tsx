'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MessageCircle,
  X,
  Send,
  Loader2,
  ShieldCheck,
  Lock,
  Crown,
  Users,
  BarChart2,
} from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import { createBrowserClient } from '@/lib/supabase';
import { useAuth } from '@/context/auth-context';
import { TripPollsPanel } from '@/components/workspace/TripPollsPanel';
import { MeetupPinBanner } from '@/components/workspace/MeetupPinBanner';
import type { GroupChatMember, GroupChatMessage } from '@/types/api';

interface TripGroupChatProps {
  tripId: string;
  /** Viewer is a member (owner/host/editor/member) and may open the chat. */
  isMember: boolean;
  /** Whether the current user is the trip owner (may close any poll). */
  isOwner?: boolean;
  /** Trip destination — used for the meetup walking-directions fallback. */
  destination?: string;
  /** Controlled open state. When provided, the floating launcher is hidden and
   *  the parent (e.g. the Trip Workspace Sidebar) owns visibility. */
  open?: boolean;
  /** Called when the drawer requests to close (controlled mode). */
  onClose?: () => void;
}

const MEMBER_ROLE_LABEL: Record<string, string> = {
  owner: 'Host',
  host: 'Host',
  editor: 'Editor',
  member: 'Member',
  viewer: 'Viewer',
};

/**
 * Private, members-only trip group chat drawer.
 *
 * Loads history + member list through the backend (which enforces membership),
 * subscribes to Supabase Realtime ``postgres_changes`` on ``trip_group_messages``
 * filtered to this trip, and shows an unread badge when messages arrive while
 * the drawer is closed.
 */
export function TripGroupChat({ tripId, isMember, isOwner = false, destination, open: controlledOpen, onClose }: TripGroupChatProps) {
  const { user } = useAuth();
  const supabase = useMemo(() => createBrowserClient(), []);
  const channelRef = useRef<any>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const lastReadRef = useRef<number>(0);

  const isControlled = controlledOpen !== undefined;
  const [internalOpen, setInternalOpen] = useState(false);
  const open = isControlled ? !!controlledOpen : internalOpen;
  const setOpen = (next: boolean) => {
    if (isControlled) {
      if (!next) onClose?.();
    } else {
      setInternalOpen(next);
    }
  };
  const [loading, setLoading] = useState(false);
  const [posting, setPosting] = useState(false);
  const [messages, setMessages] = useState<GroupChatMessage[]>([]);
  const [members, setMembers] = useState<GroupChatMember[]>([]);
  const [draft, setDraft] = useState('');
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pollFormOpen, setPollFormOpen] = useState(false);

  // ---- Initial load -------------------------------------------------------
  const load = useCallback(async () => {
    if (!isMember) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getTripGroupChat(tripId);
      setMessages(Array.isArray(data.messages) ? data.messages : []);
      setMembers(Array.isArray(data.members) ? data.members : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load group chat.');
    } finally {
      setLoading(false);
    }
  }, [tripId, isMember]);

  useEffect(() => {
    load();
  }, [load]);

  // ---- Realtime subscription ---------------------------------------------
  useEffect(() => {
    if (!isMember || !user) return;

    const channel = supabase
      .channel(`trip-group-chat-${tripId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'trip_group_messages',
          filter: `trip_id=eq.${tripId}`,
        },
        (payload: any) => {
          const msg = payload.new as GroupChatMessage;
          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
          const ts = new Date(msg.created_at).getTime();
          if (!open && ts > lastReadRef.current) {
            setUnread((n) => n + 1);
          }
        }
      )
      .subscribe();

    channelRef.current = channel;
    return () => {
      supabase.removeChannel(channel);
    };
  }, [isMember, user, supabase, tripId, open]);

  // ---- Scroll + mark read when open --------------------------------------
  useEffect(() => {
    if (open) {
      setUnread(0);
      lastReadRef.current = Date.now();
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages.length]);

  // ---- Post a message -----------------------------------------------------
  const handleSend = useCallback(async () => {
    const text = draft.trim();
    if (!text || posting) return;
    setPosting(true);
    try {
      const saved = await api.postTripGroupChatMessage(tripId, text);
      setMessages((prev) => (prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]));
      setDraft('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setPosting(false);
    }
  }, [draft, posting, tripId]);

  if (!isMember) return null;

  const memberCount = members.length;
  const myRole = members.find((m) => m.user_id === user?.id)?.role;
  const canEditMeetup = isOwner || (myRole ? ['owner', 'host', 'editor'].includes(myRole) : false);

  return (
    <>
      {/* Floating launcher with unread / member-count badge (hidden in
          controlled mode — the sidebar owns the trigger then). */}
      {!isControlled && (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-6 right-6 z-40 flex items-center gap-2 px-4 py-3 rounded-full bg-terracotta-600 text-white shadow-lg hover:bg-terracotta-700 transition-colors"
        aria-label="Open trip group chat"
      >
        <MessageCircle size={20} className="shrink-0" />
        <span className="text-sm font-medium">Group Chat</span>
        {unread > 0 ? (
          <span className="ml-1 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-white text-terracotta-700 text-[10px] font-bold">
            {unread > 99 ? '99+' : unread}
          </span>
        ) : memberCount > 0 ? (
          <span className="ml-1 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-white/20 text-[10px] font-semibold">
            {memberCount}
          </span>
        ) : null}
      </button>
      )}

      {/* Drawer */}
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="absolute inset-0 bg-ink-900/30 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />
          <div
            className="relative h-full w-full max-w-md bg-white shadow-2xl flex flex-col animate-fade-in"
            role="dialog"
            aria-modal="true"
            aria-label="Trip group chat"
          >
            {/* Header: member list + privacy indicator */}
            <div className="px-4 py-3 border-b border-ink-100">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <MessageCircle size={18} className="text-terracotta-600" />
                  <h2 className="font-semibold text-ink-900">Trip Group Chat</h2>
                </div>
                <button
                  onClick={() => setOpen(false)}
                  className="text-ink-400 hover:text-ink-700 p-1"
                  aria-label="Close group chat"
                >
                  <X size={20} />
                </button>
              </div>
              <div className="flex items-center gap-2 mt-1 text-[11px] text-ink-500">
                <Lock size={11} className="text-forest-500 shrink-0" />
                <span>Private — visible only to trip members</span>
                <span className="inline-flex items-center gap-1 ml-auto">
                  <Users size={11} className="shrink-0" /> {memberCount}
                </span>
              </div>

              {/* Member chips */}
              {members.length > 0 && (
                <div className="flex gap-1.5 overflow-x-auto mt-2 pb-1">
                  {members.map((m) => (
                    <div
                      key={m.user_id}
                      className="flex items-center gap-1 shrink-0 pl-1 pr-2 py-0.5 rounded-full border border-ink-100 bg-ink-50"
                    >
                      <Avatar name={m.display_name || 'Traveler'} src={m.avatar_url || undefined} size="sm" />
                      <span className="text-[10px] text-ink-700 max-w-[80px] truncate">
                        {m.display_name || 'Traveler'}
                      </span>
                      {(m.role === 'owner' || m.role === 'host') && (
                        <Crown size={10} className="text-amber-500 shrink-0" />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Meetup Point & Live Countdown pin */}
            <div className="px-4 pt-3">
              <MeetupPinBanner
                tripId={tripId}
                destination={destination}
                canEdit={canEditMeetup}
                currentUserId={user?.id}
                compact
              />
            </div>

            {/* Interactive group polls */}
            <TripPollsPanel
              tripId={tripId}
              currentUserId={user?.id}
              isOwner={isOwner}
              formOpen={pollFormOpen}
              onCloseForm={() => setPollFormOpen(false)}
            />

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
              {loading ? (
                <div className="flex items-center justify-center h-full text-ink-400">
                  <Loader2 className="w-5 h-5 animate-spin" />
                </div>
              ) : error ? (
                <div className="text-sm text-terracotta-600 text-center mt-6">{error}</div>
              ) : messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-ink-400">
                  <ShieldCheck size={28} className="mb-2 opacity-60" />
                  <p className="text-sm">No messages yet. Say hi to your group!</p>
                </div>
              ) : (
                messages.map((m) => {
                  const mine = m.sender_id === user?.id;
                  return (
                    <div
                      key={m.id}
                      className={`flex items-start gap-2 ${mine ? 'flex-row-reverse' : ''}`}
                    >
                      <Avatar
                        name={m.sender_name || 'Traveler'}
                        src={m.sender_avatar || undefined}
                        size="sm"
                        className="mt-0.5 shrink-0"
                      />
                      <div className={`max-w-[75%] ${mine ? 'items-end' : 'items-start'} flex flex-col`}>
                        <span className="text-[10px] text-ink-400 mb-0.5">
                          {mine ? 'You' : m.sender_name}
                        </span>
                        <div
                          className={[
                            'px-3 py-2 rounded-xl text-sm leading-relaxed whitespace-pre-wrap break-words',
                            mine
                              ? 'bg-terracotta-600 text-white'
                              : 'bg-ink-50 text-ink-800 border border-ink-100',
                          ].join(' ')}
                        >
                          {m.content}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={endRef} />
            </div>

            {/* Composer */}
            <div className="border-t border-ink-100 p-3 flex items-end gap-2">
              <button
                type="button"
                onClick={() => setPollFormOpen((v) => !v)}
                aria-label="Create poll"
                title="Create poll"
                className={`shrink-0 p-2 rounded-xl border transition-colors ${
                  pollFormOpen
                    ? 'bg-terracotta-600 text-white border-terracotta-600'
                    : 'bg-white text-ink-500 border-ink-200 hover:text-terracotta-600 hover:border-terracotta-300'
                }`}
              >
                <BarChart2 size={18} />
              </button>
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="Message your group…"
                rows={1}
                className="flex-1 px-3 py-2 text-sm text-ink-900 bg-white border border-ink-200 rounded-xl focus:ring-2 focus:ring-terracotta-500 focus:border-transparent outline-none resize-none"
                disabled={posting}
              />
              <Button
                onClick={handleSend}
                disabled={posting || !draft.trim()}
                isLoading={posting}
                size="sm"
              >
                <Send size={16} />
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
