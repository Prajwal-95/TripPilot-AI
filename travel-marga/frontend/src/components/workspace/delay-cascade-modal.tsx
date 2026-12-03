'use client';

import type { DelayCascadeScenario } from '@/types/features';
import { MOCK_DELAY_CASCADE } from '@/lib/mock-data';

interface DelayCascadeModalProps {
  open: boolean;
  onClose: () => void;
}

export function DelayCascadeModal({ open, onClose }: DelayCascadeModalProps) {
  const scenario = MOCK_DELAY_CASCADE;

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Delay Cascade Rebalancer"
      onClick={onClose}
    >
      <div className="fixed inset-0 bg-ink-900/60 backdrop-blur-sm" onClick={(e) => e.stopPropagation()} />
      <div className="bg-white rounded-xl border border-ink-200 p-6 shadow-card w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-ink-900 flex items-center gap-2">
            <AlertTriangle size={20} className="text-terracotta-500" /> Delay Cascade Rebalancer
          </h2>
          <button onClick={onClose} className="text-ink-400 hover:text-ink-700">
            <X size={20} />
          </button>
        </div>

        <div className="mb-6">
          <p className="text-sm text-ink-600 mb-2">
            <strong className="text-ink-900">Flight SG-8169</strong> delayed by{' '}
            <span className="text-terracotta-600 font-bold">3 hours</span>.
          </p>
          <div className="flex items-center gap-2 text-xs text-ink-400 mb-4">
            <span>Original:</span>
            <span className="line-through">{new Date(scenario.originalArrival).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
            <span>→ New:</span>
            <span className="text-terracotta-600 font-medium">{new Date(scenario.newArrival).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 mb-6">
          <div className="border border-ink-200 rounded-xl p-3">
            <h3 className="text-xs font-bold text-ink-400 uppercase mb-3">Original Schedule</h3>
            <div className="space-y-3">
              {scenario.conflicts.map((c) => (
                <div key={c.time} className="flex items-start gap-2 text-sm">
                  <span className="text-ink-400 w-16">{c.time}</span>
                  <span className="text-ink-700">{c.activity}</span>
                  <span className={`ml-auto px-1.5 py-0.5 rounded text-[10px] font-bold ${
                    c.status === 'missed' ? 'bg-terracotta-50 text-terracotta-600 border border-terracotta-100' : c.status === 'delayed' ? 'bg-amber-50 text-amber-700 border border-amber-100' : 'bg-forest-50 text-forest-600 border border-emerald-100'
                  }`}>
                    {c.status === 'missed' ? '✗ Missed' : c.status === 'delayed' ? '⚠ Delayed' : '✓ OK'}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="border border-ink-200 rounded-xl p-3">
            <h3 className="text-xs font-bold text-ink-400 uppercase mb-3">AI Rebalanced</h3>
            <div className="space-y-3">
              {scenario.suggestedPlan.map((p) => (
                <div key={p.time} className="flex items-start gap-2 text-sm bg-white rounded p-2">
                  <span className="text-ink-400 w-16">{p.time}</span>
                  <span className="text-ink-700">{p.activity}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="bg-terracotta-50 rounded-xl p-4 border border-terracotta-100 mb-6">
          <h3 className="text-sm font-bold text-terracotta-800 mb-2">What Changed</h3>
          <ul className="text-sm text-terracotta-700 space-y-1">
            <li>• Elephanta Caves cruise skipped (missed due to delay)</li>
            <li>• Museum moved to 18:00 (post-arrival)</li>
            <li>• Dinner reservation kept (delay works in your favor)</li>
            <li>• Marine Drive stroll added as light evening activity</li>
          </ul>
        </div>

        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-3 rounded-xl font-bold text-ink-600 border border-ink-200 hover:bg-sand-100 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() => {
              onClose();
            }}
            className="flex-1 py-3 rounded-xl font-bold bg-terracotta-500 text-white hover:bg-terracotta-600 transition-colors"
          >
            Apply Rebalanced Schedule
          </button>
        </div>
      </div>
    </div>
  );
}

import { X, AlertTriangle } from 'lucide-react';




