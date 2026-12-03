'use client';

import { useState } from 'react';
import { ItineraryPreview } from '@/components/travel-marga/itinerary-preview';
import { TopNavbar } from '@/components/travel-marga/top-navbar';
import { TripInputBar, type TripPlan } from '@/components/travel-marga/trip-input-bar';

const INITIAL_PLAN: TripPlan = {
  destination: 'Hampi, Karnataka',
  budget: '25000',
};

export default function TravelMargaPage() {
  const [plan, setPlan] = useState<TripPlan>(INITIAL_PLAN);

  return (
    <main className="min-h-screen bg-marga-canvas text-marga-navy">
      <TopNavbar />

      <div className="mx-auto w-full max-w-6xl px-8 pb-28">
        <section aria-labelledby="route-planner-heading" className="pt-20 text-center sm:pt-24">
          <p className="text-[11px] font-semibold uppercase tracking-[0.32em] text-marga-teal">
            Route planner
          </p>
          <h1
            id="route-planner-heading"
            className="mt-5 text-4xl font-bold tracking-tight text-marga-navy sm:text-5xl"
          >
            Find your path.
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-marga-muted">
            Map the days, leave room for the journey.
          </p>

          <div className="mt-12 text-left">
            <TripInputBar
              initialDestination={plan.destination}
              initialBudget={plan.budget}
              onPlan={setPlan}
            />
          </div>
        </section>

        <section aria-labelledby="itinerary-heading" className="mt-28">
          <ItineraryPreview destination={plan.destination} budget={plan.budget} />
        </section>
      </div>
    </main>
  );
}
