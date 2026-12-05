'use client';

import { useState } from 'react';
import { api } from '@/lib/api-client';

// Clean Unicode escapes (source stays ASCII so no editor/encoding step can
// corrupt them into "??" mojibake on Windows).
const REACTIONS: { key: string; emoji: string; label: string }[] = [
  { key: 'thumbs_up', emoji: '\u{1F44D}', label: 'Like' },
  { key: 'heart', emoji: '\u{2764}\u{FE0F}', label: 'Love' },
  { key: 'fire', emoji: '\u{1F525}', label: 'Fire' },
  { key: 'heart_eyes', emoji: '\u{1F60D}', label: 'Amazing' },
  { key: 'party', emoji: '\u{1F389}', label: 'Celebrate' },
];

export function ActivityReactions({ activityId }: { activityId: string }) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [mine, setMine] = useState<Record<string, boolean>>({});
  const [pending, setPending] = useState<string | null>(null);

  const toggle = async (key: string) => {
    if (pending) return;
    setPending(key);
    // Optimistic update so the count reacts instantly.
    const delta = mine[key] ? -1 : 1;
    setCounts((c) => ({ ...c, [key]: Math.max(0, (c[key] || 0) + delta) }));
    setMine((m) => ({ ...m, [key]: !m[key] }));
    try {
      const res = await api.toggleActivityReaction(activityId, key);
      // Reconcile with the server's authoritative toggle result.
      setMine((m) => ({ ...m, [key]: res.toggled === 'added' }));
    } catch {
      // Roll back on failure.
      setCounts((c) => ({ ...c, [key]: Math.max(0, (c[key] || 0) - delta) }));
      setMine((m) => ({ ...m, [key]: !m[key] }));
    } finally {
      setPending(null);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1 mt-2">
      {REACTIONS.map(({ key, emoji, label }) => (
        <button
          key={key}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void toggle(key);
          }}
          disabled={pending === key}
          title={label}
          aria-label={`${label} reaction`}
          aria-pressed={!!mine[key]}
          className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-full border transition-colors disabled:opacity-60 ${
            mine[key]
              ? 'border-ocean-400 bg-ocean-500/15 text-ocean-300'
              : 'border-ocean-400/20 bg-white/5 text-ink-200 hover:bg-white/10'
          }`}
        >
          <span aria-hidden>{emoji}</span>
          <span className="tabular-nums">{counts[key] || 0}</span>
        </button>
      ))}
    </div>
  );
}