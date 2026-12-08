'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  UtensilsCrossed,
  X,
  Loader2,
  RefreshCw,
  MapPin,
  Navigation,
  Plus,
  Check,
  Flame,
  Clock,
  IndianRupee,
} from 'lucide-react';
import { api } from '@/lib/api-client';
import type {
  DietaryFilter,
  DishDietaryTag,
  LocalFoodGuideResponse,
  RecommendedSpot,
} from '@/types/api';

interface DayRef {
  id: string;
  day_index: number;
}

interface TripLocalFoodDrawerProps {
  tripId: string;
  destination: string;
  days: DayRef[];
  /** owner / host / editor — may add a recommended spot straight to a day. */
  canEdit?: boolean;
  /** Pre-selected day (from a Day header quick-trigger); null = entire trip. */
  initialDayNumber?: number | null;
  open: boolean;
  onClose: () => void;
  /** Called after a spot is appended so the workspace can reload the itinerary. */
  onAddedToDay?: () => void;
}

const DIETARY_OPTIONS: { key: DietaryFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'veg', label: 'Pure Veg' },
  { key: 'non_veg', label: 'Non-Veg' },
  { key: 'street_food', label: 'Street Food & Budget' },
];

const DIET_DOT: Record<DishDietaryTag, { cls: string; label: string }> = {
  veg: { cls: 'bg-emerald-500', label: 'Veg' },
  non_veg: { cls: 'bg-[#FF8832]', label: 'Non-Veg' },
  eggetarian: { cls: 'bg-amber-500', label: 'Egg' },
};

function mapsUrl(spot: RecommendedSpot, destination: string): string {
  const q = `${spot.spot_name} ${spot.neighborhood} ${destination}`.trim();
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

function DietBadge({ tag }: { tag: DishDietaryTag }) {
  const d = DIET_DOT[tag] ?? DIET_DOT.veg;
  return (
    <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-ink-600">
      <span className={`w-2.5 h-2.5 rounded-full ${d.cls}`} /> {d.label}
    </span>
  );
}

/**
 * AI Local Food & Must-Try Dishes drawer.
 *
 * Generates a tailored culinary guide (must-try dishes + recommended local
 * spots near the selected day's route) with day + dietary filters and a Refresh
 * action. Editors/hosts can add a recommended eatery straight to a day as a
 * flexible activity. Responsive to 375px with no horizontal overflow.
 */
export function TripLocalFoodDrawer({
  tripId,
  destination,
  days,
  canEdit = false,
  initialDayNumber = null,
  open,
  onClose,
  onAddedToDay,
}: TripLocalFoodDrawerProps) {
  const [dayNumber, setDayNumber] = useState<number | null>(initialDayNumber);
  const [dietary, setDietary] = useState<DietaryFilter>('all');
  const [loading, setLoading] = useState(false);
  const [guide, setGuide] = useState<LocalFoodGuideResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [addingSpot, setAddingSpot] = useState<string | null>(null);
  const [addedSpots, setAddedSpots] = useState<Record<string, boolean>>({});

  const dayCount = days.length;

  const generate = useCallback(
    async (day: number | null, diet: DietaryFilter) => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.generateLocalFood(tripId, { day_number: day, dietary: diet });
        setGuide({
          ...(res as LocalFoodGuideResponse),
          must_try_dishes: Array.isArray(res?.must_try_dishes) ? res.must_try_dishes : [],
          recommended_spots: Array.isArray(res?.recommended_spots) ? res.recommended_spots : [],
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load local food guide');
      } finally {
        setLoading(false);
      }
    },
    [tripId]
  );

  // Reset to the requested day + generate on open.
  useEffect(() => {
    if (!open) return;
    setDayNumber(initialDayNumber);
    setDietary('all');
    setAddedSpots({});
    generate(initialDayNumber, 'all');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialDayNumber]);

  if (!open) return null;

  const targetDayIndex = dayNumber ?? 1;
  const targetDay = days.find((d) => d.day_index === targetDayIndex) ?? days[0];

  const addSpotToDay = async (spot: RecommendedSpot) => {
    if (!targetDay || addingSpot) return;
    setAddingSpot(spot.spot_name);
    setError(null);
    try {
      const when = '12:30';
      await api.addActivityViaBackend(tripId, targetDay.id, {
        name: spot.spot_name,
        category: 'food',
        start_time: when,
        duration_min: 60,
        estimated_cost_minor: 0,
        location_name: `${spot.neighborhood}, ${destination}`.replace(/^,\s*/, '').trim(),
        notes: `Local food pick — try the ${spot.specialty_dish}. ${spot.why_go}`.trim(),
      });
      setAddedSpots((prev) => ({ ...prev, [spot.spot_name]: true }));
      onAddedToDay?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add spot to day');
    } finally {
      setAddingSpot(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[66] bg-ink-900/60 backdrop-blur-sm flex items-stretch sm:items-center justify-center">
      <div className="bg-sand-50 w-full sm:max-w-lg h-full sm:h-auto sm:max-h-[92vh] sm:rounded-2xl overflow-y-auto shadow-2xl flex flex-col">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 px-4 py-3 bg-white border-b border-ink-100">
          <span className="inline-flex items-center gap-2 text-sm font-bold text-ink-900 min-w-0">
            <UtensilsCrossed size={16} className="text-terracotta-500 shrink-0" />
            <span className="truncate">Local Food &amp; Must-Try Dishes</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close local food guide"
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
              <button
                type="button"
                onClick={() => {
                  setDayNumber(null);
                  generate(null, dietary);
                }}
                className={`px-3 py-1.5 rounded-full border text-[12px] font-semibold transition-colors ${
                  dayNumber === null
                    ? 'bg-terracotta-600 text-white border-terracotta-600'
                    : 'bg-white text-ink-600 border-ink-200 hover:bg-sand-100'
                }`}
              >
                Entire Trip
              </button>
              {Array.from({ length: dayCount }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => {
                    setDayNumber(n);
                    generate(n, dietary);
                  }}
                  className={`px-3 py-1.5 rounded-full border text-[12px] font-semibold transition-colors ${
                    dayNumber === n
                      ? 'bg-terracotta-600 text-white border-terracotta-600'
                      : 'bg-white text-ink-600 border-ink-200 hover:bg-sand-100'
                  }`}
                >
                  Day {n}
                </button>
              ))}
            </div>
          </div>

          {/* Dietary filter */}
          <div>
            <p className="text-[11px] uppercase tracking-wider font-semibold text-ink-400 mb-1.5">Dietary</p>
            <div className="flex flex-wrap gap-1.5">
              {DIETARY_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    setDietary(opt.key);
                    generate(dayNumber, opt.key);
                  }}
                  className={`px-3 py-1.5 rounded-full border text-[12px] font-semibold transition-colors ${
                    dietary === opt.key
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-ink-600 border-ink-200 hover:bg-sand-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Refresh */}
          <button
            type="button"
            onClick={() => generate(dayNumber, dietary)}
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-terracotta-600 text-white text-sm font-bold hover:bg-terracotta-700 disabled:opacity-60"
          >
            {loading ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
            {loading ? 'Finding the best bites…' : guide ? 'Refresh Picks' : 'Generate Picks'}
          </button>

          {error && <p className="text-[12px] text-[#C25E12] break-words">{error}</p>}

          {guide && !loading && (
            <div className="space-y-4">
              <p className="text-[11px] text-ink-400 truncate">
                {guide.destination}
                {guide.day_number ? ` · Day ${guide.day_number}` : ' · Entire Trip'}
                {guide.source === 'fallback' ? ' · offline picks' : ''}
              </p>

              {/* Must-try dishes */}
              {guide.must_try_dishes.length > 0 && (
                <section>
                  <p className="flex items-center gap-1.5 text-[12px] font-bold text-terracotta-700 mb-1.5">
                    <UtensilsCrossed size={14} className="shrink-0" /> Must-Try Local Dishes
                  </p>
                  <div className="space-y-2">
                    {guide.must_try_dishes.map((dish, i) => (
                      <div key={i} className="rounded-xl border border-ink-200 bg-white px-3 py-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-[13px] font-bold text-ink-900 leading-snug break-words min-w-0">
                            {dish.name}
                          </p>
                          <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold text-ink-500 tabular-nums">
                            <IndianRupee size={11} /> {dish.estimated_price}
                          </span>
                        </div>
                        {dish.description ? (
                          <p className="mt-0.5 text-[12px] leading-relaxed text-ink-600 break-words">
                            {dish.description}
                          </p>
                        ) : null}
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                          <DietBadge tag={dish.dietary_tag} />
                          <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-ink-500">
                            <Flame size={11} className="text-orange-500" /> {dish.spice_level}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-ink-500">
                            <Clock size={11} /> {dish.best_time}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Recommended spots */}
              {guide.recommended_spots.length > 0 && (
                <section>
                  <p className="flex items-center gap-1.5 text-[12px] font-bold text-emerald-700 mb-1.5">
                    <MapPin size={14} className="shrink-0" /> Where to Eat Near Your Route
                  </p>
                  <div className="space-y-2">
                    {guide.recommended_spots.map((spot, i) => (
                      <div key={i} className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-[13px] font-bold text-emerald-900 leading-snug break-words min-w-0">
                            {spot.spot_name}
                          </p>
                          <span className="shrink-0 px-2 py-0.5 rounded-full bg-white border border-emerald-200 text-[10px] font-bold text-emerald-700">
                            {spot.price_tier}
                          </span>
                        </div>
                        <p className="text-[12px] text-emerald-800 break-words">
                          {spot.specialty_dish}
                          {spot.neighborhood ? ` · ${spot.neighborhood}` : ''}
                        </p>
                        {spot.why_go ? (
                          <p className="mt-0.5 text-[11.5px] leading-relaxed text-emerald-700 break-words">
                            {spot.why_go}
                          </p>
                        ) : null}
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <DietBadge tag={spot.dietary_tag} />
                          <a
                            href={mapsUrl(spot, destination)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-ink-900 text-white text-[11.5px] font-semibold hover:bg-ink-800"
                          >
                            <Navigation size={13} /> Open in Google Maps
                          </a>
                          {canEdit && targetDay && (
                            <button
                              type="button"
                              onClick={() => addSpotToDay(spot)}
                              disabled={addingSpot === spot.spot_name || addedSpots[spot.spot_name]}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-terracotta-600 text-white text-[11.5px] font-semibold hover:bg-terracotta-700 disabled:opacity-60"
                            >
                              {addingSpot === spot.spot_name ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : addedSpots[spot.spot_name] ? (
                                <Check size={13} />
                              ) : (
                                <Plus size={13} />
                              )}
                              {addedSpots[spot.spot_name] ? `Added to Day ${targetDayIndex}` : `+ Add to Day ${targetDayIndex}`}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}