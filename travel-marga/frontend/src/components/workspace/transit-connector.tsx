'use client';

import type { Activity } from '@/types/api';
import {
  estimateTransit,
  formatDistanceKm,
  isLongTransit,
  transitDirectionsUrl,
} from '@/lib/transit-utils';
import { hasCoordinates } from '@/lib/maps';
import { AlertTriangle, Car, ExternalLink, Footprints, TrainFront } from 'lucide-react';

interface TransitConnectorProps {
  from: Activity;
  to: Activity;
  isDragging?: boolean;
}

const MODE_ICONS: Record<'walk' | 'transit' | 'drive', React.ElementType> = {
  walk: Footprints,
  transit: TrainFront,
  drive: Car,
};

const MODE_LABELS: Record<'walk' | 'transit' | 'drive', string> = {
  walk: 'Walk',
  transit: 'Transit',
  drive: 'Drive',
};

const MODE_CLASSES: Record<'walk' | 'transit' | 'drive', string> = {
  walk: 'text-forest-600',
  transit: 'text-indigo-600',
  drive: 'text-terracotta-600',
};

export function TransitConnector({
  from,
  to,
  isDragging = false,
}: TransitConnectorProps) {
  const estimate = estimateTransit(from, to);

  // No coordinates → minimal dashed connector, no broken numbers.
  if (!estimate) {
    return (
      <div
        className="mx-5 mt-1 border-t border-ink-100/40"
        style={{ borderStyle: 'dashed' }}
        aria-hidden="true"
      />
    );
  }

  const Icon = MODE_ICONS[estimate.mode];
  const modeClass = MODE_CLASSES[estimate.mode];
  const long = isLongTransit(estimate);
  const distanceText = formatDistanceKm(estimate.distanceKm);
  const label = `${estimate.minutes} min ${MODE_LABELS[estimate.mode]} · ${distanceText}`;
  const directionsUrl = transitDirectionsUrl(from, to, estimate.mode);

  return (
    <a
      href={directionsUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={`mx-5 flex items-center gap-2 px-3 py-2 rounded-lg border transition-opacity duration-200 ${isDragging ? 'opacity-0 pointer-events-none' : 'opacity-100 hover:bg-sand-50 hover:border-ink-200'}`}
      aria-label={`Directions from ${from.name} to ${to.name}: ${label}`}
    >
      <Icon size={13} className={`shrink-0 ${modeClass}`} aria-hidden="true" />
      <span
        className={`text-xs font-medium leading-none ${long ? 'text-amber-700 font-bold' : 'text-ink-600'}`}
      >
        {label}
      </span>
      {long && (
        <span
          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 border border-amber-200 text-amber-700"
        >
          <AlertTriangle size={10} aria-hidden="true" />
          Far
        </span>
      )}
      <ExternalLink size={11} className="shrink-0 text-ink-400" aria-hidden="true" />
    </a>
  );
}
