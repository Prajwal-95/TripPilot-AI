'use client';

import { useState, useEffect } from 'react';

/**
 * Simulated live-presence hook for a trip.
 * In production this would subscribe to a WebSocket / presence channel.
 */
export function useTripPresence(tripId?: string) {
  const [users, setUsers] = useState<any[]>([]);

  useEffect(() => {
    if (!tripId) {
      setUsers([]);
      return;
    }
    // Simulate a few collaborators active on this trip.
    const simulated: any[] = [
      { id: 'u_me', user_id: 'me', label: 'You', color: 'bg-[#FF8832]' },
      { id: 'u_1', user_id: 'alex', label: 'Alex', color: 'bg-[#15803D]' },
      { id: 'u_2', user_id: 'sam', label: 'Sam', color: 'bg-[#FF8832]' },
      { id: 'u_3', user_id: 'rio', label: 'Rio', color: 'bg-[#15803D]' },
    ];
    setUsers(simulated);
  }, [tripId]);

  return { users };
}
