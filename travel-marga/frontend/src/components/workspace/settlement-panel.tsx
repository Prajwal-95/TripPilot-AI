'use client';

import React, { useCallback, useMemo, useState } from 'react';
import type { SettlementResult, Expense, Member } from '@/types/api';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Avatar } from '../ui/avatar';
import { Wallet, ArrowRight, Copy, Check, ReceiptText } from 'lucide-react';
import { formatINR, formatShortDate } from '@/lib/category-styles';
import { convertCurrency } from '@/lib/services/currency-service';

interface SettlementPanelProps {
  settlement: SettlementResult | null;
  expenses: Expense[];
  members: Member[];
}

const CURRENCY_OPTIONS: { code: string; label: string; symbol: string }[] = [
  { code: 'INR', label: 'Indian Rupee', symbol: '₹' },
  { code: 'USD', label: 'US Dollar', symbol: '$' },
  { code: 'EUR', label: 'Euro', symbol: '€' },
  { code: 'GBP', label: 'British Pound', symbol: '£' },
  { code: 'JPY', label: 'Japanese Yen', symbol: '¥' },
];

const nameOf = (members: Member[] | undefined, userId: string): string =>
  (members ?? []).find((m) => m.user_id === userId)?.user?.display_name ??
  (userId.replace(/^u_/i, '').slice(0, 12) || 'Member');

export const SettlementPanel: React.FC<SettlementPanelProps> = ({
  settlement,
  expenses = [],
  members = [],
}) => {
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [targetCurrency, setTargetCurrency] = useState<string>('INR');

  const balances = settlement?.net_balances
    ? Object.entries(settlement.net_balances)
        .map(([userId, amt]) => ({ userId, amt: typeof amt === 'number' ? amt : Number(amt) || 0 }))
        .filter((b) => b.amt !== 0)
        .sort((a, b) => b.amt - a.amt)
    : [];

  const transfers = settlement?.transfers ?? [];
  const totalSpent = (expenses ?? []).reduce((sum, e) => sum + e.amount_minor, 0);

  // Converted total spent using the live FX service (falls back to static rates offline)
  const convertedTotal = useMemo(() => {
    if (targetCurrency === 'INR') return totalSpent / 100; // amount_minor -> major units
    return convertCurrency(totalSpent / 100, 'INR', targetCurrency);
  }, [totalSpent, targetCurrency]);

  const copyUpi = (text: string, idx: number) => {
    const done = () => {
      setCopiedIdx(idx);
      window.setTimeout(() => setCopiedIdx(null), 1800);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(done);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      done();
    }
  };

  const formatAmount = (amtMinor: number): string => formatINR(amtMinor);

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-ink-200 bg-white">
        <div className="inline-flex items-center gap-2">
          <Wallet size={16} className="text-terracotta-500" />
          <h2 className="font-editorial text-lg font-semibold text-ink-900">Finances</h2>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="neutral" size="sm">
            {(expenses ?? []).length} expenses
          </Badge>
          <select
            value={targetCurrency}
            onChange={(e) => setTargetCurrency(e.target.value)}
            className="border border-ink-200 rounded-md bg-white px-2 py-1 text-xs focus:ring-2 focus:ring-forest-500 outline-none"
          >
            {CURRENCY_OPTIONS.map((c) => (
              <option key={c.code} value={c.code}>
                {c.symbol} {c.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* Total spent row with live currency conversion */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex-1">
            <p className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">Total spent</p>
            <div className="flex items-baseline gap-1">
              <span className="text-xl font-bold text-ink-900 tabular-nums">
                {formatAmount(totalSpent)}
              </span>
              {targetCurrency !== 'INR' && (
                <span className="text-sm text-ink-500 font-medium">
                  ≈ {CURRENCY_OPTIONS.find((c) => c.code === targetCurrency)?.symbol ?? ''}
                  {convertedTotal.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </span>
              )}
            </div>
          </div>
        </div>

        {balances.length > 0 ? (
          <div className="space-y-2">
            <p className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">Net balances</p>
            {balances.map((b) => {
              const positive = b.amt > 0;
              return (
                <div
                  key={b.userId}
                  className={`flex items-center justify-between rounded-md border px-3 py-2 ${
                    positive
                      ? 'border-forest-100 bg-forest-50/60'
                      : 'border-terracotta-200/60 bg-terracotta-50/40'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Avatar name={nameOf(members, b.userId)} size="sm" />
                    <span className="text-sm font-medium text-ink-800 truncate">
                      {nameOf(members, b.userId)}
                    </span>
                  </div>
                  <span
                    className={`text-sm font-semibold tabular-nums ${
                      positive ? 'text-forest-600' : 'text-terracotta-700'
                    }`}
                  >
                    {positive ? '+' : '−'}
                    {formatAmount(Math.abs(b.amt))}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-ink-500 text-center py-3">
            {(expenses ?? []).length === 0
              ? 'No expenses yet — add one to start tracking.'
              : settlement
                ? 'All settled up 🎉'
                : 'No balance data available.'}
          </p>
        )}
        {transfers.length > 0 && (
          <div className="space-y-2">
            <p className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">Settle up</p>
            {transfers.map((t, idx) => {
              const upiText = t.creditor_upi_id ?? '';
              return (
                <div
                  key={`${t.from_user_id}-${t.to_user_id}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-md border border-ink-200 bg-white px-3 py-2"
                >
                  <div className="flex items-center gap-2 text-sm text-ink-700 min-w-0">
                    <span className="truncate font-medium">{nameOf(members, t.from_user_id)}</span>
                    <ArrowRight size={13} className="text-ink-400 shrink-0" />
                    <span className="truncate font-medium">{nameOf(members, t.to_user_id)}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-sm font-semibold tabular-nums text-ink-900">
                      {formatAmount(t.amount_minor)}
                    </span>
                    {upiText && (
                      <button
                        onClick={() => copyUpi(upiText, idx)}
                        title={`Copy UPI ID: ${upiText}`}
                        className="p-1.5 rounded-md border border-ink-200 text-ink-500 hover:bg-sand-100 hover:text-ink-800 transition-colors"
                      >
                        {copiedIdx === idx ? (
                          <Check size={13} className="text-forest-600" />
                        ) : (
                          <Copy size={13} />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {(expenses ?? []).length > 0 && (
          <div className="space-y-2">
            <p className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">Recent expenses</p>
            <div className="divide-y divide-ink-100 border border-ink-200 rounded-md bg-white">
              {expenses.slice(0, 5).map((e) => (
                <div key={e.id} className="flex items-center gap-2.5 px-3 py-2">
                  <ReceiptText size={14} className="text-ink-400 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium text-ink-800 truncate">{e.description}</p>
                    <p className="text-[11px] text-ink-400">
                      {nameOf(members, e.paid_by_user_id)} · {formatShortDate(e.spent_on)}
                    </p>
                  </div>
                  <span className="text-[13px] font-semibold tabular-nums text-ink-900 shrink-0">
                    {formatAmount(e.amount_minor)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
};




