import type { DailyRoute, RouteLeg, RouteWaypoint } from '@/types/route-map';

const waypoints: RouteWaypoint[] = [
  { id: 'wp1', name: 'Gateway of India', lat: 18.9220, lng: 72.8347, order: 1, category: 'sightseeing', startTime: '09:00', endTime: '10:30', notes: 'Iconic arch monument by the waterfront' },
  { id: 'wp2', name: 'Taj Mahal Palace Hotel', lat: 18.9260, lng: 72.8323, order: 2, category: 'sightseeing', startTime: '10:45', endTime: '11:30', notes: 'Historic luxury hotel facade' },
  { id: 'wp3', name: 'Colaba Causeway', lat: 18.9215, lng: 72.8285, order: 3, category: 'shopping', startTime: '11:45', endTime: '13:00', notes: 'Street shopping and local snacks' },
  { id: 'wp4', name: 'Café Mondegar', lat: 18.9240, lng: 72.8320, order: 4, category: 'dining', startTime: '13:15', endTime: '14:15', notes: 'Classic Irani café for lunch' },
  { id: 'wp5', name: 'Regal Cinema', lat: 18.9230, lng: 72.8310, order: 5, category: 'sightseeing', startTime: '14:30', endTime: '15:15', notes: 'Art deco cinema building' },
  { id: 'wp6', name: 'Marine Drive', lat: 18.9290, lng: 72.8170, order: 6, category: 'sightseeing', startTime: '15:45', endTime: '17:00', notes: "Queen's Necklace sunset promenade" },
];

const legs: RouteLeg[] = [
  { id: 'leg1', fromWaypointId: 'wp1', toWaypointId: 'wp2', mode: 'walk', durationMin: 5, distanceKm: 0.4 },
  { id: 'leg2', fromWaypointId: 'wp2', toWaypointId: 'wp3', mode: 'walk', durationMin: 7, distanceKm: 0.6 },
  { id: 'leg3', fromWaypointId: 'wp3', toWaypointId: 'wp4', mode: 'taxi', durationMin: 8, distanceKm: 1.2, costMinor: 120, currency: 'INR' },
  { id: 'leg4', fromWaypointId: 'wp4', toWaypointId: 'wp5', mode: 'walk', durationMin: 3, distanceKm: 0.2 },
  { id: 'leg5', fromWaypointId: 'wp5', toWaypointId: 'wp6', mode: 'taxi', durationMin: 15, distanceKm: 2.8, costMinor: 180, currency: 'INR' },
];

export const MOCK_DAILY_ROUTES: DailyRoute[] = [
  {
    dayIndex: 0,
    date: '2026-11-15',
    title: 'Colaba & South Mumbai',
    waypoints,
    legs,
    totalDistanceKm: 5.2,
    totalDurationMin: 180,
    totalCostMinor: 300,
    currency: 'INR',
  },
  {
    dayIndex: 1,
    date: '2026-11-16',
    title: 'Bandra & Juhu',
    waypoints: [
      { id: 'wp7', name: 'Bandra-Worli Sea Link', lat: 19.0330, lng: 72.8180, order: 1, category: 'sightseeing', startTime: '08:00', endTime: '08:45', notes: 'Early morning drive across the bridge' },
      { id: 'wp8', name: 'Mount Mary Church', lat: 19.0470, lng: 72.8340, order: 2, category: 'sightseeing', startTime: '09:00', endTime: '10:00', notes: 'Basilica with sea views' },
      { id: 'wp9', name: 'Carter Road Promenade', lat: 19.0510, lng: 72.8370, order: 3, category: 'sightseeing', startTime: '10:15', endTime: '11:15', notes: 'Seafront jogging track' },
      { id: 'wp10', name: 'Bandra Fort', lat: 19.0500, lng: 72.8320, order: 4, category: 'sightseeing', startTime: '11:30', endTime: '12:30', notes: 'Portuguese fort ruins' },
      { id: 'wp11', name: 'Juhu Beach', lat: 19.0940, lng: 72.8220, order: 5, category: 'sightseeing', startTime: '13:30', endTime: '15:30', notes: 'Beach and street food' },
    ],
    legs: [
      { id: 'leg6', fromWaypointId: 'wp7', toWaypointId: 'wp8', mode: 'taxi', durationMin: 12, distanceKm: 4.5, costMinor: 200, currency: 'INR' },
      { id: 'leg7', fromWaypointId: 'wp8', toWaypointId: 'wp9', mode: 'walk', durationMin: 6, distanceKm: 0.5 },
      { id: 'leg8', fromWaypointId: 'wp9', toWaypointId: 'wp10', mode: 'walk', durationMin: 5, distanceKm: 0.4 },
      { id: 'leg9', fromWaypointId: 'wp10', toWaypointId: 'wp11', mode: 'taxi', durationMin: 20, distanceKm: 6.2, costMinor: 350, currency: 'INR' },
    ],
    totalDistanceKm: 11.6,
    totalDurationMin: 270,
    totalCostMinor: 550,
    currency: 'INR',
  },
];

export const MOCK_CURRENT_ROUTE = MOCK_DAILY_ROUTES[0];

export function getRouteForDay(dayIndex: number): DailyRoute | undefined {
  return MOCK_DAILY_ROUTES.find((r) => r.dayIndex === dayIndex);
}
