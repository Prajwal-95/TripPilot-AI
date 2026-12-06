'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api-client';
import { createBrowserClient } from '@/lib/supabase';
import type { MeetupPin, MeetupResponse } from '@/types/api';

interface HeroMeetupCardProps {
  tripId: string;
  destination?: string;
  /** owner / host / editor — may set, edit, or clear the meetup. */
  canEdit?: boolean;
  /** ISO datetime of Day 1's first activity — used for the "X mins before Day 1" note. */
  day1StartISO?: string | null;
}

const TIME_PRESETS = [15, 30, 45, 60] as const;

function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatMeetDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const date = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${date} · ${time}`;
}

function relativeToDay1(meetAtISO: string, day1StartISO?: string | null): string | null {
  if (!day1StartISO) return null;
  const meet = new Date(meetAtISO).getTime();
  const start = new Date(day1StartISO).getTime();
  if (Number.isNaN(meet) || Number.isNaN(start)) return null;
  const diffMin = Math.round((start - meet) / 60000);
  if (diffMin > 0) {
    if (diffMin >= 60 && diffMin % 60 === 0) return `${diffMin / 60} hr${diffMin === 60 ? '' : 's'} before Day 1 starts`;
    return `${diffMin} min${diffMin === 1 ? '' : 's'} before Day 1 starts`;
  }
  if (diffMin === 0) return 'Right as Day 1 starts';
  const after = Math.abs(diffMin);
  return `${after} min${after === 1 ? '' : 's'} after Day 1 starts`;
}

function countdownLabel(meetAtISO: string, nowMs: number): { label: string; tone: 'normal' | 'soon' | 'past' } {
  const diffSec = Math.floor((new Date(meetAtISO).getTime() - nowMs) / 1000);
  if (diffSec <= 0) return { label: 'Meetup time!', tone: 'past' };
  const h = Math.floor(diffSec / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  const label = h > 0 ? `Meet in ${h}h ${m}m` : `Meet in ${m}m`;
  return { label, tone: diffSec <= 300 ? 'soon' : 'normal' };
}

function mapsUrl(pin: MeetupPin, destination?: string): string {
  if (typeof pin.lat === 'number' && typeof pin.lng === 'number') {
    return `https://www.google.com/maps/search/?api=1&query=${pin.lat},${pin.lng}`;
  }
  const q = `${pin.place_name} ${destination || ''}`.trim();
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

const TONE_PILL: Record<'normal' | 'soon' | 'past', string> = {
  normal: 'bg-emerald-600 text-white',
  soon: 'bg-amber-500 text-white',
  past: 'bg-rose-500 text-white',
};

/**
 * Icon-free "Pre-Trip Meetup Point & Time" hero card.
 *
 * Prominent top-right hero slot. When a meetup is pinned it shows the meeting
 * location / landmark, exact date & time (with a "X mins before Day 1" note and
 * a live countdown pill), the landmark / instructions note, an "Open in Google
 * Maps" link, and an "Edit Meetup Point" button for hosts/editors. When nothing
 * is pinned it shows a welcoming prompt with an inline quick-set form
 * (Location Name, Meeting Time / Countdown, Landmark Note, Save) wired to
 * PUT /api/v1/trips/{trip_id}/meetup. Subscribes to Supabase Realtime so the
 * sidebar "Meetup Point Pin" banner stays in sync.
 */
export function HeroMeetupCard({ tripId, destination, canEdit = false, day1StartISO }: HeroMeetupCardProps) {
  const supabase = useMemo(() => createBrowserClient(), []);
  const channelName = useMemo(
    () => `trip-meetup-hero-${tripId}-${Math.random().toString(36).slice(2, 10)}`,
    [tripId]
  );
  const [meetup, setMeetup] = useState<MeetupPin | null>(null);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [preset, setPreset] = useState<number | null>(30);
  const [customTime, setCustomTime] = useState('');

  const load = useCallback(async () => {
    try {
      const res: MeetupResponse = await api.getMeetup(tripId);
      setMeetup(res.active ? res.meetup : null);
    } catch {
      /* non-critical */
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    try {
      const channel = supabase
        .channel(channelName)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'trip_meetup_pins', filter: `trip_id=eq.${tripId}` },
          () => {
            load();
          }
        )
        .subscribe();
      return () => {
        supabase.removeChannel(channel);
      };
    } catch {
      /* realtime unavailable */
    }
  }, [supabase, tripId, load, channelName]);

  useEffect(() => {
    if (!meetup) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [meetup]);

  const resetForm = () => {
    setName('');
    setNote('');
    setPreset(30);
    setCustomTime('');
    setError(null);
  };

  const startEdit = () => {
    if (meetup) {
      setName(meetup.place_name);
      setNote(meetup.landmark_note || '');
      setPreset(null);
      setCustomTime(toLocalInputValue(new Date(meetup.meet_at)));
    } else {
      resetForm();
    }
    setEditing(true);
  };

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        place_name: trimmed,
        landmark_note: note.trim() || null,
      };
      if (customTime) {
        const dt = new Date(customTime);
        if (!Number.isNaN(dt.getTime())) payload.meet_at_iso = dt.toISOString();
        else payload.minutes_from_now = preset ?? 30;
      } else {
        payload.minutes_from_now = preset ?? 30;
      }
      const res = await api.putMeetup(tripId, payload as never);
      setMeetup(res.active ? res.meetup : null);
      setEditing(false);
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save meetup point');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-700/80 bg-[#111827] p-5 shadow-lg shadow-black/30">
        <p className="text-sm font-semibold text-slate-300">Loading meetup point…</p>
      </div>
    );
  }

  // Editing / inline quick-set form.
  if (editing && canEdit) {
    return (
      <div className="rounded-2xl border border-orange-500/40 bg-[#111827] p-5 shadow-lg shadow-black/30">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white">{meetup ? 'Edit Meetup Point' : 'Set Meetup Point & Time'}</h3>
          {meetup && (
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                resetForm();
              }}
              className="px-3 py-1.5 text-xs font-semibold text-slate-100 rounded-lg border border-slate-700 bg-slate-800/90 hover:bg-slate-700 hover:border-orange-500/60 transition-all"
            >
              Cancel
            </button>
          )}
        </div>
        <p className="mt-1 text-xs font-semibold text-slate-300">
          Coordinate where and when everyone gathers before Day 1 begins.
        </p>

        <label className="mt-3 block text-[11px] font-bold uppercase tracking-wide text-slate-300" htmlFor="meetup-name">
          Location Name
        </label>
        <input
          id="meetup-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value.slice(0, 300))}
          placeholder="e.g., Belagavi Railway Station Main Gate"
          maxLength={300}
          className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-semibold text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/30"
        />

        <label className="mt-3 block text-[11px] font-bold uppercase tracking-wide text-slate-300">
          Meeting Time / Countdown
        </label>
        <div className="mt-1 flex flex-wrap gap-1.5">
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
                className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-all ${
                  active
                    ? 'border-orange-500 bg-orange-500/15 text-orange-300'
                    : 'border-slate-700 bg-slate-800/90 text-slate-100 hover:border-orange-500/60'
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
          aria-label="Custom meetup date and time"
          className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-semibold text-white focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/30"
        />

        <label className="mt-3 block text-[11px] font-bold uppercase tracking-wide text-slate-300" htmlFor="meetup-note">
          Landmark Note
        </label>
        <input
          id="meetup-note"
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value.slice(0, 500))}
          placeholder="e.g., Meet near Platform 1 clock tower"
          maxLength={500}
          className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-semibold text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/30"
        />

        {error && <p className="mt-2 text-xs font-semibold text-rose-400 break-words">{error}</p>}

        <button
          type="button"
          onClick={save}
          disabled={saving || !name.trim()}
          className="mt-3 w-full rounded-xl bg-orange-500 px-3 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-600 disabled:opacity-60"
        >
          {saving ? 'Saving…' : 'Save Meetup Point'}
        </button>
      </div>
    );
  }

  // Active meetup — prominent display.
  if (meetup) {
    const countdown = countdownLabel(meetup.meet_at, now);
    const relative = relativeToDay1(meetup.meet_at, day1StartISO);
    return (
      <div className="rounded-2xl border border-emerald-500/40 bg-[#111827] p-5 shadow-lg shadow-black/30">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">Pre-Trip Meetup Point</p>
            <p className="mt-1 text-base font-bold leading-snug text-white break-words">{meetup.place_name}</p>
          </div>
          <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold tabular-nums ${TONE_PILL[countdown.tone]}`}>
            {countdown.label}
          </span>
        </div>

        <p className="mt-2 text-sm font-bold text-slate-100 break-words">{formatMeetDate(meetup.meet_at)}</p>
        {relative && <p className="text-xs font-semibold text-slate-300">{relative}</p>}
        {meetup.landmark_note && (
          <p className="mt-1.5 text-sm font-semibold text-slate-200 leading-snug break-words">{meetup.landmark_note}</p>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <a
            href={mapsUrl(meetup, destination)}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800/90 hover:bg-slate-700 hover:border-orange-500/60 text-slate-100 font-semibold text-xs transition-all inline-flex items-center gap-1"
          >
            Open in Google Maps <span aria-hidden="true">↗</span>
          </a>
          {canEdit && (
            <button
              type="button"
              onClick={startEdit}
              className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800/90 hover:bg-slate-700 hover:border-orange-500/60 text-slate-100 font-semibold text-xs transition-all inline-flex items-center"
            >
              Edit Meetup Point
            </button>
          )}
        </div>
      </div>
    );
  }

  // No meetup yet.
  return (
    <div className="rounded-2xl border border-dashed border-orange-500/50 bg-[#111827] p-5 shadow-lg shadow-black/30">
      <p className="text-[10px] font-bold uppercase tracking-wider text-orange-400">Pre-Trip Meetup Point</p>
      <p className="mt-1.5 text-sm font-semibold text-slate-200 leading-snug">
        No pre-trip meetup spot set yet — coordinate where and when everyone gathers before Day 1 begins.
      </p>
      {canEdit ? (
        <button
          type="button"
          onClick={startEdit}
          className="mt-3 inline-flex items-center rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-bold text-white hover:bg-orange-600 transition-colors"
        >
          Set Meetup Point &amp; Time
        </button>
      ) : null}
    </div>
  );
}