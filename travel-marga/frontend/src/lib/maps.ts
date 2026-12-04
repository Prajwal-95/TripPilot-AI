import type { Activity } from '@/types/api';

export function hasCoordinates(activity: Pick<Activity, 'lat' | 'lng'>): boolean {
  return (
    typeof activity.lat === 'number' &&
    Number.isFinite(activity.lat) &&
    typeof activity.lng === 'number' &&
    Number.isFinite(activity.lng)
  );
}

/** Google Maps link: exact pin when verified, otherwise a name/address search. */
export function googleMapsUrl(activity: Pick<Activity, 'lat' | 'lng' | 'location_name'>): string {
  if (hasCoordinates(activity)) {
    return `https://www.google.com/maps/search/?api=1&query=${activity.lat},${activity.lng}`;
  }
  const query = encodeURIComponent(activity.location_name?.trim() || '');
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}

/**
 * Build a Google Maps search URL from discrete parts.
 * If valid coordinates exist, use them for exact pin.
 * Otherwise, URL-encode "placeName cityOrDestination" for search.
 */
export function getGoogleMapsUrl(
  placeName: string,
  cityOrDestination?: string,
  coordinates?: { lat: number; lng: number }
): string {
  const base = 'https://www.google.com/maps/search/?api=1&query=';
  if (coordinates && Number.isFinite(coordinates.lat) && Number.isFinite(coordinates.lng)) {
    // Use coordinates for exact pin - include placeName as label for better UX
    return `${base}${coordinates.lat},${coordinates.lng}`;
  }
  const query = `${placeName?.trim() || ''} ${cityOrDestination?.trim() || ''}`.trim();
  return `${base}${encodeURIComponent(query)}`;
}
