'use client';

import React, { useState } from 'react';
import type { Activity } from '@/types/api';
import { getCategoryStyle, formatTime12h, formatDuration, formatINR } from '@/lib/category-styles';
import { MapPin, Trash2, Clock, AlertTriangle, Navigation } from 'lucide-react';
import { googleMapsUrl } from '@/lib/maps';
import { ActivityReactions } from '@/components/workspace/activity-reactions';
import { RatingStars } from '@/components/workspace/rating-stars';
import { ConflictIndicator } from '@/components/workspace/conflict-indicator';
import { CrowdBadge } from '@/components/workspace/crowd-radar';
import { RoleGate } from '@/components/workspace/role-gate';

interface ActivityCardProps {
  activity: Activity;
  onVote: (activityId: string, value: 1 | -1) => void;
  onDelete?: (id: string) => void;
  position?: number;
  isSelected?: boolean;
  onSelect?: (id: string) => void;
  isOutdoors?: boolean;
  isRiskyDay?: boolean;
  conflict?: { reason?: string } | null;
  userRole?: string;
}

export const ActivityCard: React.FC<ActivityCardProps> = ({
  activity,
  onVote,
  onDelete,
  position,
  isSelected = false,
  onSelect,
  isOutdoors = false,
  isRiskyDay = false,
  conflict,
  userRole = 'owner',
}) => {
  const [voting, setVoting] = useState(false);
  const cat = getCategoryStyle(activity.category);
  const userVote = activity.user_vote ?? 0;
  const net = activity.score ?? 0;
  const duration = formatDuration(activity.duration_min);

  const handleVote = (value: 1 | -1) => {
    if (voting) return;
    setVoting(true);
    onVote(activity.id, value);
    window.setTimeout(() => setVoting(false), 250);
  };

  return (
    <div className="group relative flex gap-3" data-activity-id={activity.id}>
      <div className="flex flex-col items-center pt-1.5">
        <span
          className="w-3 h-3 rounded-full border-2 bg-white z-10"
          style={{ borderColor: isSelected ? cat.hex : '#D6D3D1' }}
        />
      </div>
      <div
        onClick={() => onSelect?.(activity.id)}
        className={`flex-1 min-w-0 bg-white border rounded-xl px-3.5 py-3 transition-all cursor-pointer shadow-subtle ${
          isSelected
            ? 'border-terracotta-400 ring-2 ring-terracotta-100 shadow-card'
            : 'border-ink-200 hover:border-ink-300 hover:shadow-card'
        }`}
      >
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-ink-900 tabular-nums">
            <Clock size={12} className="text-ink-400" />
            {formatTime12h(activity.start_time)}
          </span>
          {duration && (
            <span className="text-[11px] font-medium text-ink-500 bg-sand-100 border border-sand-200 rounded-full px-2 py-px">
              {duration}
            </span>
          )}
          <span className={`inline-flex items-center gap-1 text-[11px] font-semibold rounded-full px-2 py-px border ${cat.badgeClass}`}>
            <span>{cat.emoji}</span>
            {cat.label}
          </span>
          <CrowdBadge activityId={activity.id} />
          {conflict && <ConflictIndicator conflict={conflict} />}
          {activity.location_unverified && (
            <span title="Location not verified" className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2 py-px">
              <AlertTriangle size={10} />Unverified
            </span>
          )}
          {isOutdoors && isRiskyDay && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2 py-px">
              <AlertTriangle size={10} />Rain risk
            </span>
          )}
          {onDelete && (
            <RoleGate role={userRole} required={['owner', 'editor']}>
              <button
                onClick={(e) => { e.stopPropagation(); onDelete(activity.id); }}
                title="Remove activity"
                className="ml-auto opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded-md text-ink-400 hover:text-terracotta-600 hover:bg-terracotta-50"
              >
                <Trash2 size={13} />
              </button>
            </RoleGate>
          )}
        </div>
        <h4 className={`mt-2 font-semibold text-[15px] leading-snug text-ink-900 ${isSelected ? 'text-terracotta-700' : ''}`}>
          {position !== undefined && <span className="text-ink-400 font-normal mr-1">{position}.</span>}
          {activity.name}
        </h4>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-600">
          <span
            title="Exact location"
            className="inline-flex max-w-full items-center gap-1 rounded-full border border-forest-100 bg-forest-50 px-2 py-0.5 text-[12px] font-medium text-forest-700"
          >
            <MapPin size={12} className="shrink-0 text-forest-500" />
            <span className="truncate">{activity.location_name || 'Address unavailable'}</span>
          </span>
          <a
            href={googleMapsUrl(activity)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            aria-label={`Open ${activity.name} in Google Maps`}
            className="inline-flex items-center gap-1 rounded-full border border-forest-500 bg-gradient-to-r from-forest-500 to-forest-400 px-2.5 py-1 text-[11px] font-semibold text-white shadow-subtle transition-transform hover:-translate-y-0.5 hover:from-forest-600 hover:to-forest-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-500"
          >
            <Navigation size={12} /> Navigate
          </a>
          {activity.estimated_cost_minor > 0 && (
            <span className="font-medium tabular-nums text-ink-700">
              {formatINR(activity.estimated_cost_minor, 'INR')}
            </span>
          )}
        </div>
        {activity.notes && (
          <p className="mt-1.5 text-[12.5px] text-ink-500 leading-relaxed line-clamp-2">{activity.notes}</p>
        )}
        <div className="mt-2.5">
          <div className={`inline-flex items-center gap-1 rounded-full border text-xs font-semibold tabular-nums select-none ${
            userVote === 1
              ? 'border-forest-100 bg-forest-50 text-forest-600'
              : userVote === -1
              ? 'border-terracotta-200 bg-terracotta-50 text-terracotta-700'
              : 'border-ink-200 bg-sand-100 text-ink-700'
          }`}>
            <button
              onClick={(e) => { e.stopPropagation(); handleVote(1); }}
              title="Upvote"
              className={`px-2 py-0.5 rounded-full transition-colors ${
                userVote === 1 ? 'text-forest-600 bg-forest-50' : 'hover:bg-white/70 hover:text-forest-600'
              }`}
            >
              ▲
            </button>
            <span className="min-w-[1.75rem] text-center">{net}</span>
            <button
              onClick={(e) => { e.stopPropagation(); handleVote(-1); }}
              title="Downvote"
              className={`px-2 py-0.5 rounded-full transition-colors ${
                userVote === -1 ? 'text-terracotta-700 bg-terracotta-100' : 'hover:bg-white/70 hover:text-terracotta-700'
              }`}
            >
              ▼
            </button>
          </div>
          <span className="ml-2 text-[10.5px] uppercase tracking-wider text-ink-400 font-medium">group vote</span>
        </div>
        <ActivityReactions activityId={activity.id} />
        <div className="mt-1 flex justify-end">
          <RatingStars activityId={activity.id} initialRating={0} />
        </div>
      </div>
    </div>
  );
}



