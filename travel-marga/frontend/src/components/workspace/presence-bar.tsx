'use client';

import { useTripSocket } from '@/hooks/use-trip-socket';

export function PresenceBar({
  tripId,
  users,
  currentUser,
}: {
  tripId?: string;
  users?: any[];
  currentUser?: { id: string; name: string; avatar?: string };
}) {
  const { isConnected, activeUsers, sendTypingStatus } = useTripSocket(
    tripId || '',
    currentUser
  );
  const displayUsers = users?.length ? users : (activeUsers ?? []);

  return (
    <div className="flex items-center gap-2">
      <div className="flex -space-x-2">
        {((displayUsers ?? []).length ? displayUsers : [{ id: '1' }, { id: '2' }])
          .slice(0, 5)
          .map((u, i) => (
            <div
              key={u.id || i}
              className="h-8 w-8 rounded-full border-2 border-white flex items-center justify-center text-xs font-bold text-white shadow-subtle"
              style={{
                background:
                  u.color ||
                  `hsl(${(i * 60) % 360}, 70%, 55%)`,
              }}
              title={u.label || u.name || `User ${i + 1}`}
            >
              {(u.label || u.name || String(i + 1))[0]?.toUpperCase()}
              {isConnected && i === 0 && (
                <span className="absolute -bottom-1 -right-1 w-2.5 h-2.5 rounded-full bg-green-500 border-2 border-white animate-pulse" />
              )}
            </div>
          ))}
      </div>
      <span className="text-xs font-medium">
        {isConnected
          ? `Live (${(displayUsers ?? []).length} online)`
          : 'Offline mode'}
      </span>
    </div>
  );
}

