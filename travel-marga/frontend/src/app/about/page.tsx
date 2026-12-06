'use client';

import Link from 'next/link';
import { Compass, ShieldCheck, WifiOff, ArrowRight, Mail, Sparkles } from 'lucide-react';
import { Navbar } from '@/components/layout/navbar';
import { SaasFooter } from '@/components/layout/saas-footer';

const HERO_IMAGE =
  'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1600&q=80';
const STORY_IMAGE =
  'https://images.unsplash.com/photo-1533587851505-d119e13fa0d0?auto=format&fit=crop&w=1200&q=80';

const PILLARS = [
  {
    icon: <Sparkles size={22} className="text-orange-600" />,
    title: 'Smart Sightseeing-First AI Itineraries',
    body:
      'Our AI plans every day around real landmarks, nature, heritage and viewpoints — never filler meal breaks — then re-rolls any day in one tap while keeping the rest of your trip untouched.',
  },
  {
    icon: <ShieldCheck size={22} className="text-emerald-600" />,
    title: 'Safety-Verified Group Travel & Live Companion Tools',
    body:
      'Every community trip carries a group preference and a live Safety & Scam Guide, plus real-time group polls, live meetup pins and companion check-ins so you always know who you are travelling with.',
  },
  {
    icon: <WifiOff size={22} className="text-orange-600" />,
    title: 'Zero-Signal Offline Survival Packs & Group Expense Splitting',
    body:
      'One tap downloads your full itinerary, maps, bookings and emergency contacts into an offline survival pack — and the expense splitter keeps a running balance so the group settles up in the fewest transfers.',
  },
];

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-white text-neutral-950">
      <Navbar />

      {/* Full-bleed editorial hero banner */}
      <section className="relative isolate overflow-hidden">
        <img
          src={HERO_IMAGE}
          alt="Scenic coastal travel landscape"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/55 to-black/70" />
        <div className="relative mx-auto flex min-h-[22rem] w-full max-w-4xl flex-col items-center justify-center px-6 py-20 text-center lg:min-h-[26rem]">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.28em] text-white backdrop-blur-sm">
            <Compass size={13} /> Team Travel Marga
          </span>
          <h1 className="mt-5 font-serif text-4xl font-bold leading-tight text-white sm:text-5xl lg:text-6xl">
            About Us
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base font-medium leading-relaxed text-white/90 sm:text-lg">
            Built by Team Travel Marga — making collaborative, safe, AI-powered travel effortless.
          </p>
        </div>
      </section>

      {/* Our Story & Mission — 2-column split */}
      <section className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-6 py-14 lg:grid-cols-2 lg:px-10">
        <div className="overflow-hidden rounded-2xl shadow-md">
          <img
            src={STORY_IMAGE}
            alt="Travelers exploring a scenic mountain viewpoint together"
            className="h-full w-full object-cover"
          />
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-orange-600">Our Journey</p>
          <h2 className="mt-3 font-serif text-3xl font-bold leading-tight text-neutral-950 sm:text-4xl">
            Why Team Travel Marga Built This Platform
          </h2>
          <div className="mt-5 space-y-4 text-[15px] font-medium leading-relaxed text-neutral-700">
            <p>
              Group trips used to live in messy spreadsheets — scattered tabs, double-booked
              stays, and no one quite sure who was paying for what. Solo and group travel
              matching felt unsafe, and navigation gave zero signal about what was actually
              worth your time.
            </p>
            <p>
              Team Travel Marga created this platform to fix all of it in one calm workspace:
              AI itinerary optimization that plans sightseeing-first, real-time group polls and
              live companion tools, safety-verified travel matching, and zero-signal offline
              survival packs that keep working even with no data and a dead battery bank.
            </p>
            <p>
              The result is one collaborative home for the entire journey — from the first
              plan to the final settlement — so you can spend less time coordinating and more
              time actually travelling.
            </p>
          </div>
        </div>
      </section>

      {/* Why Travel With Team Travel Marga — value pillars */}
      <section className="mx-auto max-w-7xl px-6 pb-6 lg:px-10">
        <div className="text-center">
          <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-orange-600">Why Travel With Us</p>
          <h2 className="mt-3 font-serif text-3xl font-bold text-neutral-950 sm:text-4xl">
            Why Travel With Team Travel Marga
          </h2>
        </div>
        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
          {PILLARS.map((p) => (
            <div
              key={p.title}
              className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50">
                {p.icon}
              </div>
              <h3 className="mt-4 text-lg font-bold leading-snug text-neutral-950">{p.title}</h3>
              <p className="mt-2.5 text-sm font-medium leading-relaxed text-neutral-700">{p.body}</p>
            </div>
          ))}
        </div>

        {/* Bottom CTA bar */}
        <div className="mt-10 flex flex-col items-center justify-between gap-4 rounded-2xl border border-neutral-200 bg-neutral-50/70 p-6 shadow-sm sm:flex-row sm:px-8">
          <div>
            <p className="text-lg font-bold text-neutral-950">Ready to plan your next group trip?</p>
            <p className="mt-1 text-sm font-medium text-neutral-600">
              Explore curated trips or reach out to Team Travel Marga.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF8832] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#E8741F]"
            >
              Explore Trips <ArrowRight size={16} />
            </Link>
            <Link
              href="/contact"
              className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-5 py-2.5 text-sm font-semibold text-neutral-950 transition-colors hover:border-orange-500 hover:bg-orange-50"
            >
              <Mail size={16} className="text-orange-600" /> Contact Team Travel Marga
            </Link>
          </div>
        </div>
      </section>

      <SaasFooter className="mt-14" />
    </div>
  );
}