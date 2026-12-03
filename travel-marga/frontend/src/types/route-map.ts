export interface RouteWaypoint {
  id: string;
  name: string;
  lat: number;
  lng: number;
  order: number;
  activityId?: string;
  category?: string;
  startTime?: string;
  endTime?: string;
  notes?: string;
}

export interface RouteLeg {
  id: string;
  fromWaypointId: string;
  toWaypointId: string;
  mode: 'walk' | 'taxi' | 'metro' | 'bus' | 'train' | 'ferry';
  durationMin: number;
  distanceKm: number;
  costMinor?: number;
  currency?: string;
  polyline?: string[]; // [lat, lng] pairs
}

export interface DailyRoute {
  dayIndex: number;
  date: string;
  title: string;
  waypoints: RouteWaypoint[];
  legs: RouteLeg[];
  totalDistanceKm: number;
  totalDurationMin: number;
  totalCostMinor: number;
  currency: string;
}
