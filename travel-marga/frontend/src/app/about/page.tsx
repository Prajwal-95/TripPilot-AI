'use client';

import Link from 'next/link';
import { ArrowRight, Mail } from 'lucide-react';
import { Navbar } from '@/components/layout/navbar';
import { SaasFooter } from '@/components/layout/saas-footer';

const HERO_IMAGE = '/images/about-hero.jpg';
const STORY_IMAGE = '/images/about-story.jpg';

const STEPS = [
  {
    num: '01',
    color: 'bg-[#FF8832] text-white border-[#FF8832]',
    title: 'Plan Sightseeing-First AI Trips',
    body:
      'Our AI plans every day around real landmarks, nature, heritage and viewpoints — never filler meal breaks — then re-rolls any day in one tap while keeping the rest of your trip untouched.',
  },
  {
    num: '02',
    color: 'bg-[#15803D] text-white border-[#15803D]',
    title: 'Coordinate Safely with Your Group',
    body:
      'Every community trip carries a group preference and a live Safety & Scam Guide, plus real-time group polls, live meetup pins and companion check-ins so you always know who you are travelling with.',
  },
  {
    num: '03',
    color: 'bg-[#FF8832] text-white border-[#FF8832]',
    title: 'Travel Offline with Live Safety Tools',
    body:
      'One tap downloads your full itinerary, maps, bookings and emergency contacts into an offline survival pack — and the expense splitter keeps a running balance so the group settles up in the fewest transfers.',
  },
];

const COMMITMENTS = [
  {
    title: 'Email & phone never shared',
    body:
      'Your contact details are protected and are never shown to other travelers or sold to third parties.',
  },
  {
    title: 'Mutual-accept connections only',
    body:
      'Friend and follower links are established only after both travelers accept — no unsolicited contact.',
  },
  {
    title: 'Verified traveler profiles',
    body:
      'Profiles unlock fully only after photo, display name, home city and safety details are approved.',
  },
];

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#0A0A0A]">
      <Navbar />

      {/* Editorial hero banner — pure white canvas, black text */}
      <section className="mx-auto max-w-7xl px-6 lg:px-10 py-14 lg:py-20">
        <div className="text-center">
          <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-[#FF8832]">
            About Us
          </p>
          <h1 className="mt-4 font-serif text-4xl font-bold leading-tight text-[#0A0A0A] sm:text-5xl lg:text-6xl">
            Why Team Travel Marga Built This Platform
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-base font-medium leading-relaxed text-[#0A0A0A]/90 sm:text-lg">
            Built by Team Travel Marga — making collaborative, safe, AI-powered travel effortless
            from the first plan to the final settlement.
          </p>
        </div>
      </section>

      {/* Our Journey — 2-column split: framed photo + copy */}
      <section className="mx-auto max-w-7xl px-6 lg:px-10 py-16">
        <div className="grid max-w-none w-full grid-cols-1 items-start gap-8 lg:grid-cols-2 lg:gap-12">
          <div className="overflow-hidden rounded-2xl border border-neutral-200 shadow-sm bg-[#FFFFFF]">
            <img
              src={STORY_IMAGE}
              alt="Travelers exploring a scenic mountain viewpoint together"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = HERO_IMAGE;
              }}
              className="h-full w-full object-cover block"
            />
          </div>
          <div className="space-y-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-[#FF8832]">
              Our Journey
            </p>
            <h2 className="font-serif text-3xl font-bold leading-tight text-[#0A0A0A] sm:text-4xl">
              Why Team Travel Marga Built This Platform
            </h2>
            <div className="space-y-4 text-[15px] font-medium leading-relaxed text-[#0A0A0A]">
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
                The result is one collaborative home for the entire journey — so you can spend less
                time coordinating and more time actually travelling.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* How Travel Marga Works — 3-column process grid */}
      <section className="mx-auto max-w-7xl px-6 lg:px-10 py-16">
        <div className="text-center mb-12">
          <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-[#15803D]">
            How It Works
          </p>
          <h2 className="mt-4 font-serif text-3xl font-bold leading-tight text-[#0A0A0A] sm:text-4xl">
            How Travel Marga Works
          </h2>
        </div>
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {STEPS.map((step) => (
            <div
              key={step.num}
              className="rounded-2xl border border-neutral-200 bg-[#FFFFFF] p-8 shadow-sm flex flex-col"
            >
              <div className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-wider {step.color}">
                {step.num}
              </div>
              <h3 className="mt-6 text-xl font-bold leading-snug text-[#0A0A0A]">
                {step.title}
              </h3>
              <p className="mt-4 text-sm font-medium leading-relaxed text-[#0A0A0A]/85">
                {step.body}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Privacy & Safety Commitment — 2-column band */}
      <section className="mx-auto max-w-7xl px-6 lg:px-10 py-16">
        <div className="rounded-2xl border border-neutral-200 bg-[#FFFFFF] p-8 md:p-12 shadow-sm grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
          <div className="space-y-4">
            <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-[#15803D]">
              Our Commitment
            </p>
            <h2 className="font-serif text-2xl font-bold leading-tight text-[#0A0A0A] sm:text-3xl">
              Our Privacy &amp; Safety Commitment
            </h2>
          </div>
          <div className="space-y-5">
            {COMMITMENTS.map((c) => (
              <div key={c.title} className="flex items-start gap-3">
                <div className="mt-0.5 shrink-0 w-8 h-8 rounded-xl border border-[#15803D]/30 bg-[#15803D]/10 flex items-center justify-center">
                  <span className="text-[#15803D] font-bold text-xs">✓</span>
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-[#0A0A0A] leading-snug">{c.title}</h3>
                  <p className="mt-1 text-sm font-medium text-[#0A0A0A]/85 leading-relaxed">
                    {c.body}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA bar */}
      <section className="mx-auto max-w-7xl px-6 lg:px-10 py-14">
        <div className="rounded-2xl border border-neutral-200 bg-[#FFFFFF] p-8 md:p-12 shadow-sm flex flex-col items-center justify-between gap-6 sm:flex-row sm:px-10">
          <div className="text-center sm:text-left">
            <p className="text-lg font-bold text-[#0A0A0A]">
              Ready to plan your next group trip?
            </p>
            <p className="mt-1 text-sm font-medium text-[#0A0A0A]/75">
              Explore curated trips or reach out to Team Travel Marga.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4 sm:justify-end">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#15803D] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#116B33]"
            >
              Explore Trips <ArrowRight size={16} />
            </Link>
            <Link
              href="/contact"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#FF8832] bg-[#FFFFFF] px-5 py-2.5 text-sm font-bold text-[#FF8832] transition-colors hover:bg-[#FFF4EA]"
            >
              <Mail size={16} className="shrink-0" /> Contact Team Travel Marga
            </Link>
          </div>
        </div>
      </section>

      <SaasFooter className="mt-14" />
    </div>
  );
}
