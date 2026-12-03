'use client';

import type { CarbonFootprint } from '@/types/features';
import { MOCK_CARBON_FOOTPRINT } from '@/lib/mock-data';

interface EcoFootprintProps {
  tripId: string;
  className?: string;
}

export function EcoFootprint({ tripId, className }: EcoFootprintProps) {
  const footprint = MOCK_CARBON_FOOTPRINT;

  return (
    <div className={`rounded-xl border border-ink-200 p-5 shadow-sm bg-white ${className ?? ''}`}>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-bold text-ink-900 flex items-center gap-2">
          <Leaf size={16} className="text-forest-500" /> Carbon Footprint
        </h2>
        <span className="text-xs font-bold text-forest-600 bg-forest-50 px-2 py-0.5 rounded">
          {footprint.totalKgCO2} kg CO₂
        </span>
      </div>

      <div className="space-y-3 text-sm">
        <div className="flex justify-between text-ink-600">
          <span>Flight emissions</span>
          <span className="font-medium text-ink-900">{footprint.flightKgCO2} kg</span>
        </div>
        <div className="flex justify-between text-ink-600">
          <span>Ground transport</span>
          <span className="font-medium text-ink-900">{footprint.groundKgCO2} kg</span>
        </div>
        <div className="flex justify-between text-ink-600">
          <span>Saved vs. car travel</span>
          <span className="font-medium text-forest-600">+{footprint.savingsVsCarKgCO2} kg</span>
        </div>

        <div className="mt-3 pt-3 border-t border-ink-100">
          <p className="text-xs text-ink-500 mb-2">Offset your impact</p>
          <button
            className="text-xs text-forest-600 hover:underline flex items-center gap-1"
          >
            <Share2 size={12} /> {footprint.offsetTreesCount} trees to plant
          </button>
        </div>
      </div>
    </div>
  );
}

import { Leaf, Share2 } from 'lucide-react';


