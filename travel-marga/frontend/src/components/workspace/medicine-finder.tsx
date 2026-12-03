'use client';

import React, { useState } from 'react';
import type { LocalMedicine } from '@/types/trip-extensions';
import { MOCK_LOCAL_MEDICINES } from '@/lib/mock-data';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Search, Phone, MapPin, Copy, X } from 'lucide-react';

interface MedicineFinderProps {
  onClose?: () => void;
}

export function MedicineFinder({ onClose }: MedicineFinderProps) {
  const [query, setQuery] = useState('');
  const [showCard, setShowCard] = useState<LocalMedicine | null>(null);

  const results = query
    ? MOCK_LOCAL_MEDICINES.filter(
        (m) =>
          m.genericName.toLowerCase().includes(query.toLowerCase()) ||
          m.localBrandName.toLowerCase().includes(query.toLowerCase()) ||
          m.purpose.toLowerCase().includes(query.toLowerCase())
      )
    : MOCK_LOCAL_MEDICINES;

  if (showCard) {
    return (
      <Card className="fixed inset-0 z-50 bg-white overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-ink-200 bg-white flex items-center justify-between">
          <h2 className="font-editorial text-lg font-semibold text-ink-900">Show pharmacist</h2>
          <button onClick={() => setShowCard(null)} className="text-ink-400 hover:text-ink-700">
            <X size={20} />
          </button>
        </div>
        <div className="flex-1 p-6 flex items-center justify-center">
          <div className="w-full max-w-md">
            <div className="rounded-xl border border-terracotta-200 bg-terracotta-50 p-4 shadow-card">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] uppercase tracking-wider text-terracotta-600 font-bold">
                  Localized flashcard
                </span>
                <span className="text-xs text-terracotta-500 font-mono">Show at pharmacy</span>
              </div>
              <div className="text-3xl font-mono text-terracotta-800 mb-2">
                {showCard.foreignScript}
              </div>
              <p className="text-sm font-semibold text-ink-900 mb-1">{showCard.localBrandName}</p>
              <p className="text-sm text-ink-600 mb-3">{showCard.genericName} · {showCard.purpose}</p>
              <p className="text-xs text-terracotta-700">
                {showCard.prescriptionRequired ? 'Prescription required' : 'Over the counter'}
              </p>
              <p className="text-[10px] text-terracotta-500 mt-3">
                "I need this medication: {showCard.foreignScript}"
              </p>
            </div>
            <Button size="sm" variant="outline" className="w-full mt-3" onClick={() => setShowCard(null)}>
              <Copy size={14} className="mr-1.5" /> Copy text
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      <div className="px-4 py-3 border-b border-ink-200 bg-white flex items-center justify-between">
        <div className="inline-flex items-center gap-2">
          <MapPin size={15} className="text-terracotta-500" />
          <h2 className="font-editorial text-lg font-semibold text-ink-900">Medicine finder</h2>
        </div>
        {onClose && (
          <button onClick={onClose} className="text-ink-400 hover:text-ink-700 p-1">
            <X size={18} />
          </button>
        )}
      </div>

      <div className="p-4 space-y-3">
        <div className="relative">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search medicine (e.g. Tylenol, Advil)"
            className="w-full border border-ink-200 rounded-md bg-white pl-8 pr-2.5 py-1.5 text-sm focus:ring-2 focus:ring-forest-500"
          />
        </div>

        <div className="divide-y divide-ink-100">
          {results.map((m) => (
            <div key={m.genericName} className="px-3 py-2 hover:bg-sand-100 cursor-pointer rounded-xl transition-colors" onClick={() => setShowCard(m)}>
              <div className="flex items-center justify-between">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink-900">{m.localBrandName}</p>
                  <p className="text-[11px] text-ink-500 font-mono">{m.foreignScript}</p>
                </div>
                <span className={`text-xs font-medium ${m.prescriptionRequired ? 'text-terracotta-600' : 'text-forest-600'}`}>
                  {m.prescriptionRequired ? 'Rx' : 'OTC'}
                </span>
              </div>
              <p className="text-xs text-ink-600 mt-0.5">{m.purpose}</p>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-ink-100">
          <span className="text-xs text-ink-400">{results.length} matches</span>
          <Button size="sm" variant="terracotta" className="h-8">
            <Phone size={14} className="mr-1.5" /> Call pharmacy
          </Button>
        </div>
      </div>
    </Card>
  );
}




