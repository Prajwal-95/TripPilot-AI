'use client';

import React from 'react';
import { MapPin, Calendar, ArrowRight, Sparkles, Users } from 'lucide-react';
import type { ExploreTripCardData } from '@/lib/explore-data';

function formatBudget(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: currency || 'INR',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency || '₹'}${amount.toLocaleString('en-IN')}`;
  }
}

interface ExploreTripCardProps {
  card: ExploreTripCardData;
  /** Curated cards clone into /trips/new; community cards open the join flow. */
  onAction: (card: ExploreTripCardData) => void;
}

export function ExploreTripCard({ card, onAction }: ExploreTripCardProps) {
  const isCurated = card.kind === 'curated';
  const actionLabel = isCurated ? 'Clone & Customize' : 'View / Request to Join';

  return (
    <article className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-ink-200/70 bg-white shadow-subtle transition-all duration-200 hover:-translate-y-1 hover:shadow-card hover:border-terracotta-500/40">
      {/* Top visual image header */}
      <div
        className={`relative h-52 overflow-hidden bg-gradient-to-br ${card.gradient}`}
        style={{
          backgroundImage: `linear-gradient(180deg, rgba(0,0,0,0.18) 0%, rgba(0,0,0,0.05) 45%, rgba(0,0,0,0.28) 100%), url("${card.image}")`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
        role="img"
        aria-label={`${card.destination} landscape`}
      >
        {/* Top-left orange date pill */}
        <span className="absolute left-3 top-3 rounded-full bg-[#FF8832] px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-white shadow-sm">
          {card.dateLabel}
        </span>

        {/* Top-right status badge — forest-green for live trips, white otherwise */}
        <span
          className={
            card.live
              ? 'absolute right-3 top-3 rounded-full bg-emerald-600 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-white shadow-sm'
              : 'absolute right-3 top-3 rounded-full bg-white px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-ink-900 shadow-sm'
          }
        >
          {card.status}
        </span>

        {/* Subtle white curved wave along the bottom edge */}
        <svg
          className="pointer-events-none absolute bottom-0 left-0 h-8 w-full text-white"
          viewBox="0 0 400 40"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M0,22 C80,42 160,6 240,20 C310,32 360,34 400,24 L400,40 L0,40 Z"
            fill="currentColor"
          />
        </svg>
      </div>

      {/* Clean card body */}
      <div className="flex flex-1 flex-col p-5">
        <h3 className="line-clamp-1 text-lg font-bold text-ink-900">{card.title}</h3>

        <p className="mt-1 flex items-center gap-1 text-sm text-ink-500">
          <MapPin size={14} className="shrink-0 text-terracotta-500" />
          <span className="truncate">{card.destination}</span>
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-600">
          <span className="inline-flex items-center gap-1">
            <Calendar size={14} className="text-ink-400" /> {card.days} Days
          </span>
          <span className="inline-flex items-center gap-1 font-semibold text-ink-900">
            {formatBudget(card.budget, card.currency)}
          </span>
          {card.host && (
            <span className="inline-flex items-center gap-1 text-xs text-ink-500">
              <Users size={13} className="text-forest-500" /> {card.host}
            </span>
          )}
        </div>

        {/* Travel-style tags */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {card.styles.map((s) => (
            <span
              key={s}
              className="rounded-full bg-sand-100 px-2.5 py-0.5 text-[11px] font-medium text-ink-600"
            >
              {s}
            </span>
          ))}
        </div>

        {/* Demo template helper note */}
        {card.note && (
          <p className="mt-3 rounded-lg bg-sand-50 px-3 py-2 text-[11px] leading-snug text-ink-500">
            {card.note}
          </p>
        )}

        <div className="mt-4 flex-1" />

        <button
          type="button"
          onClick={() => onAction(card)}
          className={
            isCurated
              ? 'inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-card transition-colors hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2'
              : 'inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#FF8832] px-4 py-2.5 text-sm font-semibold text-white shadow-card transition-colors hover:bg-[#f57a20] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8832] focus-visible:ring-offset-2'
          }
        >
          {isCurated ? <Sparkles size={15} /> : <ArrowRight size={15} />}
          {actionLabel}
        </button>
      </div>
    </article>
  );
}

export default ExploreTripCard;