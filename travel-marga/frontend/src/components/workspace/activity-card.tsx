'use client';

import React, { useState, useRef, useEffect } from 'react';
import type { Activity, ActivityPriority } from '@/types/api';
import { getCategoryStyle, formatTime12h, formatDuration, formatINR } from '@/lib/category-styles';
import { MapPin, Trash2, Clock, AlertTriangle, RefreshCw, Sparkles, Pen, ChevronDown, GripVertical, ThumbsUp, ThumbsDown, Star } from 'lucide-react';
import { googleMapsUrl, hasCoordinates } from '@/lib/maps';
import { RatingStars } from '@/components/workspace/rating-stars';
import { ConflictIndicator } from '@/components/workspace/conflict-indicator';
import { CrowdBadge } from '@/components/workspace/crowd-radar';
import { RoleGate } from '@/components/workspace/role-gate';

interface ActivityCardProps {
  activity: Activity;
  onVote: (activityId: string, value: 1 | -1) => void;
  onDelete?: (id: string) => void;
  onReroll?: (activity: Activity, userFeedback?: string) => void;
  onMoveToDay?: (activityId: string, targetDayId: string) => void;
  onUpdateNotes?: (activityId: string, notes: string) => void;
  availableDays?: { id: string; label: string }[];
  position?: number;
  isSelected?: boolean;
  onSelect?: (id: string) => void;
  isOutdoors?: boolean;
  isRiskyDay?: boolean;
  conflict?: { reason?: string } | null;
  userRole?: string;
  isRerolling?: boolean;
  isDragging?: boolean;
  tally?: { upvotes: number; downvotes: number; user_vote: number };
  onUpdatePriority?: (activityId: string, priority: ActivityPriority) => void;
}

const PRIORITY_META: Record<ActivityPriority, { label: string; cls: string; next: ActivityPriority }> = {
  must_see: { label: 'Must-See', cls: 'bg-amber-50 text-amber-700 border-amber-200', next: 'flexible' },
  flexible: { label: 'Flexible', cls: 'bg-sky-50 text-sky-700 border-sky-200', next: 'optional' },
  optional: { label: 'Optional', cls: 'bg-slate-100 text-slate-600 border-slate-200', next: 'must_see' },
};

export const ActivityCard: React.FC<ActivityCardProps> = ({
  activity,
  onVote,
  onDelete,
  onReroll,
  onMoveToDay,
  onUpdateNotes,
  availableDays = [],
  position,
  isSelected = false,
  onSelect,
  isOutdoors = false,
  isRiskyDay = false,
  conflict,
  userRole = 'owner',
  isRerolling = false,
  isDragging = false,
  tally,
  onUpdatePriority,
}) => {
  const [voting, setVoting] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [notesValue, setNotesValue] = useState(activity.notes || '');
  const [showMoveMenu, setShowMoveMenu] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [showRerollFeedback, setShowRerollFeedback] = useState(false);
  const [rerollFeedback, setRerollFeedback] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);
  const rerollPopoverRef = useRef<HTMLDivElement>(null);
  const cat = getCategoryStyle(activity.category);
  const userVote = tally?.user_vote ?? activity.user_vote ?? 0;
  const upvotes = tally?.upvotes ?? (activity.score && activity.score > 0 ? activity.score : 0);
  const downvotes = tally?.downvotes ?? (activity.score && activity.score < 0 ? -activity.score : 0);
  const duration = formatDuration(activity.duration_min);

  const QUICK_FEEDBACK_OPTIONS = [
    { label: 'Cheaper', value: 'cheaper alternative' },
    { label: 'Indoor', value: 'indoor activity' },
    { label: 'Less crowded', value: 'less crowded option' },
    { label: 'Closer', value: 'closer to other activities' },
  ] as const;

  const handleVote = (value: 1 | -1) => {
    if (voting) return;
    setVoting(true);
    onVote(activity.id, value);
    window.setTimeout(() => setVoting(false), 250);
  };

  const handleNotesSave = () => {
    onUpdateNotes?.(activity.id, notesValue);
    setShowNotes(false);
  };

  const handleReroll = (e: React.MouseEvent) => {
    e.stopPropagation();
    setShowRerollFeedback(!showRerollFeedback);
  };

  const handleQuickFeedback = (feedback: string) => {
    setRerollFeedback(feedback);
    onReroll?.(activity, feedback);
    setShowRerollFeedback(false);
    setRerollFeedback('');
  };

  const handleCustomFeedback = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const feedback = rerollFeedback.trim();
    if (feedback) {
      onReroll?.(activity, feedback);
      setShowRerollFeedback(false);
      setRerollFeedback('');
    }
  };

  // Close popovers when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setShowMoveMenu(false);
      }
      if (rerollPopoverRef.current && !rerollPopoverRef.current.contains(event.target as Node)) {
        setShowRerollFeedback(false);
        setRerollFeedback('');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleMoveToDay = (e: React.MouseEvent, targetDayId: string) => {
    e.stopPropagation();
    onMoveToDay?.(activity.id, targetDayId);
    setShowMoveMenu(false);
  };

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (deleteConfirm) {
      onDelete?.(activity.id);
    } else {
      setDeleteConfirm(true);
      setTimeout(() => setDeleteConfirm(false), 3000);
    }
  };

  return (
    <div className={`group relative flex gap-3 ${isDragging ? 'opacity-50' : ''}`} data-activity-id={activity.id}>
      <div className="flex flex-col items-center pt-1.5">
        <span
          className="w-3 h-3 rounded-full border-2 bg-white z-10"
          style={{ borderColor: isSelected ? '#FF8832' : '#D4D4D4' }}
        />
        {!isDragging && (
          <button
            type="button"
            className="mt-1 p-1 -ml-1 rounded-md text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 transition-colors active:scale-90 no-print"
            aria-label="Drag to reorder"
            style={{ cursor: 'grab' }}
          >
            <GripVertical size={16} />
          </button>
        )}
      </div>
      <div
        onClick={() => !isDragging && onSelect?.(activity.id)}
        className={`flex-1 min-w-0 bg-white border rounded-xl px-4 py-3 transition-all cursor-pointer shadow-sm ${isDragging ? 'ring-2 ring-orange-500' : (
          isSelected
            ? 'border-orange-500 ring-2 ring-orange-500/30 shadow-sm'
            : 'border-neutral-300 hover:border-neutral-400 hover:shadow-md'
        )}`}
      >
        {/* Crisp horizontal grid: time/duration · title/address/note · category/priority/cost/actions */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
          {/* Left rail: Time & Duration */}
          <div className="flex shrink-0 items-center gap-2 lg:w-[104px] lg:flex-col lg:items-start lg:gap-1.5">
            <span className="inline-flex items-center gap-1 text-[13px] font-bold text-neutral-950 tabular-nums">
              <Clock size={12} className="text-neutral-400" />
              {formatTime12h(activity.start_time)}
            </span>
            {duration && (
              <span className="text-[11px] font-semibold text-neutral-700 bg-neutral-100 border border-neutral-200 rounded-full px-2 py-px">
                {duration}
              </span>
            )}
          </div>

          {/* Center: Title + Address + concise note */}
          <div className="min-w-0 flex-1">
            <h4 className={`font-bold text-[15px] leading-snug text-neutral-950 ${isSelected ? 'text-orange-700' : ''}`}>
              {position !== undefined && <span className="text-neutral-400 font-semibold mr-1">{position}.</span>}
              {activity.name}
            </h4>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-neutral-800">
              <span
                title="Exact location"
                className="inline-flex max-w-full items-center gap-1 rounded-full border border-neutral-300 bg-neutral-50 px-2 py-0.5 text-[12px] font-medium text-neutral-800"
              >
                <MapPin size={12} className="shrink-0 text-orange-600" />
                <span className="truncate">{activity.location_name || 'Address unavailable'}</span>
              </span>
              {activity.estimated_cost_minor > 0 && (
                <span className="font-semibold tabular-nums text-neutral-900">
                  {formatINR(activity.estimated_cost_minor, 'INR')}
                </span>
              )}
            </div>
            {activity.notes && !showNotes && (
              <p className="mt-1.5 text-[12.5px] text-neutral-800 leading-relaxed line-clamp-1">{activity.notes}</p>
            )}
          </div>

          {/* Right: Category + Priority + status + Google Maps + actions */}
          <div className="flex shrink-0 flex-wrap items-center gap-1.5 lg:w-[248px] lg:justify-end" ref={menuRef}>
            <span className={`inline-flex items-center gap-1 text-[11px] font-semibold rounded-full px-2 py-px border ${cat.badgeClass}`}>
              <span>{cat.emoji}</span>
              {cat.label}
            </span>
            {onUpdatePriority ? (
              <RoleGate role={userRole} required={['owner', 'editor']}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const p = activity.priority ?? 'flexible';
                    onUpdatePriority(activity.id, PRIORITY_META[p].next);
                  }}
                  title="Click to change priority"
                  className={`inline-flex items-center gap-1 text-[11px] font-semibold rounded-full px-2 py-px border transition-colors no-print ${PRIORITY_META[activity.priority ?? 'flexible'].cls}`}
                >
                  <Star size={10} /> {PRIORITY_META[activity.priority ?? 'flexible'].label}
                </button>
              </RoleGate>
            ) : (
              <span className={`inline-flex items-center gap-1 text-[11px] font-semibold rounded-full px-2 py-px border ${PRIORITY_META[activity.priority ?? 'flexible'].cls}`}>
                <Star size={10} /> {PRIORITY_META[activity.priority ?? 'flexible'].label}
              </span>
            )}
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

            {/* Action buttons */}
            {onReroll && (
              <RoleGate role={userRole} required={['owner', 'editor']}>
                <div className="relative" ref={rerollPopoverRef}>
                  <button
                    type="button"
                    onClick={handleReroll}
                    disabled={isRerolling}
                    title={isRerolling ? 'Regenerating...' : 'AI Re-roll this activity'}
                    className={`p-1.5 rounded-lg border transition-colors disabled:opacity-50 disabled:cursor-not-allowed no-print ${
                      isRerolling
                        ? 'text-emerald-600 border-emerald-500/40 bg-emerald-50'
                        : showRerollFeedback
                        ? 'text-orange-700 border-orange-500/60 bg-orange-50'
                        : 'text-neutral-700 border-neutral-300 bg-white hover:text-orange-700 hover:border-orange-500/60 hover:bg-orange-50'
                    }`}
                    aria-label="AI Re-roll activity"
                    aria-expanded={showRerollFeedback}
                    aria-haspopup="dialog"
                  >
                    {isRerolling ? (
                      <RefreshCw size={16} className="animate-spin text-emerald-600" />
                    ) : (
                      <Sparkles size={16} />
                    )}
                  </button>

                  {showRerollFeedback && (
                    <div className="absolute right-0 top-full mt-1.5 z-30 w-64 bg-white border border-neutral-300 rounded-lg shadow-lg overflow-hidden animate-fade-in">
                      <div className="p-3 border-b border-neutral-200">
                        <p className="text-xs font-bold text-neutral-950 mb-2">Quick options</p>
                        <div className="flex flex-wrap gap-1.5">
                          {QUICK_FEEDBACK_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => handleQuickFeedback(opt.value)}
                              className="px-2.5 py-1.5 text-xs font-semibold text-neutral-800 bg-neutral-50 border border-neutral-300 rounded-full hover:bg-orange-50 hover:border-orange-500/60 hover:text-orange-700 transition-colors"
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="p-3 border-b border-neutral-200">
                        <p className="text-xs font-bold text-neutral-950 mb-2">Or type your own</p>
                        <form onSubmit={handleCustomFeedback}>
                          <input
                            type="text"
                            value={rerollFeedback}
                            onChange={(e) => setRerollFeedback(e.target.value.slice(0, 200))}
                            placeholder="e.g., vegetarian, near metro, under $20..."
                            maxLength={200}
                            className="w-full px-3 py-2 text-sm text-neutral-950 bg-white border border-neutral-300 rounded focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-transparent placeholder:text-neutral-400"
                            aria-label="Custom re-roll feedback"
                            autoFocus
                          />
                          <div className="flex items-center justify-between mt-2">
                            <span className="text-xs text-neutral-500">{rerollFeedback.length}/200</span>
                            <button
                              type="submit"
                              disabled={!rerollFeedback.trim() || isRerolling}
                              className="px-3 py-1.5 text-xs font-bold text-white bg-orange-500 rounded hover:bg-orange-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                            >
                              Re-roll now
                            </button>
                          </div>
                        </form>
                      </div>
                      <div className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => { setShowRerollFeedback(false); setRerollFeedback(''); }}
                          className="text-xs font-semibold text-orange-600 hover:text-orange-700"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </RoleGate>
            )}

            {/* Notes Button */}
            <RoleGate role={userRole} required={['owner', 'editor']}>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setShowNotes(!showNotes); }}
                title={showNotes ? 'Hide notes' : 'Add/edit notes'}
                className="p-1.5 rounded-lg border border-neutral-300 bg-white text-neutral-700 hover:text-orange-700 hover:border-orange-500/60 hover:bg-orange-50 transition-colors no-print"
                aria-label={showNotes ? 'Hide notes' : 'Add notes'}
              >
                <Pen size={14} />
              </button>
            </RoleGate>

            {/* Move to Day Dropdown */}
            {availableDays.length > 1 && onMoveToDay && (
              <RoleGate role={userRole} required={['owner', 'editor']}>
                <div className="relative">
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setShowMoveMenu(!showMoveMenu); }}
                    title="Move to another day"
                    className="p-1.5 rounded-lg border border-neutral-300 bg-white text-neutral-700 hover:text-orange-700 hover:border-orange-500/60 hover:bg-orange-50 transition-colors no-print"
                    aria-label="Move to another day"
                    aria-expanded={showMoveMenu}
                  >
                    <ChevronDown size={14} />
                  </button>
                  {showMoveMenu && (
                    <div className="absolute right-0 top-full mt-1 z-20 w-40 bg-white border border-neutral-300 rounded-lg shadow-lg overflow-hidden">
                      {availableDays
                        .filter(d => d.id !== activity.day_id)
                        .map(day => (
                          <button
                            key={day.id}
                            type="button"
                            onClick={(e) => handleMoveToDay(e, day.id)}
                            className="w-full px-3 py-2 text-left text-sm font-semibold text-neutral-800 hover:bg-orange-50 hover:text-orange-700 transition-colors"
                          >
                            {day.label}
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              </RoleGate>
            )}

            {/* Delete Button */}
            {onDelete && (
              <RoleGate role={userRole} required={['owner', 'editor']}>
                <button
                  onClick={handleDelete}
                  title={deleteConfirm ? 'Click again to confirm delete' : 'Remove activity'}
                  className={`p-1.5 rounded-lg border transition-colors no-print ${
                    deleteConfirm
                      ? 'text-orange-700 border-orange-500/60 bg-orange-50 animate-pulse'
                      : 'text-neutral-700 border-neutral-300 bg-white hover:text-orange-700 hover:border-orange-500/60 hover:bg-orange-50'
                  }`}
                  aria-label="Delete activity"
                >
                  <Trash2 size={13} />
                </button>
              </RoleGate>
            )}

            {/* Google Maps — clean outline location pin button (no solid green block) */}
            <a
              href={googleMapsUrl(activity)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              aria-label={`Open ${activity.name} in Google Maps`}
              title="Open in Google Maps"
              className="inline-flex items-center justify-center p-1.5 rounded-lg border border-neutral-300 bg-white text-orange-600 hover:border-orange-500 hover:text-orange-700 hover:bg-orange-50 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 no-print"
            >
              <MapPin size={16} aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* Notes Editor */}
        {showNotes && (
          <div className="mt-2.5 p-3 bg-neutral-50 rounded-lg border border-neutral-200 animate-fade-in no-print">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xs font-bold text-neutral-950">Notes</span>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); handleNotesSave(); }}
                className="ml-auto px-3 py-1.5 text-xs font-semibold text-neutral-950 rounded-lg border border-neutral-300 bg-white hover:bg-orange-50 hover:border-orange-500 transition-all no-print"
              >
                Save
              </button>
            </div>
            <textarea
              value={notesValue}
              onChange={(e) => { e.stopPropagation(); setNotesValue(e.target.value); }}
              onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleNotesSave(); } }}
              placeholder="Add booking reference, entry time, reminder..."
              className="w-full min-h-[60px] px-3 py-2 text-sm text-neutral-950 bg-white border border-neutral-300 rounded focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-transparent resize-none placeholder:text-neutral-400 no-print"
              aria-label="Activity notes"
            />
          </div>
        )}

        {/* Single tidy footer row: Group Vote (left) + Star Rating (right) */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-200 pt-2.5">
          <div className="inline-flex items-center gap-1.5">
            <div className="inline-flex items-center gap-1 rounded-full border border-neutral-300 bg-neutral-50 text-neutral-900 text-xs font-semibold tabular-nums select-none overflow-hidden">
              <button
                onClick={(e) => { e.stopPropagation(); handleVote(1); }}
                title="Upvote"
                aria-label="Upvote"
                className={`inline-flex items-center gap-1 px-2 py-0.5 transition-colors ${
                  userVote === 1 ? 'text-emerald-700 bg-emerald-50' : 'hover:bg-white hover:text-emerald-700'
                }`}
              >
                <ThumbsUp size={13} />
                <span className="min-w-[1rem] text-center">{upvotes}</span>
              </button>
              <span className="w-px self-stretch bg-neutral-300" />
              <button
                onClick={(e) => { e.stopPropagation(); handleVote(-1); }}
                title="Downvote"
                aria-label="Downvote"
                className={`inline-flex items-center gap-1 px-2 py-0.5 transition-colors ${
                  userVote === -1 ? 'text-orange-700 bg-orange-50' : 'hover:bg-white hover:text-orange-700'
                }`}
              >
                <ThumbsDown size={13} />
                <span className="min-w-[1rem] text-center">{downvotes}</span>
              </button>
            </div>
            <span className="text-[10.5px] uppercase tracking-wider text-neutral-500 font-semibold">group vote</span>
          </div>
          <RatingStars activityId={activity.id} initialRating={0} />
        </div>
      </div>
    </div>
  );
};