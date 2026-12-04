'use client';

import React, { useCallback, useState } from 'react';
import Link from 'next/link';
import { MapPin, Calendar, Users, Wallet, Sparkles, ExternalLink, CheckCircle2, Clock, ShieldCheck, UserCheck, UsersRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/avatar';
import type { CommunityMessage, CommunityTripInvite, GroupPreference } from '@/types/api';
import { useAuth } from '@/context/auth-context';
import { api } from '@/lib/api-client';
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
  const { user } = useAuth();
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

  return (
    <div className="glass-card border border-terracotta-200 rounded-xl p-4 relative overflow-hidden">
      {/* Host indicator ribbon */}
      {isHost && (
        <span className="absolute top-3 left-3 px-2 py-0.5 rounded text-[10px] font-semibold bg-terracotta-100 text-terracotta-700 border border-terracotta-200">
          Your trip
        </span>
      )}

      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={() => snapshot.owner_id && setProfileUserId(snapshot.owner_id)}
          className="shrink-0 rounded-full focus:outline-none focus:ring-2 focus:ring-terracotta-400"
          aria-label="View host traveler profile"
        >
          <Avatar name={snapshot.owner_name ?? message.sender_name} size="sm" />
        </button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <h3 className="font-semibold text-ink-900 text-sm">{snapshot.title}</h3>
            {snapshot.owner_id && snapshot.owner_id !== user?.id && (
              <button
                type="button"
                onClick={() => setProfileUserId(snapshot.owner_id)}
                className="inline-flex items-center gap-0.5 text-[11px] font-medium text-terracotta-600 hover:underline"
              >
                <ShieldCheck size={11} /> {snapshot.owner_name ?? 'Host'}
              </button>
            )}
            {isHost ? (
              <Badge variant="terracotta" size="sm">Hosted by you</Badge>
            ) : (
              <Badge variant="default" size="sm">Community invite</Badge>
            )}
            <GroupPreferenceBadge preference={snapshot.group_preference} />
          </div>
          <p className="text-sm text-ink-600 mb-2">
            <MapPin size={14} className="text-terracotta-500 shrink-0" /> {snapshot.destination}
          </p>

          <div className="grid grid-cols-2 gap-2 mb-3">
            <div className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-ink-100 bg-ink-50">
              <Calendar size={14} className="text-terracotta-500 shrink-0" />
              <span className="text-xs text-ink-700 leading-tight">{formatDateRange(snapshot.start_date, snapshot.end_date)}</span>
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-ink-100 bg-ink-50">
              <Users size={14} className="text-forest-500 shrink-0" />
              <span className="text-xs text-ink-700 leading-tight">{snapshot.travelers} traveler{snapshot.travelers === 1 ? '' : 's'}</span>
            </div>
            {durationDays && (
              <div className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-ink-100 bg-ink-50">
                <Clock size={14} className="text-amber-500 shrink-0" />
                <span className="text-xs text-ink-700 leading-tight">{durationDays} day{durationDays === 1 ? '' : 's'}</span>
              </div>
            )}
            <div className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-ink-100 bg-ink-50">
              <Wallet size={14} className="text-ink-500 shrink-0" />
              <span className="text-xs text-ink-700 leading-tight">{formatCost(snapshot.budget_minor, snapshot.currency)}</span>
            </div>
          </div>

          {snapshot.custom_message && (
            <p className="text-sm text-ink-500 italic mb-3">{snapshot.custom_message}</p>
          )}

          <div className="flex items-center justify-between gap-2">
            <Link
              href={`/trips/${snapshot.trip_id}`}
              className="inline-flex items-center gap-1 text-xs font-medium text-terracotta-600 hover:text-terracotta-700 hover:underline transition-colors"
            >
              <ExternalLink size={12} /> Preview trip
            </Link>
            {!isMember && !isApplicant && onApply ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onApply(snapshot.trip_id, snapshot.group_preference)}
                className="flex-shrink-0"
              >
                <Sparkles size={14} className="shrink-0" /> Apply to Join
              </Button>
            ) : isApplicant ? (
              <Badge variant="amber" size="sm">
                <Clock size={12} className="shrink-0" /> Application pending
              </Badge>
            ) : isMember ? (
              <Badge variant="forest" size="sm">
                <CheckCircle2 size={12} className="shrink-0" /> Accepted
              </Badge>
            ) : (
              <Badge variant="neutral" size="sm">Host trip</Badge>
            )}
          </div>
        </div>
      </div>

      {/* Subtle accent border accent */}
      <div className="absolute inset-0 bg-gradient-to-r from-terracotta-50/40 to-transparent pointer-events-none" />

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
}

export function CommunityMessageBubble({ message, userRole, onApply }: CommunityMessageBubbleProps) {
  const isInvite = message.message_type === 'trip_invite';

  return (
    <div className="flex items-start gap-3 animate-fade-in">
      <Avatar name={message.sender_name} src={message.sender_avatar || undefined} size="sm" className="mt-0.5 shrink-0" />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 mb-1">
          <span className="text-xs font-semibold text-ink-800">{message.sender_name}</span>
          <span className="text-[10px] text-ink-400">{new Date(message.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
        </div>
        {isInvite ? (
          <TripInviteCard message={message} userRole={userRole} onApply={onApply} />
        ) : (
          <div className="bg-[var(--surface-solid)] p-3 rounded-xl border border-ink-100 text-sm text-ink-800 leading-relaxed whitespace-pre-wrap break-words">
            {message.content}
          </div>
        )}
      </div>
    </div>
  );
}
