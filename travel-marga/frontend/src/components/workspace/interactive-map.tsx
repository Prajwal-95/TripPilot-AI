'use client';

import React, { useState, useMemo } from 'react';
import type { Activity, WeatherDay } from '@/types/api';
import { getCategoryStyle } from '@/lib/category-styles';

interface InteractiveMapProps {
  activities?: Activity[];
  days?: import('@/types/api').Day[];
  selectedActivityId?: string | null;
  onSelectActivity?: (activityId: string) => void;
  onActivitySelect?: (activityId: string) => void;
  weather?: WeatherDay[] | null;
  className?: string;
}

const VIEWBOX_W = 600;
const VIEWBOX_H = 400;
const PAD = 36;

function project(lat: number, lng: number, bounds: { minLat: number; maxLat: number; minLng: number; maxLng: number }) {
  const spanLat = Math.max(bounds.maxLat - bounds.minLat, 0.0001);
  const spanLng = Math.max(bounds.maxLng - bounds.minLng, 0.0001);
  const x = PAD + ((lng - bounds.minLng) / spanLng) * (VIEWBOX_W - PAD * 2);
  const y = VIEWBOX_H - PAD - ((lat - bounds.minLat) / spanLat) * (VIEWBOX_H - PAD * 2);
  return { x, y };
}

export const InteractiveMap: React.FC<InteractiveMapProps> = ({
  activities,
  days,
  selectedActivityId,
  onSelectActivity,
  onActivitySelect,
  weather,
  className = '',
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const resolved = useMemo(
    () => activities ?? (days ? days.flatMap((d) => d.activities ?? []) : []),
    [activities, days]
  );
  const resolvedSelect = onSelectActivity ?? onActivitySelect;

  const points = resolved.filter((a) => a.lat != null && a.lng != null);

  const bounds = useMemo(() => {
    if (points.length === 0) {
      return { minLat: 0, maxLat: 1, minLng: 0, maxLng: 1 };
    }
    const lats = points.map((p) => p.lat!);
    const lngs = points.map((p) => p.lng!);
    return {
      minLat: Math.min(...lats),
      maxLat: Math.max(...lats),
      minLng: Math.min(...lngs),
      maxLng: Math.max(...lngs),
    };
  }, [points]);

  const projected = points.map((a) => ({
    activity: a,
    pos: project(a.lat!, a.lng!, bounds),
  }));

  const pathD = projected
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.pos.x.toFixed(1)} ${p.pos.y.toFixed(1)}`)
    .join(' ');

  return (
    <div className={`rounded-xl border border-ink-200 bg-[var(--surface-solid)] shadow-subtle overflow-hidden ${className}`}>
      <svg
        viewBox={`0 0 ${VIEWBOX_W} ${VIEWBOX_H}`}
        className="w-full h-auto"
        style={{ minHeight: 220 }}
      >
        <defs>
          <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="var(--border-subtle)" strokeWidth="0.5" />
          </pattern>
          <linearGradient id="land" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--surface-solid)" />
            <stop offset="100%" stopColor="var(--surface-soft)" />
          </linearGradient>
        </defs>
        <rect width={VIEWBOX_W} height={VIEWBOX_H} fill="url(#land)" />
        <rect width={VIEWBOX_W} height={VIEWBOX_H} fill="url(#grid)" opacity="0.5" />

        {/* Route polyline */}
        {projected.length > 1 && (
          <path
            d={pathD}
            fill="none"
            stroke="var(--brand-primary)"
            strokeWidth="2.5"
            strokeDasharray="6 4"
            opacity="0.7"
          />
        )}

        {/* Activity pins */}
        {projected.map(({ activity, pos }) => {
          const cat = getCategoryStyle(activity.category);
          const selected = activity.id === selectedActivityId;
          const hovered = activity.id === hoveredId;
          return (
            <g
              key={activity.id}
              transform={`translate(${pos.x}, ${pos.y})`}
              onMouseEnter={() => setHoveredId(activity.id)}
              onMouseLeave={() => setHoveredId(null)}
              onClick={() => resolvedSelect?.(activity.id)}
              style={{ cursor: 'pointer' }}
            >
              <circle
                r={selected ? 9 : 6}
                fill={cat.hex}
                stroke="var(--surface-solid)"
                strokeWidth={2}
                style={{ transition: 'r 0.15s' }}
              />
              {selected && (
                <circle
                  r={13}
                  fill="none"
                  stroke={cat.hex}
                  strokeWidth={1.5}
                  opacity={0.5}
                />
              )}
              <text
                y={-10}
                textAnchor="middle"
                fontSize={hovered || selected ? 11 : 10}
                fontWeight={hovered || selected ? 700 : 600}
                fill={selected ? 'var(--brand-primary)' : 'var(--text-muted)'}
              >
                {activity.name.split(' ').slice(0, 3).join(' ')}
              </text>
            </g>
          );
        })}

        {projected.length === 0 && (
          <text
            x={VIEWBOX_W / 2}
            y={VIEWBOX_H / 2}
            textAnchor="middle"
            fontSize={12}
            fill="var(--text-muted)"
          >
            No map coordinates available yet
          </text>
        )}
      </svg>

      {(weather ?? []).length > 0 && selectedActivityId && (
        <div className="mt-3 flex items-center gap-2 px-2">
          <span className="text-[10px] uppercase tracking-wider text-ink-400 font-semibold">
            Weather at selected stop
          </span>
          <span className="text-xs text-ink-600">{selectedWeatherSummary(weather ?? [])}</span>
          <WeatherAttributionMap />
        </div>
      )}
    </div>
  );
};

function selectedWeatherSummary(weather: WeatherDay[]): string {
  const today = new Date().toISOString().slice(0, 10);
  const w = weather.find((d) => d.date === today) || weather[0];
  const parts: string[] = [];
  if (w.condition) parts.push(w.condition);
  if (w.temp_max != null) parts.push(`${Math.round(w.temp_max)}°`);
  if (w.precipitation_probability != null) parts.push(`${w.precipitation_probability}% rain`);
  return parts.length ? parts.join(' · ') : '—';
}

function WeatherAttributionMap() {
  return (
    <span className="text-[9px] text-ink-400">Weather data by Open-Meteo.com</span>
  );
}

