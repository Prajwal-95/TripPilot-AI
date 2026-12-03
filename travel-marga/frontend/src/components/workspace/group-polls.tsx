'use client';

import React, { useState } from 'react';
import type { GroupPoll } from '@/types/trip-extensions';
import { MOCK_GROUP_POLLS } from '@/lib/mock-data';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Users, MessageSquare, RefreshCw, Loader2 } from 'lucide-react';

interface GroupPollsProps {
  tripId?: string;
  onVote?: (pollId: string, optionId: string) => void;
}

export function GroupPolls({ tripId, onVote }: GroupPollsProps) {
  const polls = MOCK_GROUP_POLLS.filter((p) => p.tripId === (tripId ?? MOCK_GROUP_POLLS[0].tripId));
  const [spinning, setSpinning] = useState<string | null>(null);
  const [winner, setWinner] = useState<string | null>(null);

  const handleSpin = (poll: GroupPoll) => {
    setSpinning(poll.id);
    setWinner(null);
    const options = poll.options ?? [];
    const tiedOptions = options.filter((o) => (o.votes ?? []).length > 0);
    if (tiedOptions.length === 0) return;
    const max = Math.max(...tiedOptions.map((o) => (o.votes ?? []).length));
    const top = tiedOptions.filter((o) => (o.votes ?? []).length === max);
    if (top.length <= 1) return;
    setTimeout(() => {
      const pick = top[Math.floor(Math.random() * top.length)];
      setWinner(pick.id);
      setSpinning(null);
    }, 1400);
  };

  const handleVote = (poll: GroupPoll, optionId: string) => {
    setWinner(null);
    onVote?.(poll.id, optionId);
  };

  if (polls.length === 0) return null;

  return (
    <Card className="overflow-hidden">
      <div className="px-4 py-3 border-b border-ink-200 bg-white flex items-center justify-between">
        <div className="inline-flex items-center gap-2">
          <Users size={15} className="text-terracotta-500" />
          <h2 className="font-editorial text-lg font-semibold text-ink-900">Group polls</h2>
        </div>
        <Badge variant="neutral" size="sm">{polls.length} active</Badge>
      </div>

      <div className="p-4 space-y-3">
        {polls.map((poll) => {
          const options = poll.options ?? [];
          const totalVotes = options.reduce((sum, o) => sum + (o.votes ?? []).length, 0);
          const isTied = options.filter((o) => (o.votes ?? []).length > 0).length > 1 &&
            options.every((o) => (o.votes ?? []).length === (options[0]?.votes ?? []).length);
          return (
            <div key={poll.id} className="rounded-xl border border-ink-200 bg-white p-3">
              <div className="flex items-center justify-between mb-2">
                <p className="text-sm font-semibold text-ink-900">{poll.question}</p>
                <Badge size="sm">{poll.isOpen ? 'Open' : 'Closed'}</Badge>
              </div>
              <div className="space-y-1">
                {(poll.options ?? []).map((opt) => {
                  const pct = totalVotes ? Math.round(((opt.votes ?? []).length / totalVotes) * 100) : 0;
                  const alreadyVoted = opt.votes.includes('u_ana');
                  return (
                    <div
                      key={opt.id}
                      className="flex items-center gap-2"
                    >
                      <button
                        disabled={!poll.isOpen || alreadyVoted || spinning === poll.id}
                        onClick={() => handleVote(poll, opt.id)}
                        className={`flex-1 px-2 py-1.5 rounded-md text-sm font-medium border transition-colors ${
                          alreadyVoted
                            ? 'bg-forest-50 border-forest-100 text-forest-600'
                            : 'bg-white border-ink-200 text-ink-700 hover:bg-sand-100'
                        }`}
                      >
                        {opt.text}
                      </button>
                      <div className="w-16 h-2 bg-ink-100 rounded-full overflow-hidden shrink-0">
                        <div
                          className="h-full bg-terracotta-500 transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-10 text-[11px] font-semibold text-ink-900 shrink-0 text-right">
                        {pct}%
                      </span>
                    </div>
                  );
                })}
              </div>
              {poll.isRouletteTriggered || isTied ? (
                <div className="mt-3 flex items-center gap-2">
                  {spinning === poll.id ? (
                    <div className="flex items-center gap-2 text-xs text-terracotta-600 font-medium">
                      <Loader2 className="animate-spin w-3 h-3 mr-1" /> Spinning wheel…
                    </div>
                  ) : winner ? (
                    <div className="flex items-center gap-2 text-xs text-amber-700 bg-amber-50 px-2 py-1 rounded">
                      <span>🎠</span>
                      <span className="font-semibold">Roulette picked:</span>{' '}
                      <span className="font-bold text-amber-900">
                        {poll.options.find((o) => o.id === winner)?.text}
                      </span>
                    </div>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleSpin(poll)}
                      className="h-7 px-2 text-[11px] gap-1"
                    >
                      <RefreshCw size={12} className="mr-1" /> Spin wheel
                    </Button>
                  )}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="px-4 py-2 border-t border-ink-100 flex items-center justify-between">
        <span className="text-xs text-ink-400">60-second group polls</span>
        <Button size="sm" variant="outline" className="h-7 px-2">
          <MessageSquare size={14} className="mr-1" /> New poll
        </Button>
      </div>
    </Card>
  );
}




