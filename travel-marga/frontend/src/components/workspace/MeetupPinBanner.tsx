'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  MapPin,
  Navigation,
  X,
  Loader2,
  Plus,
  Trash2,
  Pencil,
  Clock,
  Check,
} from 'lucide-react';
import { api } from '@/lib/api-client';
import { createBrowserClient } from '@/lib/supabase';
import type { MeetupPin, MeetupResponse } from '@/types/api';

export interface MeetupStop {
  name: string;
  lat?: number | null;
  lng?: number | null;
}

interface MeetupPinBannerProps {
  tripId: string;
  destination?: string;
  /** owner / host / editor — may pin, edit, or clear the meetup. */
  canEdit?: boolean;
  currentUserId?: string;
  /** Today's itinerary stops — used for one-tap quick-pick chips. */
  stops?: MeetupStop[];
  /** Compact styling for inline placement on the trip page. */
  compact?: boolean;
}

const TIME_PRESETS = [15, 30, 45, 60] as const;

type CountdownTone = 'normal' | 'soon' | 'past';

function formatCountdown(meetAtMs: number, nowMs: number): { label: string; tone: CountdownTone } {
  const diffSec = Math.floor((meetAtMs - nowMs) / 1000);
  if (diffSec <= 0) {
    const ago = Math.abs(diffSec);
    const m = Math.floor(ago / 60);
    const s = ago % 60;
    let agoLabel: string;
    if (m >= 60) agoLabel = `${Math.floor(m / 60)}h ${m % 60}m ago`;
    else if (m > 0) agoLabel = `${m}m ${s}s ago`;
    else agoLabel = `${s}s ago`;
    return { label: `Meetup time! (${agoLabel})`, tone: 'past' };
  }
  const h = Math.floor(diffSec / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  const s = diffSec % 60;
  const label = h > 0 ? `Meet in ${h}h ${m}m` : `Meet in ${m}m ${s}s`;
  return { label, tone: diffSec <= 300 ? 'soon' : 'normal' };
}

function walkingDirectionsUrl(pin: MeetupPin, destination?: string): string {
  if (typeof pin.lat === 'number' && typeof pin.lng === 'number') {
    return `https://www.google.com/maps/dir/?api=1&destination=${pin.lat},${pin.lng}&travelmode=walking`;
  }
  const query = `${pin.place_name} ${destination || ''}`.trim();
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const TONE_STYLES: Record<CountdownTone, { wrap: string; pill: string }> = {
  normal: {
    wrap: 'border-emerald-200 bg-emerald-50',
    pill: 'bg-emerald-600 text-white',
  },
  soon: {
    wrap: 'border-amber-300 bg-amber-50',
    pill: 'bg-amber-500 text-white',
  },
  past: {
    wrap: 'border-[#FFC99A] bg-[#FFF4EA]',
    pill: 'bg-[#FF8832] text-white',
  },
};

/**
 * "Meetup Point & Live Countdown" pin banner.
 *
 * Shows the active meetup with a 1-second ticking countdown ("Meet in 24m 10s",
 * amber under 5 minutes, "Meetup time!" once it passes) and a one-tap Google
 * Maps walking-directions button. Editors/hosts get a quick-pin composer (with
 * itinerary quick-pick chips + time presets) plus Edit / Clear controls.
 * Subscribes to Supabase Realtime so the banner appears, updates, or clears
 * live for every approved member. Responsive to 375px with no overflow.
 */
export function MeetupPinBanner({
  tripId,
  destination,
  canEdit = false,
  currentUserId,
  stops,
  compact = false,
}: MeetupPinBannerProps) {
  const supabase = useMemo(() => createBrowserClient(), []);
  // Unique per component instance: the page, Live Trip Mode, and the group-chat
  // drawer can each mount a banner for the same trip at once, and Supabase
  // throws if two channels share a topic.
  const channelName = useMemo(
    () => `trip-meetup-${tripId}-${Math.random().toString(36).slice(2, 10)}`,
    [tripId]
  );
  const [meetup, setMeetup] = useState<MeetupPin | null>(null);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const [composerOpen, setComposerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Composer fields.
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [preset, setPreset] = useState<number | null>(15);
  const [customTime, setCustomTime] = useState('');
  const [pickedLat, setPickedLat] = useState<number | null>(null);
  const [pickedLng, setPickedLng] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res: MeetupResponse = await api.getMeetup(tripId);
      setMeetup(res.active ? res.meetup : null);
    } catch {
      /* non-critical: banner simply stays hidden */
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    load();
  }, [load]);

  // Realtime: reload whenever the pin changes for this trip.
  useEffect(() => {
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'trip_meetup_pins',
          filter: `trip_id=eq.${tripId}`,
        },
        () => {
          load();
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, tripId, load, channelName]);

  // 1-second ticker while a meetup is active.
  useEffect(() => {
    if (!meetup) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [meetup]);

  const resetComposer = () => {
    setName('');
    setNote('');
    setPreset(15);
    setCustomTime('');
    setPickedLat(null);
    setPickedLng(null);
    setError(null);
  };

  const openComposer = (edit: boolean) => {
    if (edit && meetup) {
      setName(meetup.place_name);
      setNote(meetup.landmark_note || '');
      setPickedLat(meetup.lat ?? null);
      setPickedLng(meetup.lng ?? null);
      // Editing keeps the existing time unless the user changes a preset.
      setPreset(null);
      setCustomTime(toLocalInputValue(new Date(meetup.meet_at)));
    } else {
      resetComposer();
    }
    setComposerOpen(true);
  };

  const pickStop = (stop: MeetupStop) => {
    setName(stop.name);
    setPickedLat(typeof stop.lat === 'number' ? stop.lat : null);
    setPickedLng(typeof stop.lng === 'number' ? stop.lng : null);
  };

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        place_name: trimmed,
        landmark_note: note.trim() || null,
        lat: pickedLat,
        lng: pickedLng,
      };
      if (customTime) {
        const dt = new Date(customTime);
        if (!Number.isNaN(dt.getTime())) {
          payload.meet_at_iso = dt.toISOString();
        } else {
          payload.minutes_from_now = preset ?? 15;
        }
      } else {
        payload.minutes_from_now = preset ?? 15;
      }
      const res = await api.putMeetup(tripId, payload as any);
      setMeetup(res.active ? res.meetup : null);
      setComposerOpen(false);
      resetComposer();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to pin meetup');
    } finally {
      setSaving(false);
    }
  };

  const clear = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await api.deleteMeetup(tripId);
      setMeetup(null);
      setComposerOpen(false);
      resetComposer();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear meetup');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return null;

  const countdown = meetup ? formatCountdown(new Date(meetup.meet_at).getTime(), now) : null;
  const tone = countdown ? TONE_STYLES[countdown.tone] : TONE_STYLES.normal;

  // Composer (editors/hosts only).
  if (composerOpen && canEdit) {
    return (
      <div
        className={`rounded-2xl border border-terracotta-200 bg-white shadow-subtle ${
          compact ? 'p-3' : 'p-4'
        }`}
      >
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-ink-900 min-w-0">
            <MapPin size={15} className="text-terracotta-500 shrink-0" />
            <span className="truncate">{meetup ? 'Edit Meetup Spot' : 'Pin Meetup Spot'}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setComposerOpen(false);
              resetComposer();
            }}
            aria-label="Close meetup composer"
            className="p-1 rounded-lg text-ink-400 hover:bg-sand-100 shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        {/* Quick-pick chips from today's stops */}
        {stops && stops.length > 0 && (
          <div className="flex gap-1.5 overflow-x-auto pb-1 mb-2">
            {stops.slice(0, 8).map((s, i) => (
              <button
                key={`${s.name}-${i}`}
                type="button"
                onClick={() => pickStop(s)}
                className={`shrink-0 px-2.5 py-1 rounded-full border text-[11px] font-medium transition-colors ${
                  name === s.name
                    ? 'bg-terracotta-600 text-white border-terracotta-600'
                    : 'bg-sand-50 text-ink-600 border-ink-200 hover:bg-sand-100'
                }`}
              >
                {s.name}
              </button>
            ))}
          </div>
        )}

        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value.slice(0, 300))}
          placeholder="Spot name (e.g., Platform 4 Main Gate)"
          maxLength={300}
          className="w-full px-3 py-2 text-[13px] text-ink-900 bg-white border border-ink-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-terracotta-500 mb-2"
          aria-label="Meetup spot name"
        />
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value.slice(0, 500))}
          placeholder="Landmark note (optional) — e.g., near the blue clock tower"
          maxLength={500}
          className="w-full px-3 py-2 text-[13px] text-ink-900 bg-white border border-ink-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-terracotta-500 mb-2"
          aria-label="Meetup landmark note"
        />

        {/* Time presets */}
        <p className="text-[11px] uppercase tracking-wider font-semibold text-ink-400 mb-1.5 flex items-center gap-1">
          <Clock size={12} /> Meet time
        </p>
        <div className="flex flex-wrap gap-1.5 mb-2">
          {TIME_PRESETS.map((m) => {
            const active = !customTime && preset === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setPreset(m);
                  setCustomTime('');
                }}
                className={`px-3 py-1.5 rounded-full border text-[12px] font-semibold transition-colors ${
                  active
                    ? 'bg-terracotta-600 text-white border-terracotta-600'
                    : 'bg-white text-ink-600 border-ink-200 hover:bg-sand-100'
                }`}
              >
                In {m >= 60 ? `${m / 60}h` : `${m}m`}
              </button>
            );
          })}
        </div>
        <input
          type="datetime-local"
          value={customTime}
          onChange={(e) => {
            setCustomTime(e.target.value);
            if (e.target.value) setPreset(null);
          }}
          className="w-full px-3 py-2 text-[13px] text-ink-900 bg-white border border-ink-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-terracotta-500 mb-2"
          aria-label="Custom meetup time"
        />

        {error && <p className="text-[12px] text-[#C25E12] break-words mb-2">{error}</p>}

        <button
          type="button"
          onClick={submit}
          disabled={saving || !name.trim()}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-terracotta-600 text-white text-sm font-bold hover:bg-terracotta-700 disabled:opacity-60"
        >
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
          {saving ? 'Pinning…' : meetup ? 'Update Meetup' : 'Pin Meetup'}
        </button>
      </div>
    );
  }

  // Active meetup banner.
  if (meetup && countdown) {
    return (
      <div className={`rounded-2xl border ${tone.wrap} ${compact ? 'p-3' : 'p-4'}`}>
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0">
            <span className={`shrink-0 inline-flex items-center justify-center w-8 h-8 rounded-full ${tone.pill}`}>
              <MapPin size={16} />
            </span>
            <div className="min-w-0">
              <p className="text-[13.5px] font-bold text-ink-900 leading-snug break-words">
                {meetup.place_name}
              </p>
              {meetup.landmark_note ? (
                <p className="text-[12px] text-ink-600 leading-snug break-words">{meetup.landmark_note}</p>
              ) : null}
              <p className="text-[11px] text-ink-400 mt-0.5 truncate">
                Pinned by {meetup.pinned_by_name}
                {currentUserId && meetup.pinned_by_id === currentUserId ? ' (you)' : ''}
              </p>
            </div>
          </div>
          <span className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[12px] font-bold tabular-nums ${tone.pill}`}>
            <Clock size={12} /> {countdown.label}
          </span>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <a
            href={walkingDirectionsUrl(meetup, destination)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-ink-900 text-white text-[12.5px] font-semibold hover:bg-ink-800"
          >
            <Navigation size={14} /> Walking Directions
          </a>
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => openComposer(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-ink-700 border border-ink-200 text-[12.5px] font-semibold hover:bg-sand-100"
              >
                <Pencil size={14} /> Edit
              </button>
              <button
                type="button"
                onClick={clear}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-[12.5px] font-semibold hover:bg-emerald-700 disabled:opacity-60"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                Everyone Here
              </button>
            </>
          )}
        </div>
        {error && <p className="text-[12px] text-[#C25E12] break-words mt-2">{error}</p>}
      </div>
    );
  }

  // No active meetup: show the quick-pin entry point for editors/hosts.
  if (canEdit) {
    return (
      <button
        type="button"
        onClick={() => openComposer(false)}
        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-dashed border-terracotta-300 bg-terracotta-50 text-terracotta-700 text-[13px] font-bold hover:bg-terracotta-100 transition-colors"
      >
        <Plus size={16} className="shrink-0" /> Pin Meetup Spot
      </button>
    );
  }

  return null;
}