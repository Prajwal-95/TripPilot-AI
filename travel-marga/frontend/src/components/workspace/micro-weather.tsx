'use client';

import React, { useEffect, useState } from 'react';
import type { MicroWeatherHour } from '@/types/trip-extensions';
import { fetchLiveMicroWeather } from '@/lib/services/weather-service';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Sun, Cloud, CloudRain, Moon, Clock, Wind, RefreshCw } from 'lucide-react';

interface MicroWeatherProps {
  date?: string;
  dayIndex?: number;
}

const ICONS: Record<string, React.ReactNode> = {
  sun: <Sun size={14} className="text-amber-500" />,
  sunny: <Sun size={14} className="text-amber-500" />,
  clear: <Sun size={14} className="text-amber-500" />,
  'partly cloudy': <Cloud size={14} className="text-ink-400" />,
  cloudy: <Cloud size={14} className="text-ink-400" />,
  'cloud-sun': <Cloud size={14} className="text-ink-400" />,
  rain: <CloudRain size={14} className="text-forest-500" />,
  'heavy rain': <CloudRain size={14} className="text-forest-600" />,
  'cloud-rain': <CloudRain size={14} className="text-forest-500" />,
  moon: <Moon size={14} className="text-ink-400" />,
};

export function MicroWeather({ date, dayIndex }: MicroWeatherProps) {
  const [hours, setHours] = useState<MicroWeatherHour[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!date) {
        setHours([]);
        setError(null);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const data = await fetchLiveMicroWeather(date, date);
        if (!cancelled) setHours(data);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load weather');
          setHours([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [date]);

  if (hours.length === 0 && !loading && !error) return null;

  const goldenHours = hours.filter((h) => h.isGoldenHour);

  return (
    <Card className="overflow-hidden">
      <div className="px-4 py-3 border-b border-ink-200 bg-white flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2">
          <Clock size={15} className="text-terracotta-500" />
          <h2 className="font-editorial text-lg font-semibold text-ink-900">
            Micro-weather & golden hour
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={loading ? 'outline' : 'terracotta'} size="sm">
            {loading ? 'Loading…' : hours.length} hours
          </Badge>
          {error && (
            <button
              onClick={() => {
                if (!date) return;
                setError(null);
                setLoading(true);
                void fetchLiveMicroWeather(date, date).then((d) => {
                  setHours(d);
                  setLoading(false);
                });
              }}
              className="p-1 text-ink-400 hover:text-terracotta-600"
              title="Retry"
            >
              <RefreshCw size={14} />
            </button>
          )}
        </div>
      </div>

      {error && !loading && (
        <div className="px-4 py-3 text-sm text-terracotta-600 bg-terracotta-50 border border-terracotta-100 rounded-md">
          Weather unavailable — using offline data. Configure NEXT_PUBLIC_WEATHER_API_KEY for live data.
        </div>
      )}

      <div className="p-3">
        <div className="overflow-x-auto pb-2">
          <div className="flex gap-2 min-w-[320px]">
            {hours.map((h) => (
              <div
                key={h.hour}
                className={`flex flex-col items-center gap-1.5 px-2 py-2 rounded-xl border transition-colors ${
                  h.isGoldenHour
                    ? 'border-amber-300 bg-amber-50 shadow-[0_0_12px_rgba(245,158,11,0.35)]'
                    : 'border-ink-100 bg-white hover:bg-sand-100'
                }`}
              >
                <span className="text-[11px] font-medium text-ink-600">{h.hour}</span>
                <div className="text-ink-800">{ICONS[h.icon] ?? <Cloud size={14} className="text-ink-400" />}</div>
                <span className="text-sm font-semibold text-ink-900">{h.tempC}°C</span>
                <span className="text-[10px] text-ink-400 uppercase">{h.condition}</span>
                <div className="w-full">
                  <div className="flex justify-between text-[10px] text-ink-400 mb-0.5">
                    <span>Rain {h.rainChancePercent}%</span>
                    <span>UV {h.uvIndex}</span>
                  </div>
                  <div className="w-full bg-ink-100 rounded-full h-1.5 overflow-hidden">
                    <div
                      className={`h-1.5 rounded-full ${
                        h.rainChancePercent >= 60 ? 'bg-terracotta-500' : h.rainChancePercent >= 30 ? 'bg-amber-500' : 'bg-forest-500'
                      }`}
                      style={{ width: `${h.rainChancePercent}%` }}
                    />
                  </div>
                </div>
                {h.isGoldenHour && (
                  <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">Golden hour</span>
                )}
              </div>
            ))}
          </div>
        </div>

        {goldenHours.length > 0 && (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-2 flex items-center gap-2">
            <Sun size={13} className="text-amber-500" />
            <div className="text-sm text-amber-800">
              <span className="font-semibold">Golden hour photography</span>
              <br />
              <span className="text-[11px] text-amber-600">
                {goldenHours.map((h) => h.hour).join(' – ')} ideal light
              </span>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}







