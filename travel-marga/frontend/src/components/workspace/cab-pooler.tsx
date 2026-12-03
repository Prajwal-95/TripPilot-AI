'use client';

import type { CabPoolGroup } from '@/types/features';
import { MOCK_CAB_POOLS } from '@/lib/mock-data';

interface CabPoolerProps {
  tripId: string;
  members: { id: string; label: string }[];
  open: boolean;
  onClose: () => void;
}

export function CabPooler({ tripId, members, open, onClose }: CabPoolerProps) {
  const [cabA, setCabA] = useState<string[]>([]);
  const [cabB, setCabB] = useState<string[]>([]);
  const [fareA, setFareA] = useState('');
  const [fareB, setFareB] = useState('');

  const calculateSplits = () => {
    const a = parseFloat(fareA) || 0;
    const b = parseFloat(fareB) || 0;
    const perPersonA = cabA.length > 0 ? a / cabA.length : 0;
    const perPersonB = cabB.length > 0 ? b / cabB.length : 0;
    return { perPersonA, perPersonB, totalA: a, totalB: b };
  };

  const { perPersonA, perPersonB } = calculateSplits();

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Cab Pooling"
      onClick={onClose}
    >
      <div className="fixed inset-0 bg-ink-900/60 backdrop-blur-sm" onClick={(e) => e.stopPropagation()} />
      <div className="bg-white rounded-xl border border-ink-200 p-6 shadow-card w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-ink-900 flex items-center gap-2">
            <Car size={20} className="text-terracotta-500" /> Cab Pooling & Split
          </h2>
          <button onClick={onClose} className="text-ink-400 hover:text-ink-700">
            <X size={20} />
          </button>
        </div>

        <p className="text-sm text-ink-600 mb-6">
          Assign group members to cabs and split fares strictly among each vehicle's riders.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-4">
            <h3 className="text-sm font-bold text-ink-900 flex items-center gap-2">
              <Bus size={16} className="text-terracotta-500" /> Cab A
            </h3>
            <div className="space-y-2">
              <label className="text-xs text-ink-500 uppercase font-semibold">Members</label>
              <div className="flex gap-2">
                {members.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => {
                      if (cabA.includes(m.id)) setCabA(cabA.filter((id) => id !== m.id));
                      else if (cabB.includes(m.id)) setCabB(cabB.filter((id) => id !== m.id));
                      setCabA([...cabA, m.id]);
                    }}
                    className={`px-3 py-1.5 rounded border text-sm font-medium transition-colors ${
                      cabA.includes(m.id)
                        ? 'bg-terracotta-100 border-terracotta-200 text-terracotta-700'
                        : 'bg-white border-ink-200 text-ink-700 hover:bg-sand-100'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="text-xs text-ink-500 uppercase font-semibold block mb-1">Total Fare (₹)</label>
              <input
                value={fareA}
                onChange={(e) => setFareA(e.target.value)}
                type="number"
                className="w-full border rounded-xl px-3.5 py-3 text-ink-900 focus:outline-none focus:ring-2 focus:ring-forest-500 bg-white"
              />
            </div>
            <div className="pt-3 border-t border-ink-100">
              <p className="text-sm text-ink-600">{cabA.length} rider(s)</p>
              <p className="text-lg font-bold text-ink-900">Each pays: ₹{perPersonA.toFixed(0)}</p>
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="text-sm font-bold text-ink-900 flex items-center gap-2">
              <Car size={16} className="text-terracotta-500" /> Cab B
            </h3>
            <div className="space-y-2">
              <label className="text-xs text-ink-500 uppercase font-semibold">Members</label>
              <div className="flex gap-2">
                {members.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => {
                      if (cabB.includes(m.id)) setCabB(cabB.filter((id) => id !== m.id));
                      else if (cabA.includes(m.id)) setCabA(cabA.filter((id) => id !== m.id));
                      setCabB([...cabB, m.id]);
                    }}
                    className={`px-3 py-1.5 rounded border text-sm font-medium transition-colors ${
                      cabB.includes(m.id)
                        ? 'bg-terracotta-100 border-terracotta-200 text-terracotta-700'
                        : 'bg-white border-ink-200 text-ink-700 hover:bg-sand-100'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="text-xs text-ink-500 uppercase font-semibold block mb-1">Total Fare (₹)</label>
              <input
                value={fareB}
                onChange={(e) => setFareB(e.target.value)}
                type="number"
                className="w-full border rounded-xl px-3.5 py-3 text-ink-900 focus:outline-none focus:ring-2 focus:ring-forest-500 bg-white"
              />
            </div>
            <div className="pt-3 border-t border-ink-100">
              <p className="text-sm text-ink-600">{cabB.length} rider(s)</p>
              <p className="text-lg font-bold text-ink-900">Each pays: ₹{perPersonB.toFixed(0)}</p>
            </div>
          </div>
        </div>

        <div className="mt-6 pt-6 border-t border-ink-200">
          <button
            onClick={onClose}
            className="w-full py-3 rounded-xl font-bold bg-terracotta-500 text-white hover:bg-terracotta-600 transition-colors"
          >
            Post to Split Ledger
          </button>
        </div>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { X, Car, Bus } from 'lucide-react';




