'use client';

import React from 'react';
import type { WeatherDay } from '@/types/api';
import { Badge } from '../ui/badge';
import { Card } from '../ui/card';
import { Cloud, CloudFog, CloudRain, CloudSnow, Sun, Zap } from 'lucide-react';

const CONDITION_ICONS: Record<string, React.ElementType> = {
  clear: Sun,
  'mainly clear': Sun,
  'partly cloudy': Cloud,
  overcast: Cloud,
  fog: CloudFog,
  'depositing rime fog': CloudFog,
  'light drizzle': CloudRain,
  'moderate drizzle': CloudRain,
  'heavy drizzle': CloudRain,
  'light freezing drizzle': CloudRain,
  'heavy freezing drizzle': CloudRain,
  'slight rain': CloudRain,
  'moderate rain': CloudRain,
  'heavy rain': CloudRain,
  'light freezing rain': CloudRain,
  'heavy freezing rain': CloudRain,
  'slight snow fall': CloudSnow,
  'moderate snow fall': CloudSnow,
  'heavy snow fall': CloudSnow,
  'snow grains': CloudSnow,
  'slight rain showers': CloudRain,
  'moderate rain showers': CloudRain,
  'violent rain showers': CloudRain,
  'slight snow showers': CloudSnow,
  'heavy snow showers': CloudSnow,
  thunderstorm: Zap,
  'thunderstorm with slight hail': Zap,
  'thunderstorm with heavy hail': Zap,
};

function iconFor(condition: string | null | undefined): React.ElementType {
  if (!condition) return Cloud;
  return CONDITION_ICONS[condition.toLowerCase()] || Cloud;
}

export interface WeatherDayCardProps {
  day: WeatherDay;
  className?: string;
}

export const WeatherDayCard: React.FC<WeatherDayCardProps> = ({
  day,
  className = '',
}) => {
  const Icon = iconFor(day.condition);
  const tempMax = day.temp_max != null ? Math.round(day.temp_max) : null;
  const tempMin = day.temp_min != null ? Math.round(day.temp_min) : null;
  const precip = day.precipitation_probability != null ? day.precipitation_probability : null;
  const wind = day.wind_speed != null ? Math.round(day.wind_speed) : null;
  const outdoorFriendly = day.is_outdoor_friendly ?? true;
  const available = day.is_available ?? true;

  return (
    <Card className={`bg-white border ${className}`}>
      <div className="p-4">
        {!available ? (
          <div className="flex flex-col items-center gap-2 text-center py-4">
            <Badge variant="neutral" size="sm">
              Forecast unavailable
            </Badge>
            <p className="text-xs text-ink-500">
              {day.date} is outside the available forecast window.
            </p>
          </div>
        ) : (
          <div className="flex items-center gap-4">
            <div className="flex-shrink-0">
              <Icon size={28} className="text-terracotta-500" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink-900 leading-tight">
                {day.condition ?? 'Unknown'}
              </p>
              <p className="text-xs text-ink-500">
                {tempMax != null && tempMin != null
                  ? `${tempMax}° / ${tempMin}°`
                  : '— / —'}
              </p>
            </div>
            <div className="flex items-end gap-2 text-right">
              {precip != null ? (
                <span className="font-semibold text-ink-900">{precip}% rain</span>
              ) : null}
              {wind != null ? (
                <span className="text-xs text-ink-500">{wind} km/h wind</span>
              ) : null}
            </div>
          </div>
        )}
        <div className="mt-3 flex items-center justify-between pt-3 border-t border-ink-100">
          <span className="text-[10px] uppercase tracking-wider text-ink-400 font-semibold">
            {day.date}
          </span>
          <Badge
            variant={outdoorFriendly ? 'forest' : 'terracotta'}
            size="sm"
          >
            {outdoorFriendly ? 'Outdoor friendly' : 'Not outdoor friendly'}
          </Badge>
        </div>
      </div>
    </Card>
  );
};



