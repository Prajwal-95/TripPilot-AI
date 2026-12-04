'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart2, Plus, X, Check, Loader2, Lock, Trophy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import { createBrowserClient } from '@/lib/supabase';
import type { GroupPoll } from '@/types/api';

interface TripPollsPanelProps {
  tripId: string;
  currentUserId?: string;
  isOwner?: boolean;
  /** When true the create-poll form is shown (driven by the composer button). */
  formOpen: boolean;
  onCloseForm: () => void;
}

/**
 * Interactive group polls rendered inside the private trip group chat.
 * Loads polls through the backend (members-only), subscribes to Supabase
 * Realtime ``group_poll_votes`` changes, and supports one-click voting,
 * closing (creator/owner), and quick poll creation.
 */
export function TripPollsPanel({
  tripId,
  currentUserId,
  isOwner = false,
  formOpen,
  onCloseForm,
}: TripPollsPanelProps) {
  const supabase = useMemo(() => createBrowserClient(), []);
  const [polls, setPolls] = useState<GroupPoll[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyOption, setBusyOption] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setPolls(await api.getGroupPolls(tripId));
    } catch {
      /* non-critical */
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    load();
  }, [load]);

  // Live updates when anyone votes on a poll.
  useEffect(() => {
    const channel = supabase
      .channel(`group-poll-votes-${tripId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'group_poll_votes' }, () => {
        load();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, tripId, load]);

  const vote = async (poll: GroupPoll, optionId: string) => {
    if (busyOption) return;
    setBusyOption(optionId);
    try {
      const updated = await api.voteGroupPoll(tripId, poll.id, optionId);
      setPolls((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    } catch {
      /* surfaced on next load */
    } finally {
      setBusyOption(null);
    }
  };

  const close = async (poll: GroupPoll) => {
    try {
      const updated = await api.closeGroupPoll(tripId, poll.id);
      setPolls((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    } catch {
      /* ignore */
    }
  };

  if (loading && polls.length === 0 && !formOpen) {
    return (
      <div className="flex items-center justify-center py-3 text-ink-400">
        <Loader2 className="w-4 h-4 animate-spin" />
      </div>
    );
  }

  return (
    <div className="border-b border-ink-100 px-3 py-2 space-y-2 bg-sand-50/60">
      {formOpen && (
        <CreatePollForm
          tripId={tripId}
          onDone={async () => {
            await load();
            onCloseForm();
          }}
          onCancel={onCloseForm}
        />
      )}

      {polls.length === 0 && !formOpen ? null : (
        polls.map((poll) => {
          const canClose = !poll.is_closed && (poll.created_by_id === currentUserId || isOwner);
          return (
            <div key={poll.id} className="rounded-xl border border-ink-200 bg-white p-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-1.5 min-w-0">
                  <BarChart2 size={14} className="text-terracotta-500 mt-0.5 shrink-0" />
                  <p className="text-[13px] font-semibold text-ink-900 break-words">{poll.question}</p>
                </div>
                {poll.is_closed ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-ink-100 text-ink-500 shrink-0">
                    <Lock size={9} /> Closed
                  </span>
                ) : canClose ? (
                  <button
                    type="button"
                    onClick={() => close(poll)}
                    className="text-[10px] font-semibold text-terracotta-600 hover:underline shrink-0"
                  >
                    Close
                  </button>
                ) : null}
              </div>

              <div className="mt-1.5 space-y-1">
                {poll.options.map((opt) => {
                  const isWinner = poll.is_closed && opt.vote_count > 0 && opt.vote_count === Math.max(...poll.options.map((o) => o.vote_count));
                  const disabled = poll.is_closed || busyOption === opt.id || (!poll.allow_multiple && opt.voted_by_me);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => vote(poll, opt.id)}
                      className={[
                        'w-full text-left rounded-lg border px-2 py-1 transition-colors',
                        isWinner
                          ? 'border-amber-300 bg-amber-50'
                          : opt.voted_by_me
                          ? 'border-forest-200 bg-forest-50'
                          : 'border-ink-200 bg-white hover:bg-sand-50',
                        disabled ? 'cursor-default' : '',
                      ].join(' ')}
                    >
                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <span className="flex items-center gap-1 min-w-0 text-ink-800">
                          {isWinner && <Trophy size={11} className="text-amber-500 shrink-0" />}
                          <span className="truncate">{opt.option_text}</span>
                        </span>
                        <span className="shrink-0 text-ink-500 tabular-nums">
                          {opt.vote_count} · {Math.round(opt.percentage)}%
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-ink-100">
                        <div
                          className={isWinner ? 'h-full bg-amber-400' : 'h-full bg-terracotta-500'}
                          style={{ width: `${opt.percentage}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="mt-1 text-[10px] text-ink-400">
                {poll.total_votes} vote{poll.total_votes === 1 ? '' : 's'}
                {poll.allow_multiple ? ' · multiple allowed' : ''}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

function CreatePollForm({
  tripId,
  onDone,
  onCancel,
}: {
  tripId: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setOption = (idx: number, val: string) =>
    setOptions((prev) => prev.map((o, i) => (i === idx ? val : o)));

  const submit = async () => {
    setError(null);
    const cleaned = options.map((o) => o.trim()).filter(Boolean);
    if (!question.trim()) return setError('Question is required');
    if (cleaned.length < 2) return setError('Add at least 2 options');
    setSubmitting(true);
    try {
      await api.createGroupPoll(tripId, {
        question: question.trim(),
        options: cleaned,
        allow_multiple: allowMultiple,
      });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create poll');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-xl border border-terracotta-200 bg-white p-2.5">
      <div className="flex items-center justify-between mb-1.5">
        <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-ink-800">
          <BarChart2 size={13} className="text-terracotta-500" /> Create Poll
        </span>
        <button type="button" onClick={onCancel} aria-label="Cancel poll" className="text-ink-400 p-0.5">
          <X size={14} />
        </button>
      </div>
      <input
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        placeholder="Ask the group…"
        className="w-full px-2.5 py-1.5 text-[13px] bg-white border border-ink-200 rounded-lg focus:ring-2 focus:ring-terracotta-500 outline-none mb-1.5"
      />
      <div className="space-y-1">
        {options.map((opt, idx) => (
          <div key={idx} className="flex items-center gap-1">
            <input
              value={opt}
              onChange={(e) => setOption(idx, e.target.value)}
              placeholder={`Option ${idx + 1}`}
              className="flex-1 min-w-0 px-2.5 py-1.5 text-[13px] bg-white border border-ink-200 rounded-lg focus:ring-2 focus:ring-terracotta-500 outline-none"
            />
            {options.length > 2 && (
              <button
                type="button"
                onClick={() => setOptions((prev) => prev.filter((_, i) => i !== idx))}
                aria-label="Remove option"
                className="text-ink-300 hover:text-terracotta-600 p-1"
              >
                <X size={13} />
              </button>
            )}
          </div>
        ))}
      </div>
      {options.length < 8 && (
        <button
          type="button"
          onClick={() => setOptions((prev) => [...prev, ''])}
          className="mt-1 inline-flex items-center gap-1 text-[11px] text-terracotta-600 hover:underline"
        >
          <Plus size={12} /> Add option
        </button>
      )}
      <label className="mt-1.5 flex items-center gap-1.5 text-[12px] text-ink-600 cursor-pointer">
        <input
          type="checkbox"
          checked={allowMultiple}
          onChange={(e) => setAllowMultiple(e.target.checked)}
          className="accent-terracotta-600"
        />
        Allow multiple choices
      </label>
      {error && <div className="mt-1 text-[11px] text-terracotta-600 break-words">{error}</div>}
      <div className="mt-2 flex justify-end gap-1.5">
        <Button size="sm" variant="ghost" onClick={onCancel} disabled={submitting}>
          Cancel
        </Button>
        <Button size="sm" variant="secondary" isLoading={submitting} onClick={submit}>
          <Check size={14} /> Create
        </Button>
      </div>
    </div>
  );
}