'use client';

import React, { useState } from 'react';
import type { TippingRule } from '@/types/trip-extensions';
import { MOCK_TIPPING_RULES } from '@/lib/mock-data';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { CreditCard, Banknote, Percent, MapPin, Users, Loader2 } from 'lucide-react';

interface TippingCalculatorProps {
  defaultCountry?: string;
}

const CURRENCY_SYMBOL: Record<string, string> = { JPY: '¥', USD: '$', EUR: '€', INR: '₹' };

export function TippingCalculator({ defaultCountry }: TippingCalculatorProps) {
  const [country, setCountry] = useState(defaultCountry ?? 'Japan');
  const [bill, setBill] = useState('');
  const [tipPercent, setTipPercent] = useState(0);
  const [people, setPeople] = useState(1);

  const rule = MOCK_TIPPING_RULES.find((r) => r.country === country) ?? MOCK_TIPPING_RULES[0];
  const symbol = CURRENCY_SYMBOL[rule.currency] ?? '$';

  const billNum = Number(bill) || 0;
  const tipAmount = (billNum * tipPercent) / 100;
  const total = billNum + tipAmount;
  const perPerson = total / Math.max(people, 1);

  const chips = [0, 5, 10, 15];
  const roundUpTip = Math.ceil(billNum) - billNum;

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-ink-200 bg-white">
        <div className="inline-flex items-center gap-2">
          <CreditCard size={16} className="text-terracotta-500" />
          <h2 className="font-editorial text-lg font-semibold text-ink-900">Tipping & Etiquette</h2>
        </div>
        <div className="flex items-center gap-1">
          <span className="text-[11px] font-semibold text-ink-500 uppercase tracking-wider">{rule.country}</span>
          <Badge variant="neutral" size="sm">
            {symbol}
          </Badge>
        </div>
      </div>

      <div className="p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-2">
            <label className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">Bill amount</label>
            <div className="relative">
              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-400 text-sm">{symbol}</span>
              <input
                type="number"
                value={bill}
                onChange={(e) => setBill(e.target.value)}
                placeholder="0"
                className="w-full border border-ink-200 rounded-md bg-white pl-7 pr-2.5 py-1.5 text-sm focus:ring-2 focus:ring-forest-500"
              />
            </div>
          </div>
          <div className="space-y-2">
            <label className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">People</label>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => setPeople(Math.max(1, people - 1))} className="w-8 h-8 p-0">
                −
              </Button>
              <span className="w-8 text-center text-sm font-medium text-ink-900">{people}</span>
              <Button size="sm" variant="outline" onClick={() => setPeople(people + 1)} className="w-8 h-8 p-0">
                +
              </Button>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">Tip percentage</label>
          <div className="flex flex-wrap gap-2">
            {chips.map((p) => (
              <button
                key={p}
                onClick={() => setTipPercent(p)}
                className={`px-3 py-1.5 rounded-md text-sm font-medium border transition-colors ${
                  tipPercent === p
                    ? 'bg-terracotta-500 text-white border-terracotta-500'
                    : 'bg-white border-ink-200 text-ink-700 hover:bg-sand-100'
                }`}
              >
                {p}%
              </button>
            ))}
            <button
              onClick={() => setTipPercent(roundUpTip > 0 ? Math.round((roundUpTip / Math.max(billNum, 1)) * 100) : 0)}
              className="px-3 py-1.5 rounded-md text-sm font-medium border border-ink-200 text-ink-700 bg-white hover:bg-sand-100 transition-colors"
            >
              Round up
            </button>
          </div>
        </div>

        {/* Totals */}
        <div className="grid grid-cols-3 gap-3 border border-ink-200 rounded-xl bg-white p-3">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">Tip</p>
            <p className="text-sm font-semibold tabular-nums text-ink-900">{symbol}{tipAmount.toFixed(2)}</p>
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">Total</p>
            <p className="text-sm font-semibold tabular-nums text-terracotta-700">{symbol}{total.toFixed(2)}</p>
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">Per person</p>
            <p className="text-sm font-semibold tabular-nums text-ink-800">{symbol}{perPerson.toFixed(2)}</p>
          </div>
        </div>

        {/* Cultural etiquette card */}
        <div className="rounded-xl border border-terracotta-200 bg-terracotta-50 p-3">
          <div className="flex items-center gap-2 mb-2">
            <MapPin size={14} className="text-terracotta-600" />
            <h3 className="text-sm font-bold text-terracotta-800">Local etiquette — {rule.country}</h3>
          </div>
          <ul className="text-sm text-terracotta-700 space-y-1 list-disc pl-5">
            {rule.etiquetteNotes.map((note, i) => (
              <li key={i}>{note}</li>
            ))}
          </ul>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-ink-100">
          <span className="text-xs text-ink-400">Defaults to trip destination</span>
          <Button size="sm" variant="outline" className="h-8">
            <Banknote size={14} className="mr-1.5" /> Split bill
          </Button>
        </div>
      </div>
    </Card>
  );
}





