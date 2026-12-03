'use client';

import React, { useState } from 'react';
import type { TaxRefundClaim } from '@/types/trip-extensions';
import { MOCK_TAX_REFUND_CLAIM } from '@/lib/mock-data';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { ReceiptText, Stamp, MapPin, AlertCircle, CheckCheck, Loader2 } from 'lucide-react';

interface TaxRefundTrackerProps {
  claim?: TaxRefundClaim;
}

const formatEUR = (amt: number): string => `€${amt.toFixed(2)}`;

export function TaxRefundTracker({ claim = MOCK_TAX_REFUND_CLAIM }: TaxRefundTrackerProps) {
  const [adding, setAdding] = useState(false);
  const [newStore, setNewStore] = useState('');
  const [newAmount, setNewAmount] = useState('');

  const pct = Math.min(claim.totalReceipts / Math.max(claim.minSpendThreshold, 1), 1);
  const gap = Math.max(claim.minSpendThreshold - claim.totalReceipts, 0);

  const handleAddReceipt = (e: React.FormEvent) => {
    e.preventDefault();
    setAdding(false);
  };

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-ink-200 bg-white">
        <div className="inline-flex items-center gap-2">
          <ReceiptText size={16} className="text-terracotta-500" />
          <h2 className="font-editorial text-lg font-semibold text-ink-900">VAT Refund Tracker</h2>
        </div>
        <Badge
          variant={claim.eligible ? 'forest' : 'neutral'}
          size="sm"
        >
          {claim.eligible ? 'Eligible' : 'Collecting receipts'}
        </Badge>
      </div>

      <div className="p-4 space-y-4">
        {/* Progress bar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-ink-800">VAT refund progress</span>
            <span className="text-sm font-semibold text-ink-900">
              {formatEUR(claim.totalReceipts)} / {formatEUR(claim.minSpendThreshold)}
            </span>
          </div>
          <div className="w-full bg-ink-100 rounded-full h-3">
            <div
              className={`h-3 rounded-full transition-all duration-500 ${
                claim.eligible ? 'bg-forest-500' : 'bg-terracotta-500'
              }`}
              style={{ width: `${pct * 100}%` }}
            />
          </div>
          <p className="text-xs text-ink-500">
            {claim.eligible
              ? `You qualify for up to ${formatEUR(claim.estimatedRefund)} back at ${claim.vatRatePercent}% VAT.`
              : `Spend ${formatEUR(gap)} more to reach the ${formatEUR(claim.minSpendThreshold)} threshold.`}
          </p>
        </div>

        {/* Receipt checklist */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">Receipt checklist</p>
            {adding ? (
              <Button size="sm" variant="ghost" onClick={() => setAdding(false)}>
                Cancel
              </Button>
            ) : (
              <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
                <Stamp size={14} className="mr-1" /> Add receipt
              </Button>
            )}
          </div>
          <div className="space-y-1">
            {claim.receipts.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-2 rounded-md border border-ink-200 bg-white px-3 py-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Badge variant="neutral" size="sm">
                    {r.stamped ? 'Stamped' : 'Pending'}
                  </Badge>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink-800 truncate">{r.store}</p>
                    <p className="text-[11px] text-ink-400">{formatEUR(r.amount)}</p>
                  </div>
                </div>
                <span className={`text-xs font-mono font-semibold ${r.stamped ? 'text-forest-600' : 'text-terracotta-600'}`}>
                  {r.stamped ? '✓ Validated' : 'Needs customs stamp'}
                </span>
              </div>
            ))}
            {adding && (
              <form onSubmit={handleAddReceipt} className="space-y-2 pt-2 border-t border-ink-100">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    value={newStore}
                    onChange={(e) => setNewStore(e.target.value)}
                    placeholder="Store name"
                    className="border border-ink-200 rounded-md bg-white px-2.5 py-1.5 text-sm focus:ring-2 focus:ring-forest-500"
                  />
                  <input
                    value={newAmount}
                    onChange={(e) => setNewAmount(e.target.value)}
                    placeholder="€0.00"
                    className="border border-ink-200 rounded-md bg-white px-2.5 py-1.5 text-sm focus:ring-2 focus:ring-forest-500"
                  />
                </div>
                <Button size="sm" variant="terracotta" disabled={!newStore || !newAmount} className="w-full">
                  Save receipt
                </Button>
              </form>
            )}
          </div>
        </div>

        {/* Airport customs guide */}
        <div className="rounded-xl border border-forest-100 bg-forest-50 p-3">
          <div className="flex items-center gap-2 mb-2">
            <MapPin size={14} className="text-forest-600" />
            <h3 className="text-sm font-bold text-forest-600">Airport customs guide</h3>
          </div>
          <ol className="text-sm text-forest-600 space-y-1 list-decimal pl-5">
            <li>Present original receipts and passport at the VAT refund desk before baggage drop.</li>
            <li>Request a customs stamp on each tax-free form.</li>
            <li>Keep stamped forms until you pass through security.</li>
            <li>Submit stamped forms at the refund counter or mail them within 3 months.</li>
          </ol>
          <p className="text-[11px] text-forest-500 mt-2">
            Minimum spend {formatEUR(claim.minSpendThreshold)} · refund rate ~{claim.vatRatePercent}% · estimated {formatEUR(claim.estimatedRefund)}
          </p>
        </div>
      </div>
    </Card>
  );
}





