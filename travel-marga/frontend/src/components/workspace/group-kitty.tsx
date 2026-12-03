'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { GroupKitty } from '@/types/trip-extensions';
import { MOCK_GROUP_KITTY } from '@/lib/mock-data';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Wallet, Plus, Check, X, ArrowRight, Trash2 } from 'lucide-react';
import { convertCurrency } from '@/lib/services/currency-service';

interface GroupKittyProps {
  kitty?: GroupKitty;
  onClose?: () => void;
}

const CURRENCY_OPTIONS: { code: string; label: string; symbol: string }[] = [
  { code: 'INR', label: 'Indian Rupee', symbol: '₹' },
  { code: 'USD', label: 'US Dollar', symbol: '$' },
  { code: 'EUR', label: 'Euro', symbol: '€' },
  { code: 'GBP', label: 'British Pound', symbol: '£' },
  { code: 'JPY', label: 'Japanese Yen', symbol: '¥' },
];

const formatINR = (amt: number): string => `₹${Math.round(amt).toLocaleString()}`;

const nameOf = (userId: string): string => {
  const match = MOCK_GROUP_KITTY.contributions.find((c) => c.userId === userId);
  return match ? match.name : userId.replace(/^u_/i, '').slice(0, 12);
};

export function GroupKitty({ kitty = MOCK_GROUP_KITTY, onClose }: GroupKittyProps) {
  const [editing, setEditing] = useState<{ id: string; title: string; amount: string } | null>(null);
  const [newTxn, setNewTxn] = useState<{ title: string; amount: string; paidBy: string; category: string }>({
    title: '',
    amount: '',
    paidBy: kitty.contributions[0]?.userId ?? '',
    category: 'food',
  });
  const [targetCurrency, setTargetCurrency] = useState<string>('INR');
  const [convertedTotalFunded, setConvertedTotalFunded] = useState<number>(kitty.totalFunded / 100);
  const [convertedBalance, setConvertedBalance] = useState<number>(kitty.balance / 100);

  const handleMarkPaid = (userId: string) => {
    setEditing(null);
  };

  const handleDeleteTxn = (id: string) => {
    setEditing(null);
  };

  const handleLogSpend = (e: React.FormEvent) => {
    e.preventDefault();
    setEditing(null);
  };

  const perPersonRemaining = kitty.balance / Math.max(kitty.contributions.length, 1);

  // Live currency conversions via the FX service (falls back to static rates offline)
  useEffect(() => {
    (async () => {
      if (targetCurrency === 'INR') {
        setConvertedTotalFunded(kitty.totalFunded / 100);
        setConvertedBalance(kitty.balance / 100);
        return;
      }
      const [total, balance] = await Promise.all([
        convertCurrency(kitty.totalFunded / 100, 'INR', targetCurrency),
        convertCurrency(kitty.balance / 100, 'INR', targetCurrency),
      ]);
      setConvertedTotalFunded(total);
      setConvertedBalance(balance);
    })();
  }, [kitty.totalFunded, kitty.balance, targetCurrency]);

  const symbol = CURRENCY_OPTIONS.find((c) => c.code === targetCurrency)?.symbol ?? '₹';
  const fmt = (val: number) => val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-ink-200 bg-white">
        <div className="inline-flex items-center gap-2">
          <Wallet size={16} className="text-terracotta-500" />
          <h2 className="font-editorial text-lg font-semibold text-ink-900">Group Kitty</h2>
        </div>
        <div className="flex items-center gap-2">
          {onClose && (
            <button onClick={onClose} className="text-ink-400 hover:text-ink-700 p-1">
              <X size={18} />
            </button>
          )}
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
        {/* Pool summary with live currency conversion */}
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-ink-200 bg-white p-3">
            <p className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">Total pool</p>
            <div className="flex items-baseline gap-1 mt-1">
              <span className="text-2xl font-bold text-ink-900 tabular-nums">{formatINR(kitty.totalFunded)}</span>
              {targetCurrency !== 'INR' && (
                <span className="text-sm text-ink-500 font-medium block mt-0.5">
                  ≈ {symbol} {fmt(convertedTotalFunded)}
                </span>
              )}
              <span className="text-sm text-ink-500 font-medium">
                of ₹{(kitty.targetPerPerson * kitty.contributions.length) / 100}
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-ink-200 bg-white p-3">
            <p className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">Current balance</p>
            <div className="flex items-baseline gap-1 mt-1">
              <span className={`text-2xl font-bold ${kitty.balance >= 0 ? 'text-terracotta-700' : 'text-terracotta-600'} tabular-nums`}>
                {formatINR(kitty.balance)}
              </span>
              {targetCurrency !== 'INR' && (
                <span className="text-sm text-ink-500 font-medium block mt-0.5">
                  ≈ {symbol} {fmt(convertedBalance)}
                </span>
              )}
              <span className="text-sm text-ink-500 font-medium">{kitty.balance >= 0 ? '+' : '−'} available</span>
            </div>
          </div>
        </div>

        {/* Member contribution tracker */}
        <div className="space-y-2">
          <p className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">Member contributions</p>
          <div className="space-y-2">
            {kitty.contributions.map((c) => {
              const owed = Math.max(kitty.targetPerPerson - c.amount, 0);
              return (
                <div key={c.userId} className="flex items-center justify-between gap-3 rounded-md border border-ink-200 bg-white px-3 py-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Avatar name={c.name} size="sm" />
                    <span className="text-sm font-medium text-ink-800 truncate">{c.name}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-sm font-semibold tabular-nums ${c.paid ? 'text-forest-600' : 'text-terracotta-700'}`}>
                      {c.paid ? '✓ Paid' : `Owes ${formatINR(owed)}`}
                    </span>
                    {!c.paid && (
                      <Button size="sm" variant="outline" onClick={() => handleMarkPaid(c.userId)} className="h-7 px-2">
                        Mark Paid
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Log shared spend */}
        <div className="border border-ink-200 rounded-xl bg-white p-3">
          <p className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold mb-2">Log shared spend</p>
          <form onSubmit={handleLogSpend} className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
            <input
              value={newTxn.title}
              onChange={(e) => setNewTxn({ ...newTxn, title: e.target.value })}
              placeholder="What was bought?"
              className="border border-ink-200 rounded-md bg-white px-2.5 py-1.5 text-sm focus:ring-2 focus:ring-forest-500"
            />
            <input
              value={newTxn.amount}
              onChange={(e) => setNewTxn({ ...newTxn, amount: e.target.value })}
              placeholder="₹0"
              className="border border-ink-200 rounded-md bg-white px-2.5 py-1.5 text-sm focus:ring-2 focus:ring-forest-500"
            />
            <select
              value={newTxn.paidBy}
              onChange={(e) => setNewTxn({ ...newTxn, paidBy: e.target.value })}
              className="border border-ink-200 rounded-md bg-white px-2.5 py-1.5 text-sm focus:ring-2 focus:ring-forest-500"
            >
              {kitty.contributions.map((c) => (
                <option key={c.userId} value={c.userId}>
                  {c.name}
                </option>
              ))}
            </select>
            <Button size="sm" variant="terracotta" disabled={!newTxn.title || !newTxn.amount} onClick={handleLogSpend}>
              <Plus size={14} /> Log
            </Button>
          </form>
        </div>

        {/* End-of-trip refund calculator */}
        <div className="rounded-xl border border-forest-100 bg-forest-50 p-3">
          <p className="text-[11px] uppercase tracking-wider text-forest-600 font-semibold mb-2">End-of-trip refund</p>
          <div className="flex items-baseline gap-1">
            <span className="text-xl font-bold text-ink-900">{formatINR(kitty.balance)}</span>
            <span className="text-sm text-ink-500 font-medium">remaining in pool</span>
          </div>
          <p className="text-sm text-ink-600 mt-1">
            Split equally among {kitty.contributions.length} contributors →{' '}
            <span className="font-semibold text-ink-900">{formatINR(perPersonRemaining)} each</span>
          </p>
        </div>

        {/* Transactions list */}
        <div className="space-y-2">
          <p className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">Recent spends</p>
          <div className="divide-y divide-ink-100">
            {kitty.transactions.map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-2 px-2 py-2 hover:bg-sand-100 rounded transition-colors">
                <div className="flex items-center gap-2 min-w-0">
                  <Avatar name={nameOf(t.paidBy)} size="sm" />
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-ink-800 truncate">{t.title}</p>
                    <p className="text-[11px] text-ink-400">{t.category} · {t.date}</p>
                  </div>
                </div>
                <div className="flex items-end gap-1 shrink-0">
                  <span className="text-sm font-semibold text-ink-900">−{formatINR(t.amount)}</span>
                  <button
                    onClick={() => handleDeleteTxn(t.id)}
                    className="p-1 text-ink-400 hover:text-terracotta-500"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Card>
  );
}




