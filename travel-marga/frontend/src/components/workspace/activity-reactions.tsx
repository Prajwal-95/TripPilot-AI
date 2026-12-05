'use client';

import { useState } from 'react';

const REACTIONS = ['??', '??', '??', '??', '??'];

export function ActivityReactions({ activityId }: { activityId: string }) {
  const [counts, setCounts] = useState<Record<string, number>>({});

  const toggle = async (emoji: string) => {
    setCounts((c) => ({ ...c, [emoji]: (c[emoji] || 0) + 1 }));
  };

  return (
    <div className="flex items-center gap-1 mt-2">
      {REACTIONS.map((emoji, index) => (
        <button
          key={`${emoji}-${index}`}
          onClick={() => toggle(emoji)}
          className="px-2 py-0.5 text-xs rounded-full border hover:bg-sand-100"
        >
          {emoji} {counts[emoji] || 0}
        </button>
      ))}
    </div>
  );
}


