'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, CalendarDays, MapPin, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export type TripPlan = {
  destination: string;
  budget: string;
};

type TripInputBarProps = {
  initialDestination?: string;
  initialBudget?: string;
  onPlan?: (plan: TripPlan) => void;
};

type FieldProps = {
  label: string;
  htmlFor: string;
  icon: LucideIcon;
  className?: string;
  children: ReactNode;
};

const inputClass =
  'w-full min-w-0 border-0 bg-transparent p-0 text-[15px] font-medium text-marga-navy outline-none placeholder:text-marga-muted/70 focus-visible:ring-2 focus-visible:ring-marga-teal/30 focus-visible:ring-offset-2';

function Field({ label, htmlFor, icon: Icon, className = '', children }: FieldProps) {
  return (
    <div className={className}>
      <label
        htmlFor={htmlFor}
        className="mb-3 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-marga-muted"
      >
        <Icon aria-hidden="true" className="h-3.5 w-3.5 text-marga-teal" />
        {label}
      </label>
      {children}
    </div>
  );
}

/** Spacious trip search card: destination, dates and budget, then one action. */
export function TripInputBar({
  initialDestination = '',
  initialBudget = '',
  onPlan,
}: TripInputBarProps) {
  const [destination, setDestination] = useState(initialDestination);
  const [startDate, setStartDate] = useState('2026-04-12');
  const [endDate, setEndDate] = useState('2026-04-14');
  const [budget, setBudget] = useState(initialBudget);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onPlan?.({
      destination: destination.trim() || 'your next destination',
      budget,
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="grid grid-cols-1 gap-6 rounded-2xl border border-marga-line bg-marga-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:grid-cols-2 lg:grid-cols-[1.2fr_1.6fr_0.8fr_auto] lg:gap-0 lg:p-8"
    >
      <Field label="Destination" htmlFor="trip-destination" icon={MapPin}>
        <input
          id="trip-destination"
          type="text"
          value={destination}
          onChange={(event) => setDestination(event.target.value)}
          placeholder="Where are you going?"
          className={inputClass}
        />
      </Field>

      <Field
        label="Dates"
        htmlFor="trip-start-date"
        icon={CalendarDays}
        className="lg:border-l lg:border-marga-line lg:px-8"
      >
        <div className="flex min-w-0 items-center gap-3">
          <input
            id="trip-start-date"
            type="date"
            aria-label="Start date"
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
            className={`${inputClass} flex-1 [color-scheme:light]`}
          />
          <span aria-hidden="true" className="shrink-0 text-marga-muted">
            —
          </span>
          <input
            id="trip-end-date"
            type="date"
            aria-label="End date"
            value={endDate}
            onChange={(event) => setEndDate(event.target.value)}
            className={`${inputClass} flex-1 [color-scheme:light]`}
          />
        </div>
      </Field>

      <Field
        label="Budget"
        htmlFor="trip-budget"
        icon={Wallet}
        className="lg:border-l lg:border-marga-line lg:px-8"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span aria-hidden="true" className="text-[15px] font-medium text-marga-muted">
            ₹
          </span>
          <input
            id="trip-budget"
            type="number"
            min={0}
            inputMode="numeric"
            value={budget}
            onChange={(event) => setBudget(event.target.value)}
            placeholder="25,000"
            className={inputClass}
          />
        </div>
      </Field>

      <div className="flex items-end sm:col-span-2 lg:col-span-1 lg:border-l lg:border-marga-line lg:pl-8">
        <button
          type="submit"
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-marga-coral px-6 py-3 text-sm font-semibold text-white transition-colors duration-200 hover:bg-marga-coral-dark active:translate-y-px focus-visible:outline-marga-teal"
        >
          Search routes
          <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
    </form>
  );
}
