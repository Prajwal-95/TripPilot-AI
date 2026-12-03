'use client';

import React from 'react';
import type { TransitComparison } from '@/types/trip-extensions';
import { MOCK_TRANSIT_COMPARISONS } from '@/lib/mock-data';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Train, BusFront, MapPin, RefreshCw, ChevronRight } from 'lucide-react';

interface TransitOptimizerProps {
  city?: string;
}

const formatINR = (amt: number): string => `₹${Math.round(amt)}`;
const formatUSD = (amt: number): string => `$${amt.toFixed(2)}`;

export function TransitOptimizer({ city = 'Mumbai' }: TransitOptimizerProps) {
  const comparison = MOCK_TRANSIT_COMPARISONS.find((c) => c.city === city) ?? MOCK_TRANSIT_COMPARISONS[0];
  const symbol = city === 'Mumbai' ? formatINR : formatUSD;

  const singleTotal = comparison.singleTicketCost * comparison.plannedRidesCount;
  const dayPassTotal = comparison.dayPassCost;
  const savings = comparison.recommendedOption === 'day_pass' ? singleTotal - dayPassTotal : dayPassTotal - singleTotal;

  return (
    <Card className="overflow-hidden">
      <div className="px-4 py-3 border-b border-ink-200 bg-white flex items-center justify-between">
        <div className="inline-flex items-center gap-2">
          <Train size={15} className="text-terracotta-500" />
          <h2 className="font-editorial text-lg font-semibold text-ink-900">Transit optimizer</h2>
        </div>
        <Badge variant="neutral" size="sm">{comparison.city}</Badge>
      </div>

      <div className="p-4 space-y-3">
        <p className="text-sm text-ink-600">
          Planned rides today: <span className="font-semibold text-ink-900">{comparison.plannedRidesCount}</span>
        </p>

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-ink-200 bg-white p-3">
            <p className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">Single tickets</p>
            <div className="flex items-baseline gap-1 mt-1">
              <span className="text-xl font-bold text-ink-900">{symbol(singleTotal)}</span>
              <span className="text-xs text-ink-500 ml-1">{comparison.plannedRidesCount} rides</span>
            </div>
            <p className="text-[11px] text-ink-400 mt-1">{symbol(comparison.singleTicketCost)} each</p>
          </div>
          <div className="rounded-xl border border-ink-200 bg-white p-3">
            <p className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">24h unlimited pass</p>
            <div className="flex items-baseline gap-1 mt-1">
              <span className="text-xl font-bold text-ink-900">{symbol(dayPassTotal)}</span>
              <span className="text-xs text-ink-500 ml-1">all day</span>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-terracotta-200 bg-terracotta-50 p-3 flex items-center gap-3">
          <RefreshCw size={16} className="text-terracotta-600" />
          <div className="flex-1">
            <p className="text-sm font-semibold text-terracotta-800">
              {comparison.recommendedOption === 'day_pass' ? 'Buy 24h pass' : 'Buy single tickets'}
            </p>
            <p className="text-xs text-terracotta-600">
              Recommended: {comparison.recommendedOption === 'day_pass' ? 'Unlimited rides' : 'Pay per ride'}
            </p>
          </div>
          <span className="font-bold text-terracotta-700">Saves {symbol(savings)}</span>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-ink-100">
          <span className="text-xs text-ink-400">Compare single vs. pass</span>
          <Button size="sm" variant="outline" className="h-8">
            <ChevronRight size={14} className="mr-1" /> View routes
          </Button>
        </div>
      </div>
    </Card>
  );
}


