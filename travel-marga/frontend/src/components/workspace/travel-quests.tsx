'use client';

import type { TravelQuest } from '@/types/features';
import { MOCK_TRAVEL_QUESTS } from '@/lib/mock-data';

interface TravelQuestsProps {
  tripId: string;
}

export function TravelQuests({ tripId }: TravelQuestsProps) {
  const [quests, setQuests] = useState<TravelQuest[]>(MOCK_TRAVEL_QUESTS);
  const [showSubmit, setShowSubmit] = useState<string | null>(null);

  const totalPoints = quests.filter((q) => q.completed).reduce((sum, q) => sum + q.points, 0);

  const toggleComplete = (id: string) => {
    setQuests((prev) =>
      prev.map((q) => (q.id === id ? { ...q, completed: !q.completed } : q))
    );
  };

  const submitProof = (id: string) => {
    setShowSubmit(id);
  };

  return (
    <div className="bg-white rounded-xl border border-ink-200 p-6 shadow-sm">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-lg font-bold text-ink-900 flex items-center gap-2">
          <Target size={20} className="text-terracotta-500" /> Travel Quests
        </h2>
        <span className="px-2 py-1 rounded bg-amber-50 text-amber-700 text-xs font-bold">
          {totalPoints} pts
        </span>
      </div>

      <div className="space-y-3">
        {quests.map((q) => (
          <div
            key={q.id}
            className={`flex items-center justify-between p-3 rounded-xl border transition-colors ${
              q.completed
                ? 'bg-forest-50 border-emerald-100'
                : 'bg-white border-ink-200 hover:border-terracotta-200'
            }`}
          >
            <div className="flex items-center gap-3 flex-1">
              <button
                onClick={() => toggleComplete(q.id)}
                className="w-6 h-6 rounded-full border-2 flex items-center justify-center transition-colors"
              >
                {q.completed ? (
                  <Check size={14} className="text-forest-600" />
                ) : (
                  <Circle size={14} className="text-ink-400" />
                )}
              </button>
              <div>
                <h4 className={`text-sm font-semibold ${q.completed ? 'text-ink-900 line-through' : 'text-ink-700'}`}>
                  {q.title}
                </h4>
                <p className="text-xs text-ink-500">{q.description}</p>
              </div>
              <span className="text-xs font-bold text-amber-600">+{q.points} pts</span>
            </div>

            <div className="flex items-center gap-2">
              {q.completed && (
                <span className="text-forest-500 text-xs font-bold">✓ Completed</span>
              )}
              {!q.completed && (
                <button
                  onClick={() => submitProof(q.id)}
                  className="text-xs text-terracotta-600 hover:underline font-medium"
                >
                  Submit Proof
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {showSubmit && (
        <div className="mt-6 p-4 rounded-xl bg-white border border-ink-100">
          <h4 className="text-sm font-bold text-ink-900 mb-2">Submit Photo Proof</h4>
          <input
            type="file"
            accept="image/*"
            className="w-full border border-ink-200 rounded-xl p-3 text-sm text-ink-600"
          />
          <button
            onClick={() => {
              setQuests((prev) =>
                prev.map((q) =>
                  q.id === showSubmit
                    ? { ...q, completed: true, completedBy: 'u_me', photoUrl: '/proof-submitted.jpg' }
                    : q
                )
              );
              setShowSubmit(null);
            }}
            className="mt-3 w-full py-2 rounded-xl bg-terracotta-500 text-white font-medium hover:bg-terracotta-600 transition-colors"
          >
            Upload & Complete Quest
          </button>
        </div>
      )}

      <div className="mt-6 pt-6 border-t border-ink-100">
        <h3 className="text-xs uppercase tracking-wider text-ink-400 font-semibold mb-3">Group Leaderboard</h3>
        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm p-2 rounded bg-amber-50">
            <span className="font-bold text-ink-900">Ben</span>
            <span className="text-amber-700 font-bold">150 pts</span>
          </div>
          <div className="flex items-center justify-between text-sm p-2 rounded bg-white">
            <span className="text-ink-700">Ana</span>
            <span className="text-ink-500 font-bold">50 pts</span>
          </div>
          <div className="flex items-center justify-between text-sm p-2 rounded bg-white">
            <span className="text-ink-700">Ria</span>
            <span className="text-ink-500 font-bold">0 pts</span>
          </div>
        </div>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { Target, Check, Circle } from 'lucide-react';



