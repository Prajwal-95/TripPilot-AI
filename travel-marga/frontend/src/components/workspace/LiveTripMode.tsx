'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  LocateFixed,
  Sparkles,
  AlertTriangle,
  Star,
  ArrowRight,
  Bell,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { api } from '@/lib/api-client';
import { createBrowserClient } from '@/lib/supabase';
import { googleMapsUrl } from '@/lib/maps';
import { TripWeatherCard } from '@/components/workspace/TripWeatherCard';
import { MeetupPinBanner } from '@/components/workspace/MeetupPinBanner';
import type {
  Day,
  LiveStatusResponse,
  SafetyCheckin,
  SafetyStatus,
  CabCard,
  Activity,
  ActivityPriority,
  LocationPingResponse,
  ReorganizeResponse,
  LiveWeatherResponse,
} from '@/types/api';

interface LiveTripModeProps {
  tripId: string;
  destination: string;
  startDate: string;
  endDate: string;
  days: Day[];
  currentUserId?: string;
  canEdit?: boolean;
  open: boolean;
  onClose: () => void;
  onItineraryChanged?: () => void;
  onOpenSafetyBriefing?: () => void;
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
    badge: 'bg-[#EAF6EE] text-[#0E5529] border-[#9FD3AF]',
    btn: 'bg-[#15803D] hover:bg-[#116B33] text-white',
  },
  need_help: {
    label: 'Need Help / SOS',
    short: 'Needs help',
    Icon: Siren,
    badge: 'bg-[#FFF4EA] text-[#C25E12] border-[#FFC99A]',
    btn: 'bg-[#FF8832] hover:bg-[#E8741F] text-white',
  },
};

const PRIORITY_META: Record<ActivityPriority, { label: string; cls: string }> = {
  must_see: { label: 'Must-See', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  flexible: { label: 'Flexible', cls: 'bg-[#FFF4EA] text-[#C25E12] border-[#FFC99A]' },
  optional: { label: 'Optional', cls: 'bg-neutral-100 text-neutral-600 border-neutral-200' },
};

const GPS_PING_INTERVAL_MS = 45_000; // ~45s
const GPS_MOVEMENT_THRESHOLD_M = 100; // or when moved >100m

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

function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Live Trip Mode — mobile-first on-the-ground companion.
 *
 * Sections:
 *  A. One-tap safety check-ins + live member status strip (Supabase Realtime).
 *  B. Today's focused timeline with priority badges, Google Maps + cab cards.
 *  C. Destination emergency & helplines (tap-to-call).
 *  Plus: opt-in Live GPS adaptive tracking, delay banner, and an AI
 *  priority-aware schedule re-organization preview/apply flow.
 */
export function LiveTripMode({
  tripId,
  destination,
  startDate,
  endDate,
  days,
  currentUserId,
  canEdit = false,
  open,
  onClose,
  onItineraryChanged,
  onOpenSafetyBriefing,
}: LiveTripModeProps) {
  const supabase = useMemo(() => createBrowserClient(), []);
  const [status, setStatus] = useState<LiveStatusResponse | null>(null);
  const [note, setNote] = useState('');
  const [posting, setPosting] = useState<SafetyStatus | null>(null);
  const [confirmSos, setConfirmSos] = useState(false);
  const [selectedDayId, setSelectedDayId] = useState<string | null>(null);
  const [cabCard, setCabCard] = useState<CabCard | null>(null);
  const [cabLoading, setCabLoading] = useState<string | null>(null);

  // Live destination weather (Open-Meteo, members only).
  const [liveWeather, setLiveWeather] = useState<LiveWeatherResponse | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);

  // Adaptive GPS state.
  const [gpsEnabled, setGpsEnabled] = useState(false);
  const [gpsState, setGpsState] = useState<'idle' | 'locating' | 'active' | 'denied' | 'unavailable'>('idle');
  const [delayInfo, setDelayInfo] = useState<LocationPingResponse | null>(null);
  const [reorgLoading, setReorgLoading] = useState(false);
  const [reorg, setReorg] = useState<ReorganizeResponse | null>(null);
  const [showReorg, setShowReorg] = useState(false);
  const [applying, setApplying] = useState(false);

  // Offline Zero-Signal Survival Pack export state.
  const [survivalLoading, setSurvivalLoading] = useState(false);
  const [survivalMsg, setSurvivalMsg] = useState<string | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const lastPingRef = useRef<number>(0);
  const lastPosRef = useRef<{ lat: number; lng: number } | null>(null);
  const coordsRef = useRef<{ lat: number; lng: number } | null>(null);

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

  // Fetch live destination weather when the drawer opens.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setWeatherLoading(true);
    api
      .getLiveWeather(tripId)
      .then((w) => {
        if (!cancelled) setLiveWeather(w);
      })
      .catch(() => {
        /* non-critical */
      })
      .finally(() => {
        if (!cancelled) setWeatherLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, tripId]);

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

  const orderedDays = useMemo(() => days.slice().sort((a, b) => a.day_index - b.day_index), [days]);
  const activeDay = orderedDays.find((d) => d.id === selectedDayId) ?? orderedDays[0] ?? null;
  const dayNumber = activeDay?.day_index ?? 1;

  const pingLocation = useCallback(
    async (lat: number, lng: number, accuracy?: number) => {
      coordsRef.current = { lat, lng };
      try {
        const res = await api.postLocationPing(tripId, {
          lat,
          lng,
          current_time_iso: new Date().toISOString(),
          day_number: dayNumber,
          accuracy_m: accuracy ?? null,
        });
        setDelayInfo(res);
      } catch {
        /* non-critical */
      }
    },
    [tripId, dayNumber]
  );

  // GPS watcher lifecycle.
  useEffect(() => {
    if (!open || !gpsEnabled) {
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsState('unavailable');
      setGpsEnabled(false);
      return;
    }
    setGpsState('locating');
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsState('active');
        const { latitude, longitude, accuracy } = pos.coords;
        const now = Date.now();
        const moved =
          !lastPosRef.current ||
          haversineM(lastPosRef.current.lat, lastPosRef.current.lng, latitude, longitude) >
            GPS_MOVEMENT_THRESHOLD_M;
        if (moved || now - lastPingRef.current > GPS_PING_INTERVAL_MS) {
          lastPingRef.current = now;
          lastPosRef.current = { lat: latitude, lng: longitude };
          pingLocation(latitude, longitude, accuracy);
        }
      },
      () => {
        setGpsState('denied');
        setGpsEnabled(false);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
    );
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [open, gpsEnabled, pingLocation]);

  if (!open) return null;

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

  const runReorganize = async () => {
    setReorgLoading(true);
    setShowReorg(true);
    setReorg(null);
    const coords = coordsRef.current ?? { lat: 0, lng: 0 };
    try {
      const res = await api.reorganizeDay(tripId, {
        lat: coords.lat,
        lng: coords.lng,
        current_time_iso: new Date().toISOString(),
        day_number: dayNumber,
        visited_activity_ids: [],
        delay_minutes: delayInfo?.delay_minutes ?? 15,
      });
      setReorg(res);
    } catch {
      setReorg(null);
    } finally {
      setReorgLoading(false);
    }
  };

  const applyReorg = async () => {
    if (!reorg) return;
    setApplying(true);
    try {
      await api.applyReorganization(tripId, {
        day_number: dayNumber,
        updated_today_activities: reorg.updated_today_activities as unknown as Record<string, any>[],
        moved_to_tomorrow: reorg.moved_to_tomorrow as unknown as Record<string, any>[],
      });
      setShowReorg(false);
      setReorg(null);
      setDelayInfo(null);
      onItineraryChanged?.();
    } catch {
      /* ignore */
    } finally {
      setApplying(false);
    }
  };

  const downloadSurvival = async () => {
    setSurvivalLoading(true);
    setSurvivalMsg(null);
    try {
      await api.downloadSurvivalPack(tripId, destination);
      setSurvivalMsg('Offline Survival Pack saved! Opens in Airplane Mode with zero internet.');
    } catch {
      setSurvivalMsg('Could not export the Offline Survival Pack. Please try again.');
    } finally {
      setSurvivalLoading(false);
      setTimeout(() => setSurvivalMsg(null), 4000);
    }
  };

  const emergency = status?.emergency_info;
  const members = status?.latest_member_statuses ?? [];
  const isDelayed = delayInfo?.is_delayed === true;
  const nextStopName = stops.find((s) => s.id === delayInfo?.next_stop_id)?.name;

  return (
    <div className="fixed inset-0 z-50 bg-ink-900/60 backdrop-blur-sm flex items-stretch sm:items-center justify-center">
      <div className="bg-sand-50 w-full sm:max-w-lg h-full sm:h-auto sm:max-h-[92vh] sm:rounded-2xl overflow-y-auto shadow-2xl flex flex-col">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 px-4 py-3 bg-white border-b border-ink-100">
          <span className="flex items-center gap-2 min-w-0">
            <span className="p-1.5 rounded-xl bg-[#FFF4EA] text-[#C25E12] shrink-0">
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

        {/* Delay banner */}
        {isDelayed && (
          <div className="mx-3 mt-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5">
            <p className="text-[12.5px] font-semibold text-amber-800 inline-flex items-start gap-1.5">
              <Bell size={15} className="mt-px shrink-0" />
              <span className="break-words">
                You&apos;re ~{delayInfo?.delay_minutes} min behind schedule
                {nextStopName ? <> for <span className="font-bold">{nextStopName}</span></> : null}. Let AI reorganize
                your remaining stops based on priority?
              </span>
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={runReorganize}
                disabled={reorgLoading}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-600 text-white text-[12px] font-semibold hover:bg-amber-700 disabled:opacity-60"
              >
                {reorgLoading ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} Preview Adjusted Plan
              </button>
              <button type="button" onClick={() => setDelayInfo(null)} className="px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-amber-700 hover:bg-amber-100">
                Dismiss
              </button>
            </div>
          </div>
        )}

        <div className="p-4 space-y-5">
          {/* Meetup Point & Live Countdown pin */}
          <MeetupPinBanner
            tripId={tripId}
            destination={destination}
            canEdit={canEdit}
            currentUserId={currentUserId}
            stops={stops.map((s) => ({ name: s.name, lat: s.lat, lng: s.lng }))}
          />

          {/* Live destination weather */}
          {(liveWeather || weatherLoading) && (
            <TripWeatherCard weather={liveWeather} loading={weatherLoading} />
          )}

          {/* Quick link: Know Before You Go safety & scam guide */}
          {onOpenSafetyBriefing && (
            <button
              type="button"
              onClick={onOpenSafetyBriefing}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 text-[13px] font-bold hover:bg-emerald-100 transition-colors"
            >
              <ShieldCheck size={16} className="shrink-0" /> Know Before You Go — Safety &amp; Scam Guide
            </button>
          )}

          {/* Offline Zero-Signal Survival Pack export */}
          <div>
            <button
              type="button"
              onClick={downloadSurvival}
              disabled={survivalLoading}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-terracotta-200 bg-terracotta-50 text-terracotta-700 text-[13px] font-bold hover:bg-terracotta-100 transition-colors disabled:opacity-60"
            >
              {survivalLoading ? <Loader2 size={16} className="animate-spin" /> : <WifiOff size={16} className="shrink-0" />}
              {survivalLoading ? 'Packing…' : '📴 Offline Survival Pack'}
            </button>
            {survivalMsg && (
              <p className="mt-1.5 text-[11.5px] text-terracotta-600 text-center break-words">{survivalMsg}</p>
            )}
          </div>

          {/* Adaptive GPS tracking */}
          <section className="rounded-xl border border-ink-200 bg-white p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 min-w-0">
                <span className={`p-1.5 rounded-lg shrink-0 ${gpsEnabled ? 'bg-emerald-50 text-emerald-600' : 'bg-sand-100 text-ink-400'}`}>
                  <LocateFixed size={16} />
                </span>
                <span className="min-w-0">
                  <span className="block text-[12.5px] font-semibold text-ink-900">Live GPS Adaptive Tracking</span>
                  <span className="block text-[10.5px] text-ink-400 truncate">
                    {gpsState === 'denied'
                      ? 'Location permission denied'
                      : gpsState === 'unavailable'
                      ? 'GPS not available on this device'
                      : gpsState === 'locating'
                      ? 'Locating…'
                      : gpsEnabled
                      ? 'On — pinging every ~45s / 100m'
                      : 'Off — tap to enable delay detection'}
                  </span>
                </span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={gpsEnabled}
                onClick={() => setGpsEnabled((v) => !v)}
                className={`shrink-0 relative w-11 h-6 rounded-full transition-colors ${gpsEnabled ? 'bg-emerald-500' : 'bg-ink-300'}`}
              >
                <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${gpsEnabled ? 'translate-x-5' : ''}`} />
              </button>
            </div>
            <button
              type="button"
              onClick={runReorganize}
              disabled={reorgLoading || stops.length === 0}
              className="mt-2 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-ink-900 text-white text-[12.5px] font-semibold hover:bg-ink-800 disabled:opacity-50"
            >
              {reorgLoading ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} Simulate Delay / Re-Optimize Now
            </button>
          </section>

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
                    className={`flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-bold transition-colors disabled:opacity-60 ${meta.btn} ${isSos && confirmSos ? 'ring-4 ring-[#FF8832]' : ''}`}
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
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-[13.5px] font-semibold text-ink-900 break-words">{stop.name}</p>
                          <span className={`inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-px rounded-full border ${PRIORITY_META[stop.priority ?? 'flexible'].cls}`}>
                            <Star size={9} /> {PRIORITY_META[stop.priority ?? 'flexible'].label}
                          </span>
                        </div>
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
              <Phone size={12} /> Emergency &amp; Helplines
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <EmergencyCard label="Police" numbers={emergency?.police} color="text-[#15803D] bg-[#EAF6EE] border-[#9FD3AF]" />
              <EmergencyCard label="Ambulance" numbers={emergency?.ambulance} color="text-[#C25E12] bg-[#FFF4EA] border-[#FFC99A]" />
              <EmergencyCard label="Women's Helpline" numbers={emergency?.women_helpline} color="text-[#15803D] bg-[#EAF6EE] border-[#9FD3AF]" />
              <EmergencyCard label="Tourist Helpline" numbers={emergency?.tourist_helpline} color="text-amber-700 bg-amber-50 border-amber-200" />
            </div>
            {emergency?.safety_tip && (
              <p className="mt-2 text-[11.5px] text-ink-500 leading-relaxed break-words">{emergency.safety_tip}</p>
            )}
          </section>
        </div>
      </div>

      {/* Re-organization preview modal */}
      {showReorg && (
        <div className="fixed inset-0 z-[65] bg-ink-900/60 backdrop-blur-sm flex items-stretch sm:items-center justify-center">
          <div className="bg-sand-50 w-full sm:max-w-lg h-full sm:h-auto sm:max-h-[92vh] sm:rounded-2xl overflow-y-auto shadow-2xl flex flex-col">
            <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 bg-white border-b border-ink-100">
              <span className="inline-flex items-center gap-2 text-sm font-bold text-ink-900">
                <Sparkles size={16} className="text-terracotta-500" /> Adjusted Plan Preview
              </span>
              <button type="button" onClick={() => setShowReorg(false)} aria-label="Close preview" className="p-1.5 rounded-lg text-ink-400 hover:bg-sand-100">
                <X size={18} />
              </button>
            </div>
            <div className="p-4 space-y-4">
              {reorgLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 size={28} className="animate-spin text-terracotta-500" />
                </div>
              ) : !reorg ? (
                <p className="text-sm text-ink-400 py-6 text-center">Could not build a preview. Please try again.</p>
              ) : (
                <>
                  <p className="text-[12.5px] text-ink-600 leading-relaxed break-words">{reorg.summary_reason}</p>

                  <ReorgGroup
                    title="Kept & Reordered"
                    icon={<CheckCircle2 size={13} className="text-emerald-600" />}
                    activities={reorg.updated_today_activities}
                    empty="No stops kept."
                  />
                  <ReorgGroup
                    title="Moved to Tomorrow (Must-See)"
                    icon={<ArrowRight size={13} className="text-amber-600" />}
                    activities={reorg.moved_to_tomorrow}
                    empty="No must-see stops shifted."
                  />
                  <ReorgGroup
                    title="Trimmed to Save Time"
                    icon={<XCircle size={13} className="text-neutral-500" />}
                    activities={reorg.dropped_activities}
                    empty="Nothing trimmed."
                  />

                  <div className="flex flex-col sm:flex-row justify-end gap-2 pt-1">
                    <button type="button" onClick={() => setShowReorg(false)} className="px-3 py-2 rounded-lg text-sm font-medium text-ink-500 hover:bg-sand-100">
                      Cancel
                    </button>
                    {canEdit ? (
                      <button
                        type="button"
                        onClick={applyReorg}
                        disabled={applying}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60"
                      >
                        {applying ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} Apply Adjusted Schedule
                      </button>
                    ) : (
                      <span className="text-[11px] text-ink-400 self-center">Only hosts/editors can apply this plan.</span>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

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

function ReorgGroup({
  title,
  icon,
  activities,
  empty,
}: {
  title: string;
  icon: React.ReactNode;
  activities: Activity[];
  empty: string;
}) {
  return (
    <div>
      <p className="text-[11px] uppercase tracking-wider font-semibold text-ink-400 mb-1.5 inline-flex items-center gap-1">
        {icon} {title}
      </p>
      {activities.length === 0 ? (
        <p className="text-[12px] text-ink-400">{empty}</p>
      ) : (
        <ul className="space-y-1.5">
          {activities.map((a) => (
            <li key={a.id} className="flex items-center gap-2 rounded-lg border border-ink-100 bg-white px-2.5 py-1.5">
              <span className="shrink-0 text-[11px] font-semibold text-ink-500 tabular-nums">{a.start_time}</span>
              <span className="flex-1 min-w-0 text-[12.5px] text-ink-700 truncate">{a.name}</span>
              <span className={`shrink-0 inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-px rounded-full border ${PRIORITY_META[a.priority ?? 'flexible'].cls}`}>
                <Star size={9} /> {PRIORITY_META[a.priority ?? 'flexible'].label}
              </span>
            </li>
          ))}
        </ul>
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