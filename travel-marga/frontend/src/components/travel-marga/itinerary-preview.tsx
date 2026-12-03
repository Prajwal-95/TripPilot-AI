'use client';

import { useState } from 'react';
import {
  Bike,
  Camera,
  Car,
  Clock,
  Footprints,
  Landmark,
  Sun,
  UtensilsCrossed,
  Waves,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

type Stop = {
  time: string;
  duration: string;
  title: string;
  description: string;
  icon: LucideIcon;
  tag: string;
};

type DayPlan = {
  label: string;
  stops: Stop[];
  legs: string[];
};

const DAY_PLANS: DayPlan[] = [
  {
    label: 'Day 01',
    stops: [
      {
        time: '08:30',
        duration: '1h 30m',
        title: 'Virupaksha Temple',
        description: 'Start at the riverside temple while the morning light is still soft.',
        icon: Landmark,
        tag: 'Heritage',
      },
      {
        time: '11:00',
        duration: '1h',
        title: 'Hampi Bazaar',
        description: 'A slow walk through the old market street and its stone lanes.',
        icon: Footprints,
        tag: 'Walk',
      },
      {
        time: '14:30',
        duration: '2h',
        title: 'Vittala Temple',
        description: 'The stone chariot and musical pillars, saved for the afternoon.',
        icon: Camera,
        tag: 'Heritage',
      },
    ],
    legs: ['15 mins drive', '12 mins walk'],
  },
  {
    label: 'Day 02',
    stops: [
      {
        time: '07:30',
        duration: '45m',
        title: 'Coracle at Anegundi',
        description: 'Cross the Tungabhadra in a round coracle before the heat builds.',
        icon: Waves,
        tag: 'Water',
      },
      {
        time: '10:00',
        duration: '1h 30m',
        title: 'Kamalapura Village',
        description: 'Quiet lanes, grain stores and a long lunch under the trees.',
        icon: Bike,
        tag: 'Village',
      },
      {
        time: '17:30',
        duration: '1h',
        title: 'Sunset point',
        description: 'Boulders, warm stone and the last light over the valley.',
        icon: Sun,
        tag: 'Viewpoint',
      },
    ],
    legs: ['20 mins drive', '10 mins walk'],
  },
  {
    label: 'Day 03',
    stops: [
      {
        time: '09:00',
        duration: '1h',
        title: "Queen's Bath",
        description: 'An unhurried look at the water court and its arcaded walls.',
        icon: Landmark,
        tag: 'Heritage',
      },
      {
        time: '11:00',
        duration: '1h',
        title: 'Hampi Museum',
        description: 'A short indoor stop to put the ruins in context.',
        icon: Camera,
        tag: 'Culture',
      },
      {
        time: '13:30',
        duration: '1h 30m',
        title: 'Lunch by the river',
        description: 'Simple local plates, then a slow departure.',
        icon: UtensilsCrossed,
        tag: 'Food',
      },
    ],
    legs: ['8 mins walk', '15 mins drive'],
  },
];

type ItineraryPreviewProps = {
  destination: string;
  budget: string;
};

/** Three-stop day preview joined by a teal route line and travel-time pills. */
export function ItineraryPreview({ destination, budget }: ItineraryPreviewProps) {
  const [activeDay, setActiveDay] = useState(0);
  const plan = DAY_PLANS[activeDay];

  const amount = Number(budget);
  const formattedBudget = budget && Number.isFinite(amount) ? amount.toLocaleString('en-IN') : '—';

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-8">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-marga-teal">
            Day by day
          </p>
          <h2 id="itinerary-heading" className="mt-3 text-3xl font-bold tracking-tight text-marga-navy">
            Your route, day by day.
          </h2>
          <p className="mt-3 text-sm text-marga-muted">
            {destination} · {DAY_PLANS.length} days · Budget ₹{formattedBudget}
          </p>
        </div>

        <div aria-label="Choose a day" className="flex flex-wrap gap-3">
          {DAY_PLANS.map((day, index) => (
            <button
              key={day.label}
              type="button"
              aria-pressed={activeDay === index}
              onClick={() => setActiveDay(index)}
              className={`min-h-[44px] rounded-full px-5 py-2.5 text-sm font-semibold transition-colors duration-200 focus-visible:outline-marga-teal ${
                activeDay === index
                  ? 'bg-marga-teal text-white'
                  : 'border border-marga-line bg-marga-surface text-marga-muted hover:border-marga-teal hover:text-marga-teal'
              }`}
            >
              {day.label}
            </button>
          ))}
        </div>
      </div>

      <div role="group" aria-label={`${plan.label} stops`} className="relative mt-12">
        <span
          aria-hidden="true"
          className="absolute bottom-8 left-[19px] top-8 w-[2px] rounded-full bg-marga-teal"
        />

        <ol className="space-y-6">
          {plan.stops.map((stop, index) => (
            <li key={stop.title} className="relative">
              <div className="flex items-start gap-6">
                <span className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-marga-teal bg-marga-surface text-sm font-bold text-marga-teal">
                  {index + 1}
                </span>

                <article className="min-w-0 flex-1 rounded-2xl border border-marga-line bg-marga-surface p-6 transition-shadow duration-200 hover:shadow-[0_6px_20px_rgba(15,23,42,0.06)]">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-marga-teal/10 px-3 py-1 text-xs font-semibold text-marga-teal">
                      <Clock aria-hidden="true" className="h-3.5 w-3.5" />
                      {stop.time}
                    </span>
                    <span className="text-xs font-medium text-marga-muted">{stop.duration}</span>
                    <span className="ml-auto rounded-full bg-marga-canvas px-2.5 py-1 text-[11px] font-medium uppercase tracking-wide text-marga-muted">
                      {stop.tag}
                    </span>
                  </div>

                  <h3 className="mt-5 flex items-center gap-2 text-lg font-bold text-marga-navy">
                    <stop.icon aria-hidden="true" className="h-5 w-5 shrink-0 text-marga-teal" />
                    {stop.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-marga-muted">{stop.description}</p>
                </article>
              </div>

              {index < plan.legs.length ? (
                <div className="relative z-10 mt-4 flex items-center pl-[64px]">
                  <span className="inline-flex items-center gap-2 rounded-full border border-marga-teal/20 bg-marga-teal/5 px-3 py-1.5 text-xs font-semibold text-marga-teal">
                    {index === 0 ? (
                      <Car aria-hidden="true" className="h-3.5 w-3.5" />
                    ) : (
                      <Footprints aria-hidden="true" className="h-3.5 w-3.5" />
                    )}
                    {plan.legs[index]}
                  </span>
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
