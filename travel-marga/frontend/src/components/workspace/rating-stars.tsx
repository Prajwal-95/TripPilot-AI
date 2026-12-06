'use client';

import { useState } from 'react';
import { api } from '@/lib/api-client';

export function RatingStars({
  activityId,
  initialRating = 0,
}: {
  activityId: string;
  initialRating?: number;
}) {
  const [rating, setRating] = useState(initialRating);
  const [hover, setHover] = useState(0);
  const [saving, setSaving] = useState(false);

  const stars = [1, 2, 3, 4, 5];
  const displayRating = hover || rating;

  const submit = async (star: number) => {
    if (saving) return;
    const previous = rating;
    setRating(star);
    setSaving(true);
    try {
      await api.rateActivity(activityId, star);
    } catch {
      setRating(previous); // roll back on failure
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="inline-flex items-center gap-1 text-amber-400"
      role="radiogroup"
      aria-label={`Rate activity ${activityId}`}
    >
      {stars.map((star) => (
        <button
          key={star}
          type="button"
          onMouseEnter={() => setHover(star)}
          onMouseLeave={() => setHover(0)}
          onClick={(e) => {
            e.stopPropagation();
            void submit(star);
          }}
          disabled={saving}
          aria-pressed={rating === star}
          className="p-0.5 transition-transform hover:scale-110 focus:outline-none disabled:opacity-60"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill={star <= displayRating ? 'currentColor' : 'none'}
            stroke="currentColor"
            strokeWidth="2"
            className={`text-amber-400 transition-colors ${
              star <= rating ? 'fill-amber-400' : 'text-ink-200 hover:text-amber-400'
            }`}
          >
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
          </svg>
        </button>
      ))}
      <span className="ml-1.5 text-[11px] text-ink-500 tabular-nums">
        {saving ? '…' : rating || 0}
      </span>
    </div>
  );
}