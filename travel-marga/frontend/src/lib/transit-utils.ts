/**
 * Transit time & distance estimation between two activities.
 *
 * Uses the Haversine formula for great-circle distance, applies a 1.35x
 * urban route multiplier (straight-line distance underestimates real routes
 * in a city grid), then classifies by distance into walk / transit / drive.
 */

import type { Activity } from '@/types/api';

export type TransitMode = 'walk' | 'transit' | 'drive';

export interface TransitEstimate {
  mode: TransitMode;
  minutes: number;
  distanceKm: number;
}

const EARTH_RADIUS_KM = 6371;
const URBAN_ROUTE_MULTIPLIER = 1.35;

const WALK_SPEED_KMH = 5;
const TRANSIT_SPEED_KMH = 22;
const DRIVE_SPEED_KMH = 35;

const WALK_MAX_KM = 1.2;
const TRANSIT_MAX_KM = 8;
const MIN_WALK_MINUTES = 2;
const LONG_TRANSIT_THRESHOLD_MIN = 45;

function toRad(deg: number): number {
  return deg * (Math.PI / 180);
}

/**
 * Great-circle distance between two points in kilometres (Haversine).
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

/**
 * Estimate transit between two activities.
 *
 * Returns `null` when either activity lacks valid numeric coordinates.
 * Applies a 1.35x urban route multiplier to the Haversine distance, then:
 *   • < 1.2 km  → walk @ 5 km/h (min 2 min)
 *   • 1.2–8 km → transit @ 22 km/h
 *   • > 8 km    → drive @ 35 km/h
 */
export function estimateTransit(
  from: { lat?: number | null; lng?: number | null; location_name?: string },
  to: { lat?: number | null; lng?: number | null; location_name?: string },
): TransitEstimate | null {
  const valid =
    typeof from.lat === 'number' &&
    Number.isFinite(from.lat) &&
    typeof from.lng === 'number' &&
    Number.isFinite(from.lng) &&
    typeof to.lat === 'number' &&
    Number.isFinite(to.lat) &&
    typeof to.lng === 'number' &&
    Number.isFinite(to.lng);

  if (!valid) return null;

  const lat1 = from.lat!;
  const lng1 = from.lng!;
  const lat2 = to.lat!;
  const lng2 = to.lng!;

  const straightDistance = haversineDistanceKm(lat1, lng1, lat2, lng2);
  const routeDistance = straightDistance * URBAN_ROUTE_MULTIPLIER;

  let mode: TransitMode;
  let speedKmh: number;
  let minutes: number;

  if (routeDistance < WALK_MAX_KM) {
    mode = 'walk';
    speedKmh = WALK_SPEED_KMH;
    minutes = Math.max(MIN_WALK_MINUTES, Math.round((routeDistance / speedKmh) * 60));
  } else if (routeDistance <= TRANSIT_MAX_KM) {
    mode = 'transit';
    speedKmh = TRANSIT_SPEED_KMH;
    minutes = Math.round((routeDistance / speedKmh) * 60);
  } else {
    mode = 'drive';
    speedKmh = DRIVE_SPEED_KMH;
    minutes = Math.round((routeDistance / speedKmh) * 60);
  }

  return { mode, minutes, distanceKm: routeDistance };
}

export function isLongTransit(estimate: TransitEstimate | null): boolean {
  return estimate !== null && estimate.minutes > LONG_TRANSIT_THRESHOLD_MIN;
}

/**
 * Format a distance in km for display (e.g. "0.9 km" or "850 m").
 */
export function formatDistanceKm(km: number): string {
  if (km < 1) {
    return `${Math.round(km * 1000)} m`;
  }
  return `${km.toFixed(1)} km`;
}

/**
 * Build a Google Maps directions URL between two activities.
 */
export function transitDirectionsUrl(
  from: { lat?: number | null; lng?: number | null; location_name?: string },
  to: { lat?: number | null; lng?: number | null; location_name?: string },
  mode: TransitMode,
): string {
  const origin = typeof from.lat === 'number' && Number.isFinite(from.lat)
    ? `${from.lat},${from.lng}`
    : from.location_name ?? '';
  const destination = typeof to.lat === 'number' && Number.isFinite(to.lat)
    ? `${to.lat},${to.lng}`
    : to.location_name ?? '';
  const travelMode = mode === 'walk' ? 'w' : mode === 'drive' ? 'd' : 't';
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}&travelmode=${travelMode}`;
}

/**
 * Infer a single travel mode for an entire day from the average leg distance
 * between consecutive activities, using the existing estimateTransit helper.
 */
function inferDayTravelMode(activities: Activity[]): TransitMode {
  let totalKm = 0;
  let count = 0;
  for (let i = 0; i < activities.length - 1; i++) {
    const est = estimateTransit(activities[i], activities[i + 1]);
    if (est) {
      totalKm += est.distanceKm;
      count += 1;
    }
  }
  if (count === 0) return 'drive';
  const avgKm = totalKm / count;
  if (avgKm < WALK_MAX_KM) return 'walk';
  if (avgKm <= TRANSIT_MAX_KM) return 'transit';
  return 'drive';
}

const MAX_WAYPOINTS = 9; // Google Maps URL limit: 10 total stops incl. origin/destination

/**
 * Build a Google Maps multi-stop directions URL for a full day's activity sequence.
 *
 * Returns null when fewer than 2 valid stops exist (no meaningful route).
 * Stops are lat/lng pairs when available, otherwise name-based search strings.
 * Waypoints beyond the Google limit are truncated cleanly.
 */
export function buildFullDayRouteUrl(
  activities: Activity[],
  destinationFallback?: string,
): string | null {
  const stops = activities
    .map((a) => {
      if (
        typeof a.lat === 'number' &&
        Number.isFinite(a.lat) &&
        typeof a.lng === 'number' &&
        Number.isFinite(a.lng)
      ) {
        return `${a.lat},${a.lng}`;
      }
      return `${a.location_name || a.name} ${destinationFallback || ''}`.trim();
    })
    .filter((s): s is string => Boolean(s));

  if (stops.length < 2) return null;

  const origin = stops[0];
  const destination = stops[stops.length - 1];
  let waypoints = stops.slice(1, -1);
  if (waypoints.length > MAX_WAYPOINTS) {
    waypoints = waypoints.slice(0, MAX_WAYPOINTS);
  }

  const mode = inferDayTravelMode(activities);
  const travelMode = mode === 'walk' ? 'w' : mode === 'drive' ? 'd' : 't';

  let url = `https://www.google.com/maps/dir/?api=1`;
  url += `&origin=${encodeURIComponent(origin)}`;
  url += `&destination=${encodeURIComponent(destination)}`;
  if (waypoints.length > 0) {
    url += `&waypoints=${encodeURIComponent(waypoints.join('|'))}`;
  }
  url += `&travelmode=${travelMode}`;
  return url;
}
