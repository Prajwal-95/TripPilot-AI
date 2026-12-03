'use client';

import React from 'react';
import type { WeatherForecastResponse } from '@/types/api';
import { Loader2 } from 'lucide-react';
import { WeatherDayCard } from './weather-card';

export interface WeatherForecastProps {
  data?: WeatherForecastResponse | null;
  loading?: boolean;
  error?: string | null;
  className?: string;
}

export const WeatherAttribution: React.FC = () => (
  <p className="text-[10px] text-ink-400 leading-none">
    Weather data by Open-Meteo.com
  </p>
);

const EMPTY_STATE: React.FC = () => (
  <div className="rounded-xl border border-dashed border-ink-200 bg-white p-8 text-center">
    <p className="text-sm text-ink-500">No weather forecast available for this trip.</p>
    <p className="text-[10px] text-ink-400 mt-2">Weather data by Open-Meteo.com</p>
  </div>
);

const ERROR_STATE: React.FC<{ message: string; onRetry?: () => void }> = ({
  message,
  onRetry,
}) => (
  <div className="rounded-xl border border-terracotta-200 bg-terracotta-50 p-6 text-center">
    <p className="text-sm text-terracotta-700 mb-3">Unable to load weather forecast.</p>
    <p className="text-xs text-terracotta-600 mb-4">{message}</p>
    {onRetry && (
      <button
        onClick={onRetry}
        className="text-xs text-terracotta-700 underline decoration-terracotta-200 hover:decoration-terracotta-500"
      >
        Retry
      </button>
    )}
  </div>
);

export const WeatherForecast: React.FC<WeatherForecastProps> = ({
  data,
  loading = false,
  error = null,
  className = '',
}) => {
  if (loading) {
    return (
      <div className={`rounded-xl border border-dashed border-ink-200 bg-white p-8 text-center flex flex-col items-center gap-2 ${className}`}>
        <Loader2 size={20} className="text-ink-400 animate-spin" />
        <p className="text-sm text-ink-500">Loading forecast…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className={`rounded-xl border border-terracotta-200 bg-terracotta-50 p-6 text-center ${className}`}>
        <p className="text-sm text-terracotta-700 mb-3">Unable to load weather forecast.</p>
        <p className="text-xs text-terracotta-600">{error}</p>
      </div>
    );
  }

  const forecasts = data?.forecasts ?? [];
  if ((forecasts ?? []).length === 0) {
    return (
      <div className={`rounded-xl border border-dashed border-ink-200 bg-white p-8 text-center ${className}`}>
        <p className="text-sm text-ink-500">No weather forecast available for this trip.</p>
      </div>
    );
  }

  return (
    <div className={`space-y-3 ${className}`}>
      {forecasts.map((day) => (
        <WeatherDayCard key={day.date} day={day} />
      ))}
      <div className="flex justify-end pt-2">
        <WeatherAttribution />
      </div>
    </div>
  );
};



