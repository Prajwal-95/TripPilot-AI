'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ShieldAlert,
  Navigation,
  CheckCircle2,
  CarFront,
  Siren,
  X,
  Maximize2,
  MapPin,
  Phone,
  Loader2,
  Clock,
  Users,
  XCircle,
} from 'lucide-react';
import { api } from '@/lib/api-client';
import { createBrowserClient } from '@/lib/supabase';
import { googleMapsUrl } from '@/lib/maps';
import type {
  Day,
  LiveStatusResponse,
  SafetyCheckin,
  SafetyStatus,
  CabCard,
} from '@/types/api';

interface LiveTripModeProps {
  tripId: string;
  destination: string;
  startDate: string;
  endDate: string;
  days: Day[];
  currentUserId?: string;
  open: boolean;
  onClose: () => void;
}

const STATUS_META: Record<SafetyStatus, { label: string; short: string; Icon: React.ComponentType<{ size?: number; className?: string }>; badge: string; btn: string }> = {
  reached_safely: {
    label: 'Reached Safely',
    short: 'Reached safely',
    Icon: CheckCircle2,
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    btn: 'bg-emerald-600 hover:bg-emerald-700 text-white',
  },
  heading_next: {
    label: 'Heading to Next Stop',
    short: 'Heading to next',
    Icon: CarFront,
    badge: 'bg-sky-50 text-sky-700 border-sky-200',
    btn: 'bg-sky-600 hover:bg-sky-700 text-white',
  },
  need_help: {
    label: 'Need Help / SOS',
    short: 'Needs help',
    Icon: Siren,
    badge: 'bg-red-50 text-red-700 border-red-200',
    btn: 'bg-red-600 hover:bg-red-700 text-white',
  },
};

function timeAgo(iso: string): string {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const diff = Math.max(0, Date.now() - then);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Live Trip Mode — mobile-first on-the-ground companion.
 *
 * Full-screen overlay with three sections:
 *  A. One-tap safety check-ins + live member status strip (Supabase Realtime).
 *  B. Today's focused timeline with Google Maps + "Show Cab Driver" cards.
 *  C. Destination emergency & helplines (tap-to-call).
 */
export function LiveTripMode({
  tripId,
  destination,
  startDate,
  endDate,
  days,
  currentUserId,
  open,
  onClose,
}: LiveTripModeProps) {
  const supabase = useMemo(() => createBrowserClient(), []);
  const [status, setStatus] = useState<LiveStatusResponse | null>(null);
  const [note, setNote] = useState('');
  const [posting, setPosting] = useState<SafetyStatus | null>(null);
  const [confirmSos, setConfirmSos] = useState(false);
  const [selectedDayId, setSelectedDayId] = useState<string | null>(null);
  const [cabCard, setCabCard] = useState<CabCard | null>(null);
  const [cabLoading, setCabLoading] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setStatus(await api.getLiveStatus(tripId));
    } catch {
      /* non-critical */
    }
  }, [tripId]);

  useEffect(() => {
    if (!open) return;
    load();
  }, [open, load]);

  // Live member status updates.
  useEffect(() => {
    if (!open) return;
    const channel = supabase
      .channel(`live-safety-${tripId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trip_safety_checkins', filter: `trip_id=eq.${tripId}` }, () => {
        load();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [open, supabase, tripId, load]);

  // Default the selected day to today (or Day 1 before the trip starts).
  useEffect(() => {
    if (!open) return;
    const today = todayStr();
    const match = days.find((d) => d.date === today);
    if (match) setSelectedDayId(match.id);
    else if (!selectedDayId && days.length > 0) setSelectedDayId(days[0].id);
  }, [open, days, selectedDayId]);

  if (!open) return null;

  const orderedDays = days.slice().sort((a, b) => a.day_index - b.day_index);
  const activeDay = orderedDays.find((d) => d.id === selectedDayId) ?? orderedDays[0] ?? null;
  const stops = activeDay
    ? (activeDay.activities ?? []).slice().sort((a, b) => a.position - b.position)
    : [];

  const checkinPlace = activeDay?.theme || stops[0]?.name || '';

  const post = async (s: SafetyStatus) => {
    if (s === 'need_help' && !confirmSos) {
      setConfirmSos(true);
      return;
    }
    setPosting(s);
    try {
      setStatus(
        await api.postSafetyCheckin(tripId, {
          status: s,
          place_name: checkinPlace || null,
          note: note.trim() || null,
        })
      );
      setNote('');
      setConfirmSos(false);
    } catch {
      /* ignore */
    } finally {
      setPosting(null);
    }
  };

  const openCab = async (place: string, address: string) => {
    setCabLoading(place);
    setCabCard(null);
    try {
      setCabCard(
        await api.getCabCard(tripId, { place_name: place, address, destination })
      );
    } catch {
      setCabCard({ english: address || place, local: '', phonetic: '', language: '' });
    } finally {
      setCabLoading(null);
    }
  };

  const emergency = status?.emergency_info;
  const members = status?.latest_member_statuses ?? [];

  return (
    <div className="fixed inset-0 z-50 bg-ink-900/60 backdrop-blur-sm flex items-stretch sm:items-center justify-center">
      <div className="bg-sand-50 w-full sm:max-w-lg h-full sm:h-auto sm:max-h-[92vh] sm:rounded-2xl overflow-y-auto shadow-2xl flex flex-col">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 px-4 py-3 bg-white border-b border-ink-100">
          <span className="flex items-center gap-2 min-w-0">
            <span className="p-1.5 rounded-xl bg-red-50 text-red-600 shrink-0">
              <ShieldAlert size={18} />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold text-ink-900 truncate">Live Trip Mode</span>
              <span className="block text-[11px] text-ink-400 truncate">{destination}</span>
            </span>
          </span>
          <button type="button" onClick={onClose} aria-label="Close live mode" className="p-1.5 rounded-lg text-ink-400 hover:bg-sand-100">
            <X size={18} />
          </button>
        </div>

        <div className="p-4 space-y-5">
          {/* Section A — check-ins */}
          <section>
            <h3 className="text-[11px] uppercase tracking-wider font-semibold text-ink-400 mb-2">One-Tap Check-In</h3>
            <div className="grid grid-cols-1 gap-2">
              {(Object.keys(STATUS_META) as SafetyStatus[]).map((s) => {
                const meta = STATUS_META[s];
                const isSos = s === 'need_help';
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => post(s)}
                    disabled={posting !== null}
                    className={`flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-bold transition-colors disabled:opacity-60 ${meta.btn} ${isSos && confirmSos ? 'ring-4 ring-red-300' : ''}`}
                  >
                    {posting === s ? <Loader2 size={18} className="animate-spin" /> : <meta.Icon size={18} />}
                    {isSos && confirmSos ? 'Tap again to confirm SOS' : meta.label}
                  </button>
                );
              })}
            </div>
            {confirmSos && (
              <button type="button" onClick={() => setConfirmSos(false)} className="mt-1.5 text-[11px] text-ink-400 hover:text-ink-600">
                Cancel SOS
              </button>
            )}
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Quick note (cab number, landmark…)"
              className="mt-2 w-full px-3 py-2 text-[13px] bg-white border border-ink-200 rounded-xl focus:ring-2 focus:ring-terracotta-500 outline-none"
            />
            {checkinPlace && (
              <p className="mt-1 text-[11px] text-ink-400 inline-flex items-center gap-1">
                <MapPin size={11} /> Current stop: {checkinPlace}
              </p>
            )}
          </section>

          {/* Live member status strip */}
          <section>
            <h3 className="text-[11px] uppercase tracking-wider font-semibold text-ink-400 mb-2 inline-flex items-center gap-1">
              <Users size={12} /> Live Member Status
            </h3>
            {members.length === 0 ? (
              <p className="text-[12px] text-ink-400">No check-ins yet — be the first to tap above.</p>
            ) : (
              <ul className="space-y-1.5">
                {members.map((m) => (
                  <MemberStatusRow key={m.user_id} checkin={m} isMe={m.user_id === currentUserId} />
                ))}
              </ul>
            )}
          </section>

          {/* Section B — today's timeline */}
          <section>
            <h3 className="text-[11px] uppercase tracking-wider font-semibold text-ink-400 mb-2 inline-flex items-center gap-1">
              <Navigation size={12} /> Today&apos;s Stops
            </h3>
            {orderedDays.length > 1 && (
              <div className="flex gap-1.5 overflow-x-auto pb-1 mb-2">
                {orderedDays.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setSelectedDayId(d.id)}
                    className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                      activeDay?.id === d.id ? 'bg-terracotta-600 text-white border-terracotta-600' : 'bg-white text-ink-500 border-ink-200'
                    }`}
                  >
                    Day {d.day_index}
                  </button>
                ))}
              </div>
            )}
            {stops.length === 0 ? (
              <p className="text-[12px] text-ink-400">No stops planned for this day.</p>
            ) : (
              <ul className="space-y-2">
                {stops.map((stop, idx) => (
                  <li key={stop.id} className="rounded-xl border border-ink-200 bg-white p-2.5">
                    <div className="flex items-start gap-2">
                      <span className="shrink-0 mt-0.5 w-5 h-5 rounded-full bg-terracotta-100 text-terracotta-700 text-[11px] font-bold flex items-center justify-center">
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13.5px] font-semibold text-ink-900 break-words">{stop.name}</p>
                        {stop.location_name && (
                          <p className="text-[11.5px] text-ink-400 break-words">{stop.location_name}</p>
                        )}
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          <a
                            href={googleMapsUrl(stop)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-lg bg-sand-100 text-ink-600 hover:bg-sand-200"
                          >
                            <MapPin size={12} /> Maps
                          </a>
                          <button
                            type="button"
                            onClick={() => openCab(stop.name, stop.location_name)}
                            disabled={cabLoading === stop.name}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-lg bg-ink-900 text-white hover:bg-ink-800 disabled:opacity-60"
                          >
                            {cabLoading === stop.name ? <Loader2 size={12} className="animate-spin" /> : <Maximize2 size={12} />} Show Cab Driver
                          </button>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Section C — emergency numbers */}
          <section>
            <h3 className="text-[11px] uppercase tracking-wider font-semibold text-ink-400 mb-2 inline-flex items-center gap-1">
              <Phone size={12} /> Emergency & Helplines
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <EmergencyCard label="Police" numbers={emergency?.police} color="text-sky-700 bg-sky-50 border-sky-200" />
              <EmergencyCard label="Ambulance" numbers={emergency?.ambulance} color="text-red-700 bg-red-50 border-red-200" />
              <EmergencyCard label="Women's Helpline" numbers={emergency?.women_helpline} color="text-pink-700 bg-pink-50 border-pink-200" />
              <EmergencyCard label="Tourist Helpline" numbers={emergency?.tourist_helpline} color="text-amber-700 bg-amber-50 border-amber-200" />
            </div>
            {emergency?.safety_tip && (
              <p className="mt-2 text-[11.5px] text-ink-500 leading-relaxed break-words">{emergency.safety_tip}</p>
            )}
          </section>
        </div>
      </div>

      {/* Cab driver full-screen overlay */}
      {(cabCard || cabLoading) && (
        <div className="fixed inset-0 z-[60] bg-white flex flex-col">
          <div className="flex items-center justify-between px-4 py-3 border-b border-ink-100">
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-ink-700">
              <CarFront size={18} /> Show the driver
            </span>
            <button
              type="button"
              onClick={() => {
                setCabCard(null);
                setCabLoading(null);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-ink-900 text-white text-sm font-semibold"
            >
              <XCircle size={16} /> Close
            </button>
          </div>
          <div className="flex-1 overflow-y-auto flex flex-col items-center justify-center gap-6 px-5 py-8 text-center">
            {cabLoading && !cabCard ? (
              <Loader2 size={32} className="animate-spin text-terracotta-500" />
            ) : (
              <>
                {cabCard?.language && (
                  <span className="text-xs uppercase tracking-widest font-semibold text-ink-400">{cabCard.language}</span>
                )}
                {cabCard?.local && (
                  <p className="text-4xl sm:text-5xl font-bold text-ink-900 leading-tight break-words" dir="auto">
                    {cabCard.local}
                  </p>
                )}
                {cabCard?.phonetic && (
                  <p className="text-xl sm:text-2xl text-ink-500 break-words">{cabCard.phonetic}</p>
                )}
                <div className="w-full border-t border-ink-100 pt-4">
                  <p className="text-2xl sm:text-3xl font-semibold text-ink-800 break-words">{cabCard?.english}</p>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function MemberStatusRow({ checkin, isMe }: { checkin: SafetyCheckin; isMe: boolean }) {
  const meta = STATUS_META[checkin.status];
  return (
    <li className="flex items-center gap-2 rounded-lg border border-ink-100 bg-white px-2.5 py-1.5">
      <span className={`shrink-0 inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full border ${meta.badge}`}>
        <meta.Icon size={11} /> {meta.short}
      </span>
      <span className="flex-1 min-w-0 text-[12.5px] text-ink-700 truncate">
        {checkin.user_name}
        {isMe ? ' (you)' : ''}
        {checkin.place_name ? ` · ${checkin.place_name}` : ''}
      </span>
      <span className="shrink-0 inline-flex items-center gap-0.5 text-[10.5px] text-ink-400">
        <Clock size={10} /> {timeAgo(checkin.created_at)}
      </span>
    </li>
  );
}

function EmergencyCard({
  label,
  numbers,
  color,
}: {
  label: string;
  numbers?: string[];
  color: string;
}) {
  return (
    <div className={`rounded-xl border px-3 py-2 ${color}`}>
      <p className="text-[11px] font-semibold uppercase tracking-wider opacity-80">{label}</p>
      <div className="mt-0.5 flex flex-wrap gap-1.5">
        {(numbers && numbers.length > 0 ? numbers : ['112']).map((n) => (
          <a
            key={n}
            href={`tel:${n}`}
            className="inline-flex items-center gap-1 text-lg font-bold tabular-nums hover:underline"
          >
            <Phone size={14} /> {n}
          </a>
        ))}
      </div>
    </div>
  );
}