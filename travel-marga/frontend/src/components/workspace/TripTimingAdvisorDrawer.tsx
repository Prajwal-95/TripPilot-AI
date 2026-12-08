'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Sun,
  Sunrise,
  Clock,
  X,
  Loader2,
  RefreshCw,
  Flame,
  Users,
  Sparkles,
  Check,
  Star,
} from 'lucide-react';
import { api } from '@/lib/api-client';
import type {
  CrowdLevel,
  HeatRisk,
  TimingAdvisorResponse,
} from '@/types/api';

interface DayRef {
  id: string;
  day_index: number;
}

interface TripTimingAdvisorDrawerProps {
  tripId: string;
  destination: string;
  days: DayRef[];
  /** owner / host / editor — may apply the optimized clock times. */
  canEdit?: boolean;
  /** Pre-selected day (from a Day header quick-trigger). */
  initialDayNumber?: number | null;
  open: boolean;
  onClose: () => void;
  /** Called after the optimized times are persisted so the workspace can reload. */
  onApplied?: () => void;
}

const CROWD_STYLE: Record<CrowdLevel, { label: string; cls: string }> = {
  low: { label: 'Low Crowd', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  moderate: { label: 'Moderate', cls: 'bg-[#FFF4EA] text-[#C25E12] border-[#FFC99A]' },
  peak: { label: 'Peak Crowd', cls: 'bg-[#FFF4EA] text-[#C25E12] border-[#FFC99A]' },
};

const HEAT_STYLE: Record<HeatRisk, { label: string; cls: string }> = {
  low: { label: 'Cool / Shaded', cls: 'bg-[#EAF6EE] text-[#0E5529] border-[#9FD3AF]' },
  moderate: { label: 'Warm', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  high: { label: 'High Midday Heat', cls: 'bg-orange-50 text-orange-700 border-orange-200' },
};

/** "13:05" -> "1:05 PM" (leaves already-formatted strings untouched). */
function formatTime(hhmm: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
  if (!m) return hhmm;
  let h = parseInt(m[1], 10);
  const min = m[2];
  const suffix = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${min} ${suffix}`;
}

/** Minutes between two "HH:MM" strings (end - start), clamped to >= 5. */
function durationBetween(start: string, end: string): number {
  const toMin = (s: string) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec((s || '').trim());
    return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : null;
  };
  const s = toMin(start);
  const e = toMin(end);
  if (s === null || e === null) return 60;
  let diff = e - s;
  if (diff <= 0) diff += 24 * 60; // wrap past midnight
  return Math.max(5, diff);
}

/**
 * AI "Golden Hour & Crowd-Beat" Smart Timing Advisor drawer.
 *
 * Analyses a day's stops for golden-hour windows, peak crowds and midday heat,
 * showing a warm golden-hour highlight banner plus per-stop timing cards
 * (crowd + heat badges, golden-hour star, current → recommended time and an
 * insider tip). Editors/hosts can apply the optimized clock times in one click.
 * Responsive to 375px with no horizontal overflow.
 */
export function TripTimingAdvisorDrawer({
  tripId,
  destination,
  days,
  canEdit = false,
  initialDayNumber = null,
  open,
  onClose,
  onApplied,
}: TripTimingAdvisorDrawerProps) {
  const firstDay = days.length > 0 ? days[0].day_index : 1;
  const [dayNumber, setDayNumber] = useState<number>(initialDayNumber ?? firstDay);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [analysis, setAnalysis] = useState<TimingAdvisorResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);

  const analyze = useCallback(
    async (day: number) => {
      setLoading(true);
      setError(null);
      setApplied(false);
      try {
        const res = await api.analyzeTimingAdvisor(tripId, day);
        setAnalysis({
          ...(res as TimingAdvisorResponse),
          stop_insights: Array.isArray(res?.stop_insights) ? res.stop_insights : [],
          optimized_activities: Array.isArray(res?.optimized_activities) ? res.optimized_activities : [],
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to analyze timing');
      } finally {
        setLoading(false);
      }
    },
    [tripId]
  );

  useEffect(() => {
    if (!open) return;
    const day = initialDayNumber ?? (days.length > 0 ? days[0].day_index : 1);
    setDayNumber(day);
    analyze(day);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialDayNumber]);

  if (!open) return null;

  const applyOptimized = async () => {
    if (!analysis || applying) return;
    setApplying(true);
    setError(null);
    try {
      // Re-time each activity; the itinerary reload refreshes order/times.
      for (const a of analysis.optimized_activities) {
        await api.updateActivityViaBackend(tripId, a.id, {
          start_time: a.start_time,
          duration_min: durationBetween(a.start_time, a.end_time),
        });
      }
      setApplied(true);
      onApplied?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply optimized times');
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[66] bg-ink-900/60 backdrop-blur-sm flex items-stretch sm:items-center justify-center">
      <div className="bg-sand-50 w-full sm:max-w-lg h-full sm:h-auto sm:max-h-[92vh] sm:rounded-2xl overflow-y-auto shadow-2xl flex flex-col">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 px-4 py-3 bg-white border-b border-ink-100">
          <span className="inline-flex items-center gap-2 text-sm font-bold text-ink-900 min-w-0">
            <Sun size={16} className="text-amber-500 shrink-0" />
            <span className="truncate">Crowd-Beat &amp; Golden Hour</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close timing advisor"
            className="p-1.5 rounded-lg text-ink-400 hover:bg-sand-100 shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Day selector */}
          <div>
            <p className="text-[11px] uppercase tracking-wider font-semibold text-ink-400 mb-1.5">Day</p>
            <div className="flex flex-wrap gap-1.5">
              {days.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    setDayNumber(d.day_index);
                    analyze(d.day_index);
                  }}
                  className={`px-3 py-1.5 rounded-full border text-[12px] font-semibold transition-colors ${
                    dayNumber === d.day_index
                      ? 'bg-amber-500 text-white border-amber-500'
                      : 'bg-white text-ink-600 border-ink-200 hover:bg-sand-100'
                  }`}
                >
                  Day {d.day_index}
                </button>
              ))}
            </div>
          </div>

          {/* Refresh */}
          <button
            type="button"
            onClick={() => analyze(dayNumber)}
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-amber-500 text-white text-sm font-bold hover:bg-amber-600 disabled:opacity-60"
          >
            {loading ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
            {loading ? 'Finding the best light…' : analysis ? 'Refresh Analysis' : 'Analyze Timing'}
          </button>

          {error && <p className="text-[12px] text-[#C25E12] break-words">{error}</p>}

          {analysis && !loading && (
            <div className="space-y-4">
              {/* Golden-hour highlight banner */}
              <div className="rounded-2xl border border-[#FFC99A] bg-gradient-to-br from-[#FFF4EA] to-[#EAF6EE] px-3 py-3">
                <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FF8832] text-white text-[11px] font-bold">
                    <SunsetIcon /> Golden Hour {analysis.golden_hour_window}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFFFFF] border border-[#FFC99A] text-[#C25E12] text-[11px] font-semibold">
                    <Sunrise size={12} /> Morning {analysis.morning_golden_hour_window}
                  </span>
                </div>
                <p className="text-[12.5px] leading-relaxed text-[#C25E12] break-words">
                  {analysis.headline_insight}
                </p>
              </div>

              {/* Per-stop timing cards */}
              {analysis.stop_insights.length > 0 && (
                <section>
                  <p className="flex items-center gap-1.5 text-[12px] font-bold text-ink-700 mb-1.5">
                    <Clock size={14} className="shrink-0" /> Stop-by-Stop Timing
                  </p>
                  <div className="space-y-2">
                    {analysis.stop_insights.map((s) => {
                      const crowd = CROWD_STYLE[s.crowd_level] ?? CROWD_STYLE.moderate;
                      const heat = HEAT_STYLE[s.heat_risk] ?? HEAT_STYLE.low;
                      return (
                        <div
                          key={s.activity_id}
                          className={`rounded-xl border px-3 py-2.5 ${
                            s.is_golden_hour_pick
                              ? 'border-amber-300 bg-amber-50'
                              : 'border-ink-200 bg-white'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-[13px] font-bold text-ink-900 leading-snug break-words min-w-0">
                              {s.title}
                            </p>
                            {s.is_golden_hour_pick && (
                              <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold">
                                <Star size={10} /> Golden Hour Pick
                              </span>
                            )}
                          </div>

                          {/* Badges */}
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10.5px] font-semibold ${crowd.cls}`}>
                              <Users size={11} /> {crowd.label}
                            </span>
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10.5px] font-semibold ${heat.cls}`}>
                              <Flame size={11} /> {heat.label}
                            </span>
                          </div>

                          {/* Time comparison */}
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12px]">
                            <span className="text-ink-400 line-through">Current: {formatTime(s.current_slot.split(' – ')[0])}</span>
                            <span className="text-ink-300">→</span>
                            <span className="font-semibold text-emerald-700">
                              Recommended: {s.recommended_slot.includes(' – ')
                                ? `${formatTime(s.recommended_slot.split(' – ')[0])} – ${formatTime(s.recommended_slot.split(' – ')[1])}`
                                : formatTime(s.recommended_slot)}
                            </span>
                          </div>

                          {s.tip ? (
                            <p className="mt-1 text-[11.5px] leading-relaxed text-ink-600 break-words">
                              💡 {s.tip}
                            </p>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Apply optimized clock times */}
              {canEdit && analysis.optimized_activities.length > 0 && (
                <button
                  type="button"
                  onClick={applyOptimized}
                  disabled={applying || applied}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-60"
                >
                  {applying ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : applied ? (
                    <Check size={16} />
                  ) : (
                    <Sparkles size={16} />
                  )}
                  {applying
                    ? 'Applying…'
                    : applied
                    ? 'Optimized Times Applied ✓'
                    : 'Apply Optimized Clock Times'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Small inline sunset glyph (avoids importing a second Sun variant). */
function SunsetIcon() {
  return <Sun size={12} />;
}