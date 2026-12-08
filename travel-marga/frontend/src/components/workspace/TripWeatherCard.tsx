'use client';

import React from 'react';
import {
  Sun,
  CloudSun,
  Cloud,
  CloudRain,
  CloudFog,
  Zap,
  Droplets,
  Wind,
  Thermometer,
  Umbrella,
  Loader2,
  MapPin,
} from 'lucide-react';
import type { LiveWeatherResponse } from '@/types/api';

const ICONS: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
  sun: Sun,
  'cloud-sun': CloudSun,
  cloud: Cloud,
  'cloud-rain': CloudRain,
  'cloud-fog': CloudFog,
  zap: Zap,
};

function WeatherIcon({ iconKey, size = 18, className }: { iconKey: string; size?: number; className?: string }) {
  const Icon = ICONS[iconKey] ?? Cloud;
  return <Icon size={size} className={className} />;
}

function fmtTemp(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  return `${Math.round(v)}°`;
}

/**
 * Live Destination Weather card (powered by Open-Meteo, zero API key).
 *
 * Shows current conditions for the destination plus a compact multi-day
 * forecast strip. Trips far in the future render a friendly seasonal-preview
 * message instead of a day-by-day forecast. Fully responsive down to 375px
 * with no horizontal overflow.
 */
export function TripWeatherCard({
  weather,
  loading = false,
}: {
  weather: LiveWeatherResponse | null;
  loading?: boolean;
}) {
  if (loading && !weather) {
    return (
      <div className="glass-card rounded-2xl p-4 flex items-center gap-2 text-ink-400 text-sm">
        <Loader2 size={16} className="animate-spin" /> Fetching live destination weather…
      </div>
    );
  }
  if (!weather) return null;

  const cur = weather.current;
  const isPreview = weather.forecast_mode === 'seasonal_preview';
  const forecastDays: NonNullable<LiveWeatherResponse['days']> = Array.isArray(weather.days)
    ? weather.days
    : [];

  return (
    <section className="glass-card rounded-2xl overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-2">
        <h3 className="text-[11px] uppercase tracking-wider font-semibold text-ink-400 inline-flex items-center gap-1.5">
          <MapPin size={12} className="text-terracotta-500" />
          Live Destination Weather
        </h3>
        <span className="text-[10px] text-ink-300 shrink-0">
          {weather.source === 'open-meteo' ? 'Open-Meteo' : ''}
        </span>
      </div>

      {cur ? (
        <div className="px-4 pb-3 flex items-center gap-3">
          <span className="shrink-0 p-2.5 rounded-2xl bg-terracotta-50 text-terracotta-600">
            <WeatherIcon iconKey={cur.icon} size={30} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-2xl font-bold text-ink-900 tabular-nums leading-none">
                {fmtTemp(cur.temperature_2m)}
              </span>
              <span className="text-sm font-medium text-ink-700 break-words">{cur.condition}</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-ink-500">
              <span className="inline-flex items-center gap-1">
                <Thermometer size={12} /> Feels like {fmtTemp(cur.apparent_temperature)}
              </span>
              <span className="inline-flex items-center gap-1">
                <Droplets size={12} /> {cur.relative_humidity_2m ?? '—'}%
              </span>
              <span className="inline-flex items-center gap-1">
                <Wind size={12} /> {cur.wind_speed_10m ?? '—'} km/h
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="px-4 pb-3 text-[12.5px] text-ink-400 break-words">
          {weather.message || 'Live weather is unavailable for this destination right now.'}
        </div>
      )}

      {isPreview && cur && weather.message ? (
        <p className="mx-4 mb-3 rounded-xl bg-[#FFF4EA] border border-[#FFC99A] text-[#C25E12] text-[11.5px] leading-relaxed px-3 py-2 break-words">
          {weather.message}
        </p>
      ) : null}

      {!isPreview && forecastDays.length > 0 ? (
        <div className="border-t border-ink-100 px-2.5 py-2.5">
          <ul className="flex gap-1.5 overflow-x-auto pb-1 -mx-0.5 px-0.5">
            {forecastDays.map((d) => (
              <li
                key={d.date}
                className={`shrink-0 w-[68px] rounded-xl border px-1.5 py-2 text-center flex flex-col items-center gap-1 ${
                  d.rain_alert ? 'bg-amber-50/60 border-amber-200' : 'bg-white border-ink-100'
                }`}
              >
                <span className="text-[10px] font-semibold text-ink-500 leading-none">{d.day_label}</span>
                <WeatherIcon iconKey={d.icon} size={18} className={d.rain_alert ? 'text-amber-600' : 'text-ink-500'} />
                <span className="text-[11px] font-semibold text-ink-800 tabular-nums leading-none">
                  {fmtTemp(d.temp_max)} / {fmtTemp(d.temp_min)}
                </span>
                <span
                  className={`inline-flex items-center gap-0.5 text-[10px] font-medium leading-none ${
                    d.rain_alert ? 'text-amber-700' : 'text-ink-400'
                  }`}
                >
                  {d.rain_alert ? <Umbrella size={9} /> : <Droplets size={9} />}
                  {d.precipitation_probability_max ?? 0}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}