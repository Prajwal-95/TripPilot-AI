'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, ChevronDown, Sparkles, ShieldCheck, WifiOff, SplitSquareHorizontal, RefreshCw } from 'lucide-react';

/**
 * Editorial SaaS trust sections rendered below "Your Trips" on the dashboard:
 *   1. Quick-Start Templates strip (clone a ready-made getaway in one click).
 *   2. Collapsible Traveler FAQ accordion.
 *   3. Clean SaaS footer with quick links + copyright bar.
 */

const TEMPLATES = [
  { id: 'goa', name: 'Goa Coastal Escape', meta: '3 days · Beach · Comfortable', grad: 'from-sky-400 via-cyan-500 to-teal-500' },
  { id: 'gokarna', name: 'Gokarna Beach & Temple Trail', meta: '3 days · Spiritual · Budget', grad: 'from-amber-400 via-orange-500 to-rose-500' },
  { id: 'coorg', name: 'Coorg Coffee & Mist Retreat', meta: '3 days · Nature · Comfortable', grad: 'from-emerald-400 via-green-500 to-teal-600' },
];

const FAQS = [
  {
    q: 'How does the AI Itinerary Re-Roll work?',
    a: 'Tap “Regenerate AI Plan” on any day and TripPilot rebuilds that day from scratch — balancing travel time, opening hours, weather and your group’s pace — while keeping the rest of your trip untouched.',
    icon: <RefreshCw size={16} className="text-terracotta-500" />,
  },
  {
    q: 'Is group travel safety-filtered?',
    a: 'Yes. Every community trip carries a group preference (Ladies Only / Gents Only / Open to All) and a live Safety & Scam Guide, so you always know who you’re travelling with and what to watch out for.',
    icon: <ShieldCheck size={16} className="text-forest-500" />,
  },
  {
    q: 'What are Zero-Signal Offline Survival Packs?',
    a: 'One tap downloads your full itinerary, maps, bookings and emergency contacts into an offline pack — so the plan keeps working even with no signal, no data and a dead battery bank.',
    icon: <WifiOff size={16} className="text-ocean-500" />,
  },
  {
    q: 'How does Splitwise expense tracking work?',
    a: 'Log shared expenses in the Expense Splitter and TripPilot keeps a running balance per traveler, then computes the fewest possible settlements to clear everyone up at the end of the trip.',
    icon: <SplitSquareHorizontal size={16} className="text-violet-500" />,
  },
];

function TemplateStrip() {
  const router = useRouter();
  return (
    <section className="mb-10">
      <div className="mb-4 flex items-center gap-2">
        <Sparkles size={18} className="text-terracotta-500" />
        <h2 className="font-serif text-xl font-bold text-ink-900">Clone a Ready-Made Getaway</h2>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {TEMPLATES.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => router.push(`/trips/new?template=${t.id}`)}
            className="group relative overflow-hidden rounded-2xl border border-ink-200/70 bg-white text-left shadow-subtle transition-all duration-200 hover:-translate-y-1 hover:shadow-card hover:border-terracotta-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-500"
          >
            <div className={`h-16 bg-gradient-to-br ${t.grad}`} />
            <div className="p-4">
              <p className="text-sm font-bold text-ink-900 group-hover:text-terracotta-600 transition-colors">{t.name}</p>
              <p className="mt-0.5 text-xs text-ink-500">{t.meta}</p>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-terracotta-600">
                Use Template <ArrowRight size={13} />
              </span>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}

function FaqAccordion() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section className="mb-10">
      <h2 className="mb-4 font-serif text-xl font-bold text-ink-900">Traveler FAQs</h2>
      <div className="overflow-hidden rounded-2xl border border-ink-200/70 bg-white shadow-subtle">
        {FAQS.map((f, i) => {
          const isOpen = open === i;
          return (
            <div key={f.q} className={i > 0 ? 'border-t border-ink-200/60' : ''}>
              <button
                type="button"
                onClick={() => setOpen(isOpen ? null : i)}
                aria-expanded={isOpen}
                className="flex w-full items-center gap-3 px-5 py-4 text-left hover:bg-terracotta-50/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-forest-500"
              >
                <span className="shrink-0">{f.icon}</span>
                <span className="flex-1 text-sm font-semibold text-ink-900">{f.q}</span>
                <ChevronDown size={16} className={`shrink-0 text-ink-400 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
              </button>
              {isOpen && (
                <div className="px-5 pb-4 pl-12 text-sm text-ink-500 leading-relaxed">{f.a}</div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function SaasFooter() {
  return (
    <footer className="mt-4 border-t border-ink-200/70 pt-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <Link href="/dashboard" className="text-ink-600 hover:text-terracotta-600 transition-colors">Dashboard</Link>
          <Link href="/community" className="text-ink-600 hover:text-terracotta-600 transition-colors">Community Hub</Link>
          <Link href="/trips/new" className="text-ink-600 hover:text-terracotta-600 transition-colors">Create Trip</Link>
          <Link href="/offline" className="text-ink-600 hover:text-terracotta-600 transition-colors">Offline Survival Guide</Link>
        </div>
        <p className="text-xs text-ink-400">© {new Date().getFullYear()} TripPilot AI. All rights reserved.</p>
      </div>
    </footer>
  );
}

export function DashboardTrustSections() {
  return (
    <>
      <TemplateStrip />
      <FaqAccordion />
      <SaasFooter />
    </>
  );
}