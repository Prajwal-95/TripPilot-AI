'use client';

import React, { useCallback, useState } from 'react';
import Link from 'next/link';
import { MapPin, Users, Sparkles, ExternalLink, CheckCircle2, Clock, ShieldCheck, UserCheck, UsersRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/avatar';
import type { CommunityMessage, CommunityTripInvite, GroupPreference } from '@/types/api';
import { TravelerProfileModal } from '@/components/profile/TravelerProfileModal';

function parseInviteSnapshot(message: CommunityMessage): CommunityTripInvite | null {
  if (message.message_type !== 'trip_invite') return null;
  try {
    const parsed = JSON.parse(message.content) as Partial<CommunityTripInvite> & { custom_message?: string };
    return {
      trip_id: parsed.trip_id ?? message.trip_id ?? '',
      title: parsed.title ?? '',
      destination: parsed.destination ?? '',
      start_date: parsed.start_date ?? '',
      end_date: parsed.end_date ?? '',
      travelers: typeof parsed.travelers === 'number' ? parsed.travelers : 1,
      budget_minor: typeof parsed.budget_minor === 'number' ? parsed.budget_minor : 0,
      currency: parsed.currency ?? 'USD',
      owner_id: parsed.owner_id ?? '',
      owner_name: parsed.owner_name ?? message.sender_name,
      group_preference: parsed.group_preference ?? 'both',
    } as CommunityTripInvite;
  } catch {
    return null;
  }
}

function formatDateRange(start: string, end: string): string {
  const s = new Date(`${start}T00:00:00`);
  const e = new Date(`${end}T00:00:00`);
  const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
  return `${s.toLocaleDateString('en-US', opts)} – ${e.toLocaleDateString('en-US', opts)}`;
}

function formatCost(minor: number, currency: string): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format((minor || 0) / 100);
}

const DEST_GRADIENTS = [
  'from-[#FF8832] via-[#FFA15C] to-[#15803D]',
  'from-[#15803D] via-[#3E9E63] to-[#FF8832]',
  'from-[#FFF4EA] via-[#FFE6D0] to-[#FFC99A]',
  'from-[#EAF6EE] via-[#CDE9D6] to-[#9FD3AF]',
];

function gradientFor(seed: string): string {
  let h = 0;
  for (let i = 0; i < (seed || '').length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return DEST_GRADIENTS[h % DEST_GRADIENTS.length];
}

interface TripInviteCardProps {
  message: CommunityMessage;
  userRole: 'host' | 'member' | 'visitor' | 'applicant' | 'accepted';
  onApply?: (tripId: string, preference?: GroupPreference) => void;
}

const GROUP_PREFERENCE_META: Record<
  string,
  { label: string; variant: 'forest' | 'terracotta' | 'default' | 'neutral'; Icon: typeof ShieldCheck }
> = {
  ladies_only: { label: 'Ladies Only', variant: 'terracotta', Icon: ShieldCheck },
  gents_only: { label: 'Gents Only', variant: 'forest', Icon: UserCheck },
  both: { label: 'Both Allowed', variant: 'default', Icon: UsersRound },
};

export function GroupPreferenceBadge({ preference }: { preference?: string }) {
  const meta = GROUP_PREFERENCE_META[preference ?? 'both'] ?? GROUP_PREFERENCE_META.both;
  const { Icon } = meta;
  return (
    <Badge variant={meta.variant} size="sm">
      <Icon size={12} className="shrink-0" /> {meta.label}
    </Badge>
  );
}

export function TripInviteCard({ message, userRole, onApply }: TripInviteCardProps) {
  const snapshot = parseInviteSnapshot(message);
  const [profileUserId, setProfileUserId] = useState<string | null>(null);

  const isHost = userRole === 'host';
  const isMember = userRole === 'member' || userRole === 'accepted';
  const isApplicant = userRole === 'applicant';

  const durationDays = snapshot && snapshot.start_date && snapshot.end_date
    ? Math.max(1, Math.ceil((new Date(snapshot.end_date).getTime() - new Date(snapshot.start_date).getTime()) / (1000 * 60 * 60 * 24)) + 1)
    : null;

  if (!snapshot) {
    return (
      <div className="glass-card p-4 border border-ink-200 rounded-xl">
        <div className="flex items-start gap-3">
          <Avatar name={message.sender_name} src={message.sender_avatar || undefined} size="sm" />
          <div className="flex-1 min-w-0">
            <p className="text-sm text-ink-900">{message.content}</p>
            <span className="text-xs text-ink-400">{new Date(message.created_at).toLocaleString()}</span>
          </div>
        </div>
      </div>
    );
  }

  const groupMeta = GROUP_PREFERENCE_META[snapshot.group_preference ?? 'both'] ?? GROUP_PREFERENCE_META.both;
  const GroupIcon = groupMeta.Icon;

  return (
    <div className="group relative overflow-hidden rounded-2xl border border-ink-200/70 bg-white shadow-subtle transition-all duration-200 hover:-translate-y-1 hover:shadow-card hover:border-terracotta-500/40">
      {/* Destination banner */}
      <div className={`relative h-24 bg-gradient-to-br ${gradientFor(snapshot.destination)} p-4`}>
        <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-ink-800 shadow-sm">
          {snapshot.start_date && snapshot.end_date ? formatDateRange(snapshot.start_date, snapshot.end_date).toUpperCase() : 'DATES TBA'}
        </span>
        <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-ink-900/70 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur-sm">
          <GroupIcon size={11} /> {groupMeta.label}
        </span>
        {isHost && (
          <span className="absolute bottom-3 left-4 rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-terracotta-700 shadow-sm">
            Your trip
          </span>
        )}
        {!isHost && (
          <span className="absolute bottom-3 left-4 rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-ink-700 shadow-sm">
            Community invite
          </span>
        )}
      </div>

      {/* Body */}
      <div className="p-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => snapshot.owner_id && setProfileUserId(snapshot.owner_id)}
            className="shrink-0 rounded-full focus:outline-none focus:ring-2 focus:ring-terracotta-400"
            aria-label="View host traveler profile"
          >
            <Avatar name={snapshot.owner_name ?? message.sender_name} size="sm" />
          </button>
          <h3 className="min-w-0 flex-1 truncate text-base font-bold text-ink-900">{snapshot.title}</h3>
        </div>
        <p className="mt-1 flex items-center gap-1 text-xs text-ink-500">
          <MapPin size={12} className="shrink-0 text-terracotta-500" /> <span className="truncate">{snapshot.destination}</span>
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-500">
          <span className="inline-flex items-center gap-1">
            <Users size={13} className="text-forest-500" /> {snapshot.travelers} traveler{snapshot.travelers === 1 ? '' : 's'}
          </span>
          {durationDays && (
            <span className="inline-flex items-center gap-1">
              <Clock size={13} className="text-amber-500" /> {durationDays} day{durationDays === 1 ? '' : 's'}
            </span>
          )}
          <span className="inline-flex items-center rounded-full bg-terracotta-50 px-2.5 py-1 text-xs font-bold text-terracotta-700">
            {formatCost(snapshot.budget_minor, snapshot.currency)}
          </span>
        </div>

        {snapshot.custom_message && (
          <p className="mt-3 text-sm italic text-ink-500">{snapshot.custom_message}</p>
        )}

        <div className="mt-4 flex-1" />

        {!isMember && !isApplicant && onApply ? (
          <Button
            onClick={() => onApply(snapshot.trip_id, snapshot.group_preference)}
            className="w-full justify-center gap-1.5 bg-gradient-to-r from-terracotta-500 to-terracotta-400 text-white hover:from-terracotta-600 hover:to-terracotta-500"
          >
            <Sparkles size={15} className="shrink-0" /> Request to Join
          </Button>
        ) : isApplicant ? (
          <Badge variant="amber" size="sm" className="w-full justify-center py-1.5">
            <Clock size={12} className="shrink-0" /> Application pending
          </Badge>
        ) : isMember ? (
          <Badge variant="forest" size="sm" className="w-full justify-center py-1.5">
            <CheckCircle2 size={12} className="shrink-0" /> Accepted — Open Workspace
          </Badge>
        ) : (
          <Link
            href={`/trips/${snapshot.trip_id}`}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-terracotta-500 to-terracotta-400 px-4 py-2.5 text-sm font-bold text-white shadow-card transition-all hover:from-terracotta-600 hover:to-terracotta-500"
          >
            <ExternalLink size={14} /> Open Workspace
          </Link>
        )}
      </div>

      {profileUserId && (
        <TravelerProfileModal
          userId={profileUserId}
          open={Boolean(profileUserId)}
          onClose={() => setProfileUserId(null)}
        />
      )}
    </div>
  );
}

interface CommunityMessageBubbleProps {
  message: CommunityMessage;
  userRole: 'host' | 'member' | 'visitor' | 'applicant' | 'accepted';
  onApply?: (tripId: string, preference?: GroupPreference) => void;
  /** Open the viewer's profile & safety modal for the message sender. */
  onViewProfile?: (senderId: string) => void;
  /** True when the bubble belongs to the current viewer (own message). */
  isMine?: boolean;
}

export function CommunityMessageBubble({
  message,
  userRole,
  onApply,
  onViewProfile,
  isMine = false,
}: CommunityMessageBubbleProps) {
  const isInvite = message.message_type === 'trip_invite';
  const viewSender = () => {
    if (message.sender_id && onViewProfile) onViewProfile(message.sender_id);
  };
  return (
    <div className="flex items-start gap-3 animate-fade-in">
      <button
        type="button"
        onClick={viewSender}
        aria-label={`View ${message.sender_name}'s profile`}
        className="shrink-0 p-1 mt-0.5 rounded-full transition-colors hover:bg-[#FFF4EA]"
      >
        <Avatar
          name={message.sender_name}
          src={message.sender_avatar_url || message.sender_avatar || undefined}
          size="sm"
          className="mt-0.5 shrink-0"
        />
      </button>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 mb-1">
          <button
            type="button"
            onClick={viewSender}
            aria-label={`View ${message.sender_name}'s profile`}
            className="text-xs font-bold text-[#0A0A0A] hover:underline hover:text-[#FF8832] transition-colors"
          >
            {message.sender_name}
          </button>
          <span className="text-[10px] text-[#0A0A0A]/60">{new Date(message.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
        </div>
        {isInvite ? (
          <TripInviteCard message={message} userRole={userRole} onApply={onApply} />
        ) : (
          <div
            className={`p-4 rounded-xl border text-[#0A0A0A] font-medium leading-relaxed whitespace-pre-wrap break-words min-w-[60px] ${isMine ? 'border-[#FF8832] bg-[#FFFFFF]' : 'border-neutral-200 bg-[#FFFFFF]'}`}
          >
            {message.content}
          </div>
        )}
      </div>
    </div>
  );
}
