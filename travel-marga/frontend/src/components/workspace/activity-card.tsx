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
          className="w-3 h-3 rounded-full border-2 bg-[#111827] z-10"
          style={{ borderColor: isSelected ? '#FF8832' : '#475569' }}
        />
        {!isDragging && (
          <button
            type="button"
            className="mt-1 p-1 -ml-1 rounded-md text-slate-500 hover:text-slate-200 hover:bg-slate-800 transition-colors active:scale-90 no-print"
            aria-label="Drag to reorder"
            style={{ cursor: 'grab' }}
          >
            <GripVertical size={16} />
          </button>
        )}
      </div>
      <div
        onClick={() => !isDragging && onSelect?.(activity.id)}
        className={`flex-1 min-w-0 bg-[#111827] border rounded-xl px-4 py-3 transition-all cursor-pointer shadow-lg shadow-black/30 ${isDragging ? 'ring-2 ring-orange-500' : (
          isSelected
            ? 'border-orange-500 ring-2 ring-orange-500/30 shadow-lg shadow-black/40'
            : 'border-slate-700/80 hover:border-slate-600 hover:shadow-xl hover:shadow-black/40'
        )}`}
      >
        {/* Crisp horizontal grid: time/duration · title/address/note · category/priority/cost/actions */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
          {/* Left rail: Time & Duration */}
          <div className="flex shrink-0 items-center gap-2 lg:w-[104px] lg:flex-col lg:items-start lg:gap-1.5">
            <span className="inline-flex items-center gap-1 text-[13px] font-bold text-white tabular-nums">
              <Clock size={12} className="text-slate-400" />
              {formatTime12h(activity.start_time)}
            </span>
            {duration && (
              <span className="text-[11px] font-semibold text-slate-200 bg-slate-800 border border-slate-700 rounded-full px-2 py-px">
                {duration}
              </span>
            )}
          </div>

          {/* Center: Title + Address + concise note */}
          <div className="min-w-0 flex-1">
            <h4 className={`font-bold text-[15px] leading-snug text-white ${isSelected ? 'text-orange-300' : ''}`}>
              {position !== undefined && <span className="text-slate-400 font-semibold mr-1">{position}.</span>}
              {activity.name}
            </h4>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-slate-200">
              <span
                title="Exact location"
                className="inline-flex max-w-full items-center gap-1 rounded-full border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[12px] font-semibold text-slate-200"
              >
                <MapPin size={12} className="shrink-0 text-orange-400" />
                <span className="truncate">{activity.location_name || 'Address unavailable'}</span>
              </span>
              {activity.estimated_cost_minor > 0 && (
                <span className="font-semibold tabular-nums text-slate-100">
                  {formatINR(activity.estimated_cost_minor, 'INR')}
                </span>
              )}
            </div>
            {activity.notes && !showNotes && (
              <p className="mt-1.5 text-[12.5px] text-slate-300 leading-relaxed line-clamp-1">{activity.notes}</p>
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
                        ? 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10'
                        : showRerollFeedback
                        ? 'text-orange-300 border-orange-500/60 bg-orange-500/15'
                        : 'text-slate-300 border-slate-700 bg-slate-800/90 hover:text-orange-300 hover:border-orange-500/60'
                    }`}
                    aria-label="AI Re-roll activity"
                    aria-expanded={showRerollFeedback}
                    aria-haspopup="dialog"
                  >
                    {isRerolling ? (
                      <RefreshCw size={16} className="animate-spin text-forest-500" />
                    ) : (
                      <Sparkles size={16} />
                    )}
                  </button>

                  {showRerollFeedback && (
                    <div className="absolute right-0 top-full mt-1.5 z-30 w-64 bg-[#111827] border border-slate-700 rounded-lg shadow-lg shadow-black/40 overflow-hidden animate-fade-in">
                      <div className="p-3 border-b border-slate-700">
                        <p className="text-xs font-bold text-slate-100 mb-2">Quick options</p>
                        <div className="flex flex-wrap gap-1.5">
                          {QUICK_FEEDBACK_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => handleQuickFeedback(opt.value)}
                              className="px-2.5 py-1.5 text-xs font-semibold text-slate-200 bg-slate-800 border border-slate-700 rounded-full hover:bg-slate-700 hover:border-orange-500/60 hover:text-orange-300 transition-colors"
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="p-3 border-b border-slate-700">
                        <p className="text-xs font-bold text-slate-100 mb-2">Or type your own</p>
                        <form onSubmit={handleCustomFeedback}>
                          <input
                            type="text"
                            value={rerollFeedback}
                            onChange={(e) => setRerollFeedback(e.target.value.slice(0, 200))}
                            placeholder="e.g., vegetarian, near metro, under $20..."
                            maxLength={200}
                            className="w-full px-3 py-2 text-sm text-white bg-slate-900 border border-slate-700 rounded focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-transparent placeholder:text-slate-500"
                            aria-label="Custom re-roll feedback"
                            autoFocus
                          />
                          <div className="flex items-center justify-between mt-2">
                            <span className="text-xs text-slate-400">{rerollFeedback.length}/200</span>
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
                          className="text-xs font-semibold text-orange-400 hover:text-orange-300"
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
                className="p-1.5 rounded-lg border border-slate-700 bg-slate-800/90 text-slate-300 hover:text-orange-300 hover:border-orange-500/60 transition-colors no-print"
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
                    className="p-1.5 rounded-lg border border-slate-700 bg-slate-800/90 text-slate-300 hover:text-orange-300 hover:border-orange-500/60 transition-colors no-print"
                    aria-label="Move to another day"
                    aria-expanded={showMoveMenu}
                  >
                    <ChevronDown size={14} />
                  </button>
                  {showMoveMenu && (
                    <div className="absolute right-0 top-full mt-1 z-20 w-40 bg-[#111827] border border-slate-700 rounded-lg shadow-lg shadow-black/40 overflow-hidden">
                      {availableDays
                        .filter(d => d.id !== activity.day_id)
                        .map(day => (
                          <button
                            key={day.id}
                            type="button"
                            onClick={(e) => handleMoveToDay(e, day.id)}
                            className="w-full px-3 py-2 text-left text-sm font-semibold text-slate-200 hover:bg-slate-800 hover:text-orange-300 transition-colors"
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
                      ? 'text-orange-300 border-orange-500/60 bg-orange-500/15 animate-pulse'
                      : 'text-slate-300 border-slate-700 bg-slate-800/90 hover:text-orange-300 hover:border-orange-500/60'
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
              className="inline-flex items-center justify-center p-1.5 rounded-lg border border-slate-700 bg-slate-800/90 text-orange-400 hover:border-orange-500 hover:text-orange-300 hover:bg-slate-700 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 no-print"
            >
              <MapPin size={16} aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* Notes Editor */}
        {showNotes && (
          <div className="mt-2.5 p-3 bg-slate-900/80 rounded-lg border border-slate-700 animate-fade-in no-print">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xs font-bold text-slate-200">Notes</span>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); handleNotesSave(); }}
                className="ml-auto px-3 py-1.5 text-xs font-semibold text-slate-100 rounded-lg border border-slate-700 bg-slate-800/90 hover:bg-slate-700 hover:border-orange-500/60 transition-all no-print"
              >
                Save
              </button>
            </div>
            <textarea
              value={notesValue}
              onChange={(e) => { e.stopPropagation(); setNotesValue(e.target.value); }}
              onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleNotesSave(); } }}
              placeholder="Add booking reference, entry time, reminder..."
              className="w-full min-h-[60px] px-3 py-2 text-sm text-white bg-slate-950 border border-slate-700 rounded focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-transparent resize-none placeholder:text-slate-500 no-print"
              aria-label="Activity notes"
            />
          </div>
        )}

        {/* Single tidy footer row: Group Vote (left) + Star Rating (right) */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-700 pt-2.5">
          <div className="inline-flex items-center gap-1.5">
            <div className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800/90 text-slate-100 text-xs font-semibold tabular-nums select-none overflow-hidden">
              <button
                onClick={(e) => { e.stopPropagation(); handleVote(1); }}
                title="Upvote"
                aria-label="Upvote"
                className={`inline-flex items-center gap-1 px-2 py-0.5 transition-colors ${
                  userVote === 1 ? 'text-emerald-400 bg-emerald-500/15' : 'hover:bg-slate-700 hover:text-emerald-300'
                }`}
              >
                <ThumbsUp size={13} />
                <span className="min-w-[1rem] text-center">{upvotes}</span>
              </button>
              <span className="w-px self-stretch bg-slate-700" />
              <button
                onClick={(e) => { e.stopPropagation(); handleVote(-1); }}
                title="Downvote"
                aria-label="Downvote"
                className={`inline-flex items-center gap-1 px-2 py-0.5 transition-colors ${
                  userVote === -1 ? 'text-orange-300 bg-orange-500/15' : 'hover:bg-slate-700 hover:text-orange-300'
                }`}
              >
                <ThumbsDown size={13} />
                <span className="min-w-[1rem] text-center">{downvotes}</span>
              </button>
            </div>
            <span className="text-[10.5px] uppercase tracking-wider text-slate-400 font-semibold">group vote</span>
          </div>
          <RatingStars activityId={activity.id} initialRating={0} />
        </div>
      </div>
    </div>
  );
};