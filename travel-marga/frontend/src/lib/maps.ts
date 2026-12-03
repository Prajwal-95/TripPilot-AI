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
