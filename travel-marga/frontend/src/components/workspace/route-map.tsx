'use client';

import React, { useCallback, useMemo, useState } from 'react';
import type { DailyRoute, RouteLeg, RouteWaypoint } from '@/types/route-map';
import { getRouteForDay } from '@/lib/mock-route-data';
import { Card } from '../ui/card';
import { Button } from '../ui/button';
import {
  MapPin,
  Bus,
  Car,
  Train,
  Map,
  Navigation,
  Loader2,
  X,
  Globe,
  Smartphone,
} from 'lucide-react';

const MODE_ICONS: Record<string, React.ReactNode> = {
  walk: <MapPin size={14} className="text-ink-500" />,
  taxi: <Car size={14} className="text-terracotta-600" />,
  metro: <Smartphone size={14} className="text-forest-600" />,
  bus: <Bus size={14} className="text-terracotta-500" />,
  train: <Train size={14} className="text-forest-500" />,
  ferry: <MapPin size={14} className="text-teal-600" />,
};

const MODE_LABELS: Record<string, string> = {
  walk: 'Walk',
  taxi: 'Taxi / Ride',
  metro: 'Metro',
  bus: 'Bus',
  train: 'Train',
  ferry: 'Ferry',
};

interface RouteMapProps {
  destination?: string;
  height?: number;
  dayIndex?: number;
}

export function RouteMap({ destination, height = 600, dayIndex }: RouteMapProps) {
  const [selectedDay, setSelectedDay] = useState<number>(dayIndex ?? 0);
  const [mapError, setMapError] = useState<string | null>(null);
  const [mapLoaded, setMapLoaded] = useState<boolean>(false);

  const route = useMemo(() => getRouteForDay(selectedDay), [selectedDay]);

  const handleDayChange = useCallback((index: number) => {
    setSelectedDay(index);
    setMapError(null);
  }, []);

  const totalCost = route ? route.totalCostMinor / 100 : 0;
  const currency = route ? route.currency : 'INR';

  function renderSVGMap(): React.ReactElement {
    if (!route) return <div className="w-full h-full flex items-center justify-center text-ink-400 text-sm">No route data</div>;

    const lats = route.waypoints.map((w) => w.lat);
    const lngs = route.waypoints.map((w) => w.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);

    const pad = 0.01;
    const viewBox = `${minLng - pad} ${minLat - pad} ${maxLng - minLng + pad * 2} ${maxLat - minLat + pad * 2}`;

    return (
      <svg
        className="w-full h-full"
        viewBox={viewBox}
        preserveAspectRatio="xMidYMid meet"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Route polyline connecting all waypoints */}
        <polyline
          points={route.waypoints.map((w) => `${w.lng},${w.lat}`).join(' ')}
          fill="none"
          stroke="#c4b5fd"
          strokeWidth="2"
          strokeDasharray="6,4"
          className="opacity-60"
        />

        {/* Leg lines */}
        {route.legs.map((leg) => {
          const from = route.waypoints.find((w) => w.id === leg.fromWaypointId);
          const to = route.waypoints.find((w) => w.id === leg.toWaypointId);
          if (!from || !to) return null;
          const color = leg.mode === 'walk' ? '#a1a1aa' : '#f59e0b';
          return (
            <line
              key={leg.id}
              x1={from.lng}
              y1={from.lat}
              x2={to.lng}
              y2={to.lat}
              stroke={color}
              strokeWidth="2"
              strokeLinecap="round"
              opacity={0.7}
            />
          );
        })}

        {/* Waypoint markers */}
        {route.waypoints.map((wp) => (
          <g key={wp.id} className="cursor-pointer">
            <circle
              cx={wp.lng}
              cy={wp.lat}
              r="0.004"
              fill={wp.order === 1 ? '#dc2626' : '#2563eb'}
              stroke="white"
              strokeWidth="0.0015"
            />
            <text
              x={wp.lng + 0.003}
              y={wp.lat - 0.003}
              fontSize="0.012"
              fill="#1f2937"
              fontWeight="600"
              fontFamily="system-ui, sans-serif"
            >
              {wp.order}
            </text>
          </g>
        ))}
      </svg>
    );
  }

  return (
    <Card className="overflow-hidden h-full">
      <div className="px-4 pt-4 pb-2 flex items-center justify-between border-b border-ink-100 bg-white">
        <div className="flex items-center gap-2">
          <Map size={16} className="text-terracotta-600" />
          <h2 className="font-bold text-ink-900 text-sm">{destination || 'Daily Route Map'}</h2>
        </div>
        <div className="flex items-center gap-1.5 text-[11px]">
          <span className="text-ink-500">{currency.toUpperCase()}</span>
          <span className="font-semibold text-ink-800">{totalCost.toFixed(2)}</span>
        </div>
      </div>

      <div className="relative h-full min-h-[400px] overflow-hidden bg-white">
        {mapLoaded && <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/80"><Loader2 size={20} className="animate-spin text-terracotta-500" /></div>}
        {mapError && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-white/90 p-6 text-center">
            <Globe size={32} className="mb-3 text-ink-300" />
            <h3 className="font-semibold text-ink-900 mb-1">Map unavailable</h3>
            <p className="text-sm text-ink-500 mb-3">{mapError}</p>
            <Button variant="outline" size="sm" onClick={() => setMapError(null)}>
              <X size={14} /> Dismiss
            </Button>
          </div>
        )}
        <div className="absolute inset-0 z-0 w-full h-full" id="svg-route-map">
          {renderSVGMap()}
        </div>
      </div>

      <div className="px-4 pb-4">
        <div className="flex items-center gap-3 mb-3">
          {route?.waypoints.map((wp, i) => (
            <div key={wp.id} className="flex items-center gap-1">
              {i > 0 && (
                <div className="w-px h-3 bg-ink-200 mx-1" />
              )}
              <div
                className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold border ${
                  i === 0 ? 'bg-terracotta-500 text-white border-terracotta-500' : 'bg-white border-ink-300 text-ink-600 shadow-sm'
                }`}
              >
                {i + 1}
              </div>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between text-xs text-ink-500 mb-2">
          <span>{(route?.waypoints ?? []).length} waypoints</span>
          <span>{route?.totalDistanceKm?.toFixed(1) ?? 0} km</span>
          <span>{route?.totalDurationMin ?? 0} min</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {(route?.legs ?? []).map((leg) => (
            <div
              key={leg.id}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-ink-100 bg-white"
            >
              {MODE_ICONS[leg.mode] ?? <MapPin size={14} />}
              <span className="text-[10px] font-medium text-ink-700">{MODE_LABELS[leg.mode]}</span>
              <span className="ml-auto text-[10px] text-ink-500">{leg.durationMin} min</span>
            </div>
          ))}
        </div>
      </div>

      <div className="px-4 pt-2 pb-4 border-t border-ink-100">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-500">Route details</h3>
          <div className="flex gap-1">
            {['All', route?.date ?? ''].filter(Boolean).map((label, i) => (
              <button
                key={i}
                onClick={() => handleDayChange(i)}
                className={`px-2 py-1 rounded text-[10px] font-medium border transition-colors ${
                  selectedDay === i
                    ? 'bg-terracotta-50 text-terracotta-700 border-terracotta-200'
                    : 'text-ink-600 border-transparent hover:bg-sand-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-1">
          {route?.waypoints.map((wp) => (
            <div key={wp.id} className="flex items-center gap-2.5 text-sm">
              <div className="w-1.5 h-1.5 rounded-full bg-terracotta-500 flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-medium text-ink-800 truncate">{wp.name}</p>
                <p className="text-[10px] text-ink-500 truncate">
                  {wp.category} • {wp.startTime ?? ''} – {wp.endTime ?? ''}
                </p>
              </div>
              <span className="text-[10px] text-ink-400">#{wp.order}</span>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}





