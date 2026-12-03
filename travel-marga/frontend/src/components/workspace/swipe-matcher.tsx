'use client';

import type { SwipeActivity } from '@/types/features';
import { MOCK_SWIPE_ACTIVITIES } from '@/lib/mock-data';

interface SwipeMatcherProps {
  tripId: string;
  members: { id: string; label: string }[];
}

const DIRECTION_STYLE: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  left: { label: 'Skip', color: 'text-terracotta-500', icon: <X size={32} className="text-terracotta-500" /> },
  right: { label: 'Like', color: 'text-forest-500', icon: <Heart size={32} className="text-forest-500" /> },
  up: { label: 'Superlike', color: 'text-amber-500', icon: <Star size={32} className="text-amber-500" /> },
};

export function SwipeMatcher({ tripId, members }: SwipeMatcherProps) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<'left' | 'right' | 'up' | null>(null);
  const [votes, setVotes] = useState<Record<string, 'yes' | 'no'>>({});
  const [match, setMatch] = useState<SwipeActivity | null>(null);

  const activity = MOCK_SWIPE_ACTIVITIES[index];
  const allVoted = members.every((m) => votes[m.id] !== undefined);
  const unanimousYes = allVoted && Object.values(votes).every((v) => v === 'yes');

  const handleVote = (vote: 'yes' | 'no') => {
    const userId = members[0]?.id || 'u_me';
    setVotes({ ...votes, [userId]: vote });
    setDirection(vote === 'yes' ? 'right' : 'left');
    setTimeout(() => {
      setDirection(null);
      if (index < MOCK_SWIPE_ACTIVITIES.length - 1) {
        setIndex((i) => i + 1);
      }
    }, 400);
  };

  if (!activity || index >= MOCK_SWIPE_ACTIVITIES.length) {
    return (
      <div className="text-center py-12">
        <div className="text-forest-500 text-4xl mb-3">✨</div>
        <h3 className="text-lg font-bold text-ink-900">All activities reviewed!</h3>
        <p className="text-ink-500">Start a new swipe round to see more options.</p>
      </div>
    );
  }

  const userVote = votes[members[0]?.id || 'u_me'];

  return (
    <div className="bg-white rounded-xl border border-ink-200 p-6 shadow-sm max-w-md mx-auto">
      <div className="flex items-center justify-between mb-4">
        <span className="text-xs text-ink-400 uppercase tracking-wider font-semibold">
          Group Match
        </span>
        <span className="text-xs font-medium text-ink-600">
          {index + 1} / {MOCK_SWIPE_ACTIVITIES.length}
        </span>
      </div>

      <div className="relative h-64 mb-4 overflow-hidden rounded-xl border border-ink-200">
        <img
          src={activity.image}
          alt={activity.title}
          className="w-full h-full object-cover transition-transform duration-300"
          style={{
            transform: direction
              ? `translateX(${direction === 'left' ? -100 : 100}%) rotate(${direction === 'left' ? -15 : 15}deg)`
              : 'none',
            opacity: direction ? 0 : 1,
          }}
        />
        {direction && (
          <div className={`absolute inset-0 flex items-center justify-center pointer-events-none ${DIRECTION_STYLE[direction].color}`}>
            {DIRECTION_STYLE[direction].icon}
          </div>
        )}
      </div>

      <div className="space-y-3">
        <div className="flex items-start justify-between">
          <div>
            <h3 className="text-lg font-bold text-ink-900">{activity.title}</h3>
            <p className="text-sm text-ink-500">{activity.category} · {activity.duration}</p>
          </div>
          <span className="px-2 py-1 rounded bg-amber-50 text-amber-700 text-xs font-semibold">
            ★ {activity.rating}
          </span>
        </div>
        <p className="text-sm text-ink-600">{activity.priceRange}</p>

        <div className="flex gap-2">
          <button
            onClick={() => handleVote('no')}
            disabled={userVote !== undefined}
            className={`flex-1 py-3 rounded-xl font-bold transition-all ${
              direction === 'left' ? 'opacity-50 scale-95' : ''
            } bg-white border border-terracotta-200 text-terracotta-600 hover:bg-terracotta-50`}
          >
            <X size={20} className="mr-2" /> Skip
          </button>
          <button
            onClick={() => handleVote('yes')}
            disabled={userVote !== undefined}
            className={`flex-1 py-3 rounded-xl font-bold transition-all ${
              direction === 'right' ? 'opacity-50 scale-95' : ''
            } bg-forest-500 text-white hover:bg-forest-600`}
          >
            <Heart size={20} className="mr-2" /> Like
          </button>
        </div>

        {userVote && (
          <div className="mt-3 p-3 rounded-xl bg-white text-xs text-ink-600">
            Your vote: {userVote === 'yes' ? '❤️ Like' : '✓ Skip'}
          </div>
        )}

        {match && (
          <div className="mt-4 p-4 rounded-xl bg-forest-50 border border-emerald-200">
            <h3 className="text-forest-600 font-bold text-lg mb-1">🎉 Match Found!</h3>
            <p className="text-forest-600 text-sm mb-3">
              Everyone loves '{match.title}'. Add it to the itinerary?
            </p>
            <button className="text-forest-600 text-xs font-medium hover:underline flex items-center gap-1">
              Add to Day Itinerary <Plus size={14} />
            </button>
          </div>
        )}

        {unanimousYes && !match && (
          <div className="mt-3 p-3 rounded-xl bg-amber-50 border border-amber-200">
            <p className="text-amber-700 text-sm font-medium">
              Waiting for {members.filter((m) => votes[m.id] === undefined).length} more vote(s)...
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

import { useState } from 'react';
import { X, Heart, Star, Plus, Search, User, ExternalLink } from 'lucide-react';



