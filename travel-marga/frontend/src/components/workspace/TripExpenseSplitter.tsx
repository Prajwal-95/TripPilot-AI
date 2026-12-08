'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Wallet,
  Plus,
  X,
  Trash2,
  Check,
  Loader2,
  Receipt,
  BedDouble,
  UtensilsCrossed,
  Car,
  Ticket,
  Shapes,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import type {
  TripExpenseSummary,
  TripExpense,
  TripExpenseCreate,
  TripExpenseCategory,
  SettlementSuggestion,
} from '@/types/api';

interface TripExpenseSplitterProps {
  tripId: string;
  currency?: string;
  currentUserId?: string;
}

interface MemberLite {
  user_id: string;
  name: string;
}

const CATEGORY_META: Record<
  TripExpenseCategory,
  { label: string; Icon: React.ComponentType<{ size?: number; className?: string }>; color: string }
> = {
  stay: { label: 'Stay', Icon: BedDouble, color: 'bg-[#FF8832]' },
  food: { label: 'Food', Icon: UtensilsCrossed, color: 'bg-amber-500' },
  transport: { label: 'Transport', Icon: Car, color: 'bg-[#15803D]' },
  activities: { label: 'Activities', Icon: Ticket, color: 'bg-[#FF8832]' },
  other: { label: 'Other', Icon: Shapes, color: 'bg-ink-400' },
};

const CATEGORY_ORDER: TripExpenseCategory[] = ['stay', 'food', 'transport', 'activities', 'other'];

const CURRENCIES = [
  { code: 'INR', symbol: '₹' },
  { code: 'USD', symbol: '$' },
  { code: 'EUR', symbol: '€' },
  { code: 'GBP', symbol: '£' },
];

function fmt(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount || 0);
  } catch {
    return `${currency} ${(amount || 0).toFixed(2)}`;
  }
}

/**
 * Splitwise-style group expense splitter & budget tracker.
 *
 * Collapsible card (with a live total-spend badge) that expands into:
 *  - summary cards (total spend + category breakdown bar)
 *  - a "Who Owes Whom" list with one-click settlement
 *  - an add-expense form (equal / custom split)
 *  - a chronological expense feed with expandable per-person splits
 */
export function TripExpenseSplitter({ tripId, currency, currentUserId }: TripExpenseSplitterProps) {
  const [expanded, setExpanded] = useState(false);
  const [summary, setSummary] = useState<TripExpenseSummary | null>(null);
  const [members, setMembers] = useState<MemberLite[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [openExpense, setOpenExpense] = useState<string | null>(null);
  const [settling, setSettling] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sum, mem] = await Promise.all([
        api.getTripExpenseSummary(tripId),
        api.getMembers(tripId),
      ]);
      setSummary(sum);
      setMembers(
        (mem || []).map((m) => ({
          user_id: m.user_id,
          name: m.user?.display_name || m.user?.email?.split('@')[0] || m.user_id,
        }))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load expenses.');
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    load();
  }, [load]);

  const displayCurrency = summary?.currency || currency || 'INR';
  const totalSpend = summary?.total_spend ?? 0;

  return (
    <div className="glass-card mb-6 overflow-hidden">
      {/* Header / toggle */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--surface-soft)] transition-colors"
        aria-expanded={expanded}
      >
        <span className="flex items-center gap-2 min-w-0">
          <Wallet size={18} className="text-terracotta-600 shrink-0" />
          <span className="font-semibold text-ink-900 truncate">Expenses &amp; Split</span>
        </span>
        <span className="flex items-center gap-2 shrink-0">
          <span className="text-sm font-semibold text-forest-600">
            {fmt(totalSpend, displayCurrency)}
          </span>
          <span className="text-ink-400 text-xs">{expanded ? '▲' : '▼'}</span>
        </span>
      </button>

      {expanded && (
        <div className="px-4 pb-4 pt-1 border-t border-ink-100">
          {error && (
            <div className="mb-3 flex items-center justify-between gap-2 rounded-lg bg-terracotta-50 px-3 py-2 text-sm text-terracotta-600">
              <span className="min-w-0 break-words">{error}</span>
              <button onClick={load} className="shrink-0 underline">Retry</button>
            </div>
          )}

          {/* Summary cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
            <div className="rounded-xl border border-ink-100 bg-[var(--surface-soft)] p-3">
              <div className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">
                Total Trip Spend
              </div>
              <div className="text-2xl font-bold text-ink-900 mt-1 break-words">
                {fmt(totalSpend, displayCurrency)}
              </div>
              <CategoryBar summary={summary} currency={displayCurrency} />
            </div>

            <WhoOwesWhom
              settlements={summary?.settlements ?? []}
              currency={displayCurrency}
              settling={settling}
              onSettle={handleSettle(setSettling, tripId, displayCurrency, load)}
            />
          </div>

          {/* Add expense */}
          <div className="mt-3 flex items-center justify-between gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setShowForm((v) => !v)}
              className="shrink-0"
            >
              {showForm ? <X size={16} /> : <Plus size={16} />}
              {showForm ? 'Cancel' : 'Add Expense'}
            </Button>
            <span className="text-xs text-ink-400 truncate">
              {members.length} member{members.length === 1 ? '' : 's'}
            </span>
          </div>

          {showForm && (
            <ExpenseForm
              members={members}
              defaultCurrency={displayCurrency}
              currentUserId={currentUserId}
              onDone={async () => {
                setShowForm(false);
                await load();
              }}
              tripId={tripId}
            />
          )}

          {/* Expense feed */}
          <div className="mt-4">
            <div className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold mb-2">
              Expense Feed
            </div>
            {loading && !summary ? (
              <div className="flex items-center justify-center py-6 text-ink-400">
                <Loader2 className="w-5 h-5 animate-spin" />
              </div>
            ) : (summary?.expenses.length ?? 0) === 0 ? (
              <div className="flex flex-col items-center justify-center py-6 text-ink-400">
                <Receipt size={26} className="mb-2 opacity-60" />
                <p className="text-sm">No expenses yet — add one to start splitting.</p>
              </div>
            ) : (
              <ul className="flex flex-col gap-2">
                {[...(summary?.expenses ?? [])].reverse().map((e) => (
                  <ExpenseRow
                    key={e.id}
                    expense={e}
                    currency={displayCurrency}
                    open={openExpense === e.id}
                    onToggle={() => setOpenExpense((cur) => (cur === e.id ? null : e.id))}
                    canDelete={e.paid_by_id === currentUserId}
                    onDelete={async () => {
                      await api.deleteTripExpense(tripId, e.id);
                      await load();
                    }}
                  />
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ----------------------------- Sub-components ----------------------------- */

function CategoryBar({
  summary,
  currency,
}: {
  summary: TripExpenseSummary | null;
  currency: string;
}) {
  const breakdown = summary?.category_breakdown ?? {};
  const total = summary?.total_spend ?? 0;
  if (!summary || total <= 0) return null;
  return (
    <div className="mt-2">
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-ink-100">
        {CATEGORY_ORDER.map((cat) => {
          const val = breakdown[cat] ?? 0;
          if (val <= 0) return null;
          const pct = (val / total) * 100;
          return (
            <div
              key={cat}
              className={CATEGORY_META[cat].color}
              style={{ width: `${pct}%` }}
              title={`${CATEGORY_META[cat].label}: ${fmt(val, currency)}`}
            />
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
        {CATEGORY_ORDER.map((cat) => {
          const val = breakdown[cat] ?? 0;
          if (val <= 0) return null;
          const { label, color } = CATEGORY_META[cat];
          return (
            <span key={cat} className="inline-flex items-center gap-1 text-[10px] text-ink-500">
              <span className={`inline-block w-2 h-2 rounded-full ${color}`} />
              {label} {fmt(val, currency)}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function WhoOwesWhom({
  settlements,
  currency,
  settling,
  onSettle,
}: {
  settlements: SettlementSuggestion[];
  currency: string;
  settling: string | null;
  onSettle: (s: SettlementSuggestion, key: string) => void;
}) {
  return (
    <div className="rounded-xl border border-ink-100 bg-[var(--surface-soft)] p-3">
      <div className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">
        Who Owes Whom
      </div>
      {settlements.length === 0 ? (
        <div className="mt-2 flex items-center gap-1.5 text-sm text-forest-600">
          <Check size={16} className="shrink-0" /> All settled up!
        </div>
      ) : (
        <ul className="mt-2 flex flex-col gap-2">
          {settlements.map((s, idx) => {
            const key = `${s.from_user_id}-${s.to_user_id}-${idx}`;
            return (
              <li
                key={key}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white border border-ink-100 px-2.5 py-2"
              >
                <span className="text-sm text-ink-800 min-w-0 break-words">
                  <span className="font-semibold">{s.from_name}</span>
                  <span className="text-ink-400"> owes </span>
                  <span className="font-semibold">{s.to_name}</span>
                  <span className="text-ink-400"> · </span>
                  <span className="font-semibold text-terracotta-600">
                    {fmt(s.amount, s.currency || currency)}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  className="shrink-0"
                  isLoading={settling === key}
                  onClick={() => onSettle(s, key)}
                >
                  Mark Paid
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function ExpenseRow({
  expense,
  currency,
  open,
  onToggle,
  canDelete,
  onDelete,
}: {
  expense: TripExpense;
  currency: string;
  open: boolean;
  onToggle: () => void;
  canDelete: boolean;
  onDelete: () => void;
}) {
  const cat = (expense.category as TripExpenseCategory) in CATEGORY_META
    ? (expense.category as TripExpenseCategory)
    : 'other';
  const { Icon, label } = CATEGORY_META[cat];
  return (
    <li className="rounded-xl border border-ink-100 bg-white">
      <div className="flex items-start gap-2 px-3 py-2">
        <span className="mt-0.5 inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[var(--surface-soft)] shrink-0">
          <Icon size={15} className="text-ink-600" />
        </span>
        <button type="button" onClick={onToggle} className="flex-1 min-w-0 text-left">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-medium text-ink-900 break-words">{expense.title}</span>
            {expense.is_settlement && (
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-forest-50 text-forest-600">
                Settlement
              </span>
            )}
          </div>
          <div className="text-[11px] text-ink-400 break-words">
            {label} · paid by {expense.paid_by_name}
          </div>
        </button>
        <div className="flex items-center gap-1 shrink-0">
          <span className="text-sm font-semibold text-ink-900">
            {fmt(expense.amount, expense.currency || currency)}
          </span>
          {canDelete && !expense.is_settlement && (
            <button
              type="button"
              onClick={onDelete}
              aria-label="Delete expense"
              className="text-ink-300 hover:text-terracotta-600 p-1"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>
      {open && (
        <div className="px-3 pb-2.5">
          {expense.notes && (
            <p className="text-[11px] text-ink-500 mb-1.5 break-words">{expense.notes}</p>
          )}
          <ul className="flex flex-col gap-1">
            {expense.splits.map((sp) => (
              <li
                key={sp.user_id}
                className="flex items-center justify-between gap-2 text-[11px] text-ink-600"
              >
                <span className="min-w-0 truncate">{sp.user_name}</span>
                <span className="shrink-0">{fmt(sp.share_amount, expense.currency || currency)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

function ExpenseForm({
  members,
  defaultCurrency,
  currentUserId,
  tripId,
  onDone,
}: {
  members: MemberLite[];
  defaultCurrency: string;
  currentUserId?: string;
  tripId: string;
  onDone: () => void;
}) {
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(defaultCurrency);
  const [category, setCategory] = useState<TripExpenseCategory>('other');
  const [paidById, setPaidById] = useState(currentUserId || members[0]?.user_id || '');
  const [splitType, setSplitType] = useState<'equal' | 'custom'>('equal');
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(members.map((m) => m.user_id))
  );
  const [customShares, setCustomShares] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const toggleMember = (uid: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const reset = () => {
    setTitle('');
    setAmount('');
    setNotes('');
    setFormError(null);
  };

  const submit = async () => {
    setFormError(null);
    const amt = Number(amount);
    if (!title.trim()) return setFormError('Title is required');
    if (!(amt > 0)) return setFormError('Amount must be greater than zero');
    if (selected.size === 0) return setFormError('Select at least one participant');

    const payload: TripExpenseCreate = {
      title: title.trim(),
      amount: amt,
      currency,
      category,
      paid_by_id: paidById,
      split_type: splitType,
      notes: notes.trim() || null,
    };
    if (splitType === 'equal') {
      payload.participant_ids = Array.from(selected);
    } else {
      payload.splits = Array.from(selected).map((uid) => ({
        user_id: uid,
        share_amount: Number(customShares[uid] || 0),
      }));
    }

    setSubmitting(true);
    try {
      await api.addTripExpense(tripId, payload);
      reset();
      onDone();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to add expense');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mt-3 rounded-xl border border-ink-100 bg-[var(--surface-soft)] p-3">
      <div className="grid grid-cols-1 gap-2.5">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Title (e.g. Airport Cab)"
          className="w-full px-3 py-2 text-sm bg-white border border-ink-200 rounded-lg focus:ring-2 focus:ring-terracotta-500 focus:border-transparent outline-none"
        />
        <div className="flex flex-wrap gap-2">
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            placeholder="Amount"
            className="flex-1 min-w-[120px] px-3 py-2 text-sm bg-white border border-ink-200 rounded-lg focus:ring-2 focus:ring-terracotta-500 focus:border-transparent outline-none"
          />
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-ink-200 rounded-lg focus:ring-2 focus:ring-terracotta-500 outline-none"
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} {c.symbol}
              </option>
            ))}
          </select>
        </div>

        {/* Category pills */}
        <div className="flex flex-wrap gap-1.5">
          {CATEGORY_ORDER.map((cat) => {
            const { label, Icon } = CATEGORY_META[cat];
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={[
                  'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border transition-colors',
                  active
                    ? 'bg-terracotta-600 text-white border-terracotta-600'
                    : 'bg-white text-ink-600 border-ink-200 hover:border-terracotta-400',
                ].join(' ')}
              >
                <Icon size={13} /> {label}
              </button>
            );
          })}
        </div>

        {/* Paid by */}
        <label className="flex flex-col gap-1">
          <span className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">
            Paid By
          </span>
          <select
            value={paidById}
            onChange={(e) => setPaidById(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-ink-200 rounded-lg focus:ring-2 focus:ring-terracotta-500 outline-none"
          >
            {members.map((m) => (
              <option key={m.user_id} value={m.user_id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>

        {/* Split between */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">
              Split Between
            </span>
            <div className="inline-flex rounded-lg border border-ink-200 overflow-hidden">
              {(['equal', 'custom'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setSplitType(t)}
                  className={[
                    'px-2.5 py-1 text-xs capitalize',
                    splitType === t ? 'bg-forest-600 text-white' : 'bg-white text-ink-600',
                  ].join(' ')}
                >
                  {t === 'equal' ? 'Equal' : 'Custom'}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1">
            {members.map((m) => {
              const active = selected.has(m.user_id);
              return (
                <div key={m.user_id} className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 flex-1 min-w-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={() => toggleMember(m.user_id)}
                      className="accent-terracotta-600"
                    />
                    <span className="text-sm text-ink-700 truncate">{m.name}</span>
                  </label>
                  {splitType === 'custom' && active && (
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={customShares[m.user_id] ?? ''}
                      onChange={(e) =>
                        setCustomShares((prev) => ({ ...prev, [m.user_id]: e.target.value }))
                      }
                      placeholder="0.00"
                      className="w-24 px-2 py-1 text-sm bg-white border border-ink-200 rounded-md focus:ring-2 focus:ring-terracotta-500 outline-none"
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Notes (optional)"
          className="w-full px-3 py-2 text-sm bg-white border border-ink-200 rounded-lg focus:ring-2 focus:ring-terracotta-500 focus:border-transparent outline-none"
        />

        {formError && <div className="text-xs text-terracotta-600 break-words">{formError}</div>}

        <div className="flex items-center justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={reset} disabled={submitting}>
            Clear
          </Button>
          <Button size="sm" variant="secondary" isLoading={submitting} onClick={submit}>
            <Check size={16} /> Save Expense
          </Button>
        </div>
      </div>
    </div>
  );
}

/* --------------------------- settle helper -------------------------------- */

function handleSettle(
  setSettling: (v: string | null) => void,
  tripId: string,
  currency: string,
  load: () => Promise<void>
) {
  return async (s: SettlementSuggestion, key: string) => {
    setSettling(key);
    try {
      await api.recordTripSettlement(tripId, {
        from_user_id: s.from_user_id,
        to_user_id: s.to_user_id,
        amount: s.amount,
        currency: s.currency || currency,
      });
      await load();
    } catch {
      // surfaced via the summary reload / error banner on next load
    } finally {
      setSettling(null);
    }
  };
}