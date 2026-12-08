'use client';

import React, { useEffect, useState } from 'react';
import { Calendar, Users, ArrowRight, MapPin, ShieldCheck } from 'lucide-react';
import type { Trip } from '@/types/api';
import { useDestinationImage } from '@/lib/destination-images';

/**
 * Editorial SaaS travel card (inspired by yourtravelgenie.in).
 *
 * Layout: a curated destination-gradient banner with a top-left date pill and
 * a top-right status / safety badge, then a clean body with bold title,
 * destination subtitle, duration + travelers, a budget pill, and a full-width
 * primary CTA. Optional footer slot for Edit / Delete / Join actions.
 */

const DEST_GRADIENTS = [
  'from-[#FF8832] via-[#FFA15C] to-[#15803D]',
  'from-[#15803D] via-[#3E9E63] to-[#FF8832]',
  'from-[#FFF4EA] via-[#FFE6D0] to-[#FFC99A]',
  'from-[#EAF6EE] via-[#CDE9D6] to-[#9FD3AF]',
  'from-[#FF8832] via-[#FFA15C] to-[#FFC99A]',
  'from-[#EAF6EE] via-[#9FD3AF] to-[#FF8832]',
  'from-[#FFF4EA] via-[#FFE6D0] to-[#15803D]',
];

function gradientFor(seed: string): string {
  let h = 0;
  for (let i = 0; i < (seed || '').length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return DEST_GRADIENTS[h % DEST_GRADIENTS.length];
}

function getTripStatus(startDate: string, endDate: string): 'Past' | 'Ongoing' | 'Upcoming' {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = new Date(startDate);
  start.setHours(0, 0, 0, 0);
  const end = new Date(endDate);
  end.setHours(0, 0, 0, 0);
  if (end < today) return 'Past';
  if (start <= today && today <= end) return 'Ongoing';
  return 'Upcoming';
}

function formatBudget(budgetMinor: number, currency: string): string {
  const major = (budgetMinor ?? 0) / 100;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency || 'INR',
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(major);
  } catch {
    return `${currency || '₹'}${major.toLocaleString('en-US')}`;
  }
}

function datePill(startDate: string, endDate: string): string {
  const fmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
  try {
    return `${fmt.format(new Date(startDate))} – ${fmt.format(new Date(endDate))}`.toUpperCase();
  } catch {
    return '';
  }
}

function durationDays(startDate: string, endDate: string): number {
  const s = new Date(startDate).getTime();
  const e = new Date(endDate).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 1;
  return Math.round((e - s) / 86_400_000) + 1;
}

const GROUP_PREF_LABEL: Record<string, string> = {
  ladies_only: 'LADIES ONLY',
  gents_only: 'GENTS ONLY',
  both: 'OPEN TO ALL',
};

export interface SaasTripCardProps {
  trip: Trip;
  ctaLabel?: string;
  onOpen: () => void;
  /** Optional footer actions (Edit / Delete / Request to Join, etc.). */
  footer?: React.ReactNode;
}

export function SaasTripCard({ trip, ctaLabel = 'Open Workspace', onOpen, footer }: SaasTripCardProps) {
  const status = getTripStatus(trip.start_date, trip.end_date);
  const groupPref = (trip as unknown as { group_preference?: string }).group_preference;
  const safetyBadge = groupPref && GROUP_PREF_LABEL[groupPref]
    ? GROUP_PREF_LABEL[groupPref]
    : status === 'Ongoing'
      ? 'ACTIVE TRIP'
      : status.toUpperCase();

  // Real photograph of this trip's exact destination (cached). Falls back to
  // the themed gradient when no real place photo exists / while it loads.
  const destinationPhoto = useDestinationImage(trip.destination);
  const [photoFailed, setPhotoFailed] = useState(false);
  useEffect(() => {
    setPhotoFailed(false);
  }, [destinationPhoto]);
  const showPhoto = Boolean(destinationPhoto) && !photoFailed;

  return (
    <div className="group relative flex flex-col overflow-hidden rounded-2xl border border-ink-200/70 bg-white shadow-subtle transition-all duration-200 hover:-translate-y-1 hover:shadow-card hover:border-terracotta-500/40">
      {/* Destination banner — real destination photograph + dark scrim */}
      <div className={`relative h-28 bg-gradient-to-br ${gradientFor(trip.destination)}`}>
        {showPhoto && (
          <img
            src={destinationPhoto as string}
            alt={trip.destination}
            loading="lazy"
            onError={() => setPhotoFailed(true)}
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}
        {/* Dark scrim so white badges + labels stay readable over any photo */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-black/35" />

        <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-ink-800 shadow-sm">
          {datePill(trip.start_date, trip.end_date)}
        </span>
        <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-ink-900/70 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur-sm">
          <ShieldCheck size={11} /> {safetyBadge}
        </span>
        <div className="absolute bottom-3 left-4 right-4">
          <p className="flex items-center gap-1 text-[11px] font-medium text-white/90">
            <MapPin size={12} className="shrink-0" /> <span className="truncate">{trip.destination}</span>
          </p>
        </div>

        {/* Curved white wave divider into the card body */}
        <svg
          className="absolute -bottom-px left-0 h-3 w-full text-white"
          viewBox="0 0 400 16"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d="M0 10 C 80 2, 160 2, 240 9 C 300 14, 360 14, 400 8 L400 16 L0 16 Z" fill="currentColor" />
        </svg>
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col p-4">
        <h3 className="line-clamp-1 text-base font-bold text-ink-900">{trip.title}</h3>
        <p className="mt-0.5 line-clamp-1 text-xs text-ink-500">{trip.destination}</p>

        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-500">
          <span className="inline-flex items-center gap-1">
            <Calendar size={13} className="text-ink-400" /> {durationDays(trip.start_date, trip.end_date)} Days
          </span>
          <span className="inline-flex items-center gap-1">
            <Users size={13} className="text-ink-400" /> {trip.travelers} traveler{trip.travelers === 1 ? '' : 's'}
          </span>
        </div>

        <div className="mt-3">
          <span className="inline-flex items-center rounded-full bg-terracotta-50 px-2.5 py-1 text-xs font-bold text-terracotta-700">
            {formatBudget(trip.budget_minor, trip.currency)}
          </span>
        </div>

        <div className="mt-4 flex-1" />

        <button
          type="button"
          onClick={onOpen}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-terracotta-500 to-terracotta-400 px-4 py-2.5 text-sm font-bold text-white shadow-card transition-all duration-200 hover:from-terracotta-600 hover:to-terracotta-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-500 focus-visible:ring-offset-2"
        >
          {ctaLabel} <ArrowRight size={16} />
        </button>

        {footer && <div className="mt-2.5">{footer}</div>}
      </div>
    </div>
  );
}