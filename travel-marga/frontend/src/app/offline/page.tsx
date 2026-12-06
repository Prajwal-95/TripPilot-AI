'use client';

import React from 'react';
import Link from 'next/link';
import { WifiOff, Map, BookOpen, Phone, BatteryCharging, ArrowRight, CheckCircle2 } from 'lucide-react';

/**
 * Offline Survival Guide — a concise, static explainer for the Zero-Signal
 * Offline Survival Pack. Linked from the dashboard footer.
 */

const STEPS = [
  { icon: <Map size={18} className="text-terracotta-500" />, title: 'Full itinerary & maps', body: 'Every day, activity, address and map tile is cached on-device before you lose signal.' },
  { icon: <BookOpen size={18} className="text-forest-500" />, title: 'Bookings & confirmations', body: 'Hotel, cab and ticket confirmations stay readable offline — no more screenshot scavenger hunts.' },
  { icon: <Phone size={18} className="text-ocean-500" />, title: 'Emergency contacts', body: 'Local emergency numbers, your group and your host are one tap away, even with no data.' },
  { icon: <BatteryCharging size={18} className="text-violet-500" />, title: 'Low-battery friendly', body: 'The pack is lightweight and renders instantly, so a dying battery never strands your plan.' },
];

export default function OfflineGuidePage() {
  return (
    <main className="min-h-screen bg-canvas">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 py-14">
        <div className="mb-8 flex items-center gap-3">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-terracotta-50">
            <WifiOff size={24} className="text-terracotta-500" />
          </span>
          <div>
            <h1 className="font-serif text-3xl font-bold text-ink-900">Offline Survival Guide</h1>
            <p className="text-sm text-ink-500">Your whole trip, working with zero signal.</p>
          </div>
        </div>

        <p className="mb-8 text-ink-600 leading-relaxed">
          The Zero-Signal Offline Survival Pack bundles everything you need into a single download from any trip
          workspace. No data, no signal, no problem.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-10">
          {STEPS.map((s) => (
            <div key={s.title} className="rounded-2xl border border-ink-200/70 bg-white p-5 shadow-subtle">
              <div className="mb-2">{s.icon}</div>
              <p className="text-sm font-bold text-ink-900">{s.title}</p>
              <p className="mt-1 text-sm text-ink-500 leading-relaxed">{s.body}</p>
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-forest-100 bg-forest-50/60 p-5 mb-10">
          <p className="flex items-center gap-2 text-sm font-semibold text-forest-700 mb-2">
            <CheckCircle2 size={16} /> How to download a pack
          </p>
          <ol className="list-decimal list-inside space-y-1 text-sm text-ink-600">
            <li>Open any trip workspace.</li>
            <li>In the sidebar, open <strong>Trip Settings &amp; Exports</strong>.</li>
            <li>Tap <strong>Offline Survival Pack</strong> and save it to your device.</li>
          </ol>
        </div>

        <Link
          href="/trips/new"
          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-terracotta-500 to-terracotta-400 px-5 py-3 text-sm font-bold text-white shadow-card transition-all hover:from-terracotta-600 hover:to-terracotta-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-500 focus-visible:ring-offset-2"
        >
          Plan a Trip <ArrowRight size={16} />
        </Link>
      </div>
    </main>
  );
}