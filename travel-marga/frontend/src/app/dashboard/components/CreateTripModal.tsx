'use client';

import { useState } from 'react';
import { api } from '@/lib/api-client';

type Currency = 'INR' | 'USD';

interface CreateTripModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (trip: any) => void;
  onToast: (msg: string) => void;
}

const CURRENCY_CONFIG: Record<Currency, { code: string; symbol: string; label: string }> = {
  INR: { code: 'INR', symbol: '₹', label: 'Indian Rupee (INR)' },
  USD: { code: 'USD', symbol: '$', label: 'US Dollar (USD)' },
};

const toMinorUnits = (amount: string): number | null => {
  const trimmed = amount.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num <= 0) return null;
  const match = trimmed.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) return null;
  const major = parseInt(match[1], 10);
  const minor = match[2] ? parseInt(match[2].padEnd(2, '0'), 10) : 0;
  return major * 100 + minor;
};

export function CreateTripModal({
  open,
  onClose,
  onCreate,
  onToast,
}: CreateTripModalProps) {
  const [newTrip, setNewTrip] = useState({
    title: '',
    destination: '',
    start_date: '',
    end_date: '',
  });
  const [budgetAmount, setBudgetAmount] = useState('');
  const [currency, setCurrency] = useState<Currency>('INR');
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const toISODate = (value: string) => {
    if (!value) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return value;
    return d.toISOString().slice(0, 10);
  };

  const handleSubmit = async () => {
    if (submitting) return;
    const minorUnits = toMinorUnits(budgetAmount);
    if (minorUnits === null) {
      setBudgetError('Enter a valid positive budget amount.');
      return;
    }
    setBudgetError(null);
    setSubmitting(true);
    try {
      const startDate = toISODate(newTrip.start_date);
      const endDate = toISODate(newTrip.end_date);
      const created = await api.createTrip({
        title: newTrip.title,
        destination: newTrip.destination,
        start_date: startDate,
        end_date: endDate,
        travelers: 1,
        budget_minor: minorUnits,
        currency: currency,
      });
      onCreate(created);
      onClose();
      setNewTrip({ title: '', destination: '', start_date: '', end_date: '' });
      setBudgetAmount('');
      setBudgetError(null);
    } catch (err: any) {
      const status = err?.status ? ` (HTTP ${err.status})` : '';
      const msg = err?.message || 'Failed to create trip';
      if (err?.status === 401) {
        onToast('Not authenticated. Please sign in again and retry.');
      } else {
        onToast(`${msg}${status}`);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  const cfg = CURRENCY_CONFIG[currency];

  return (
    <div
      className="fixed inset-0 bg-ink-900/30 flex items-center justify-center z-50"
      onClick={onClose}
      aria-modal="true"
      role="dialog"
      aria-label="Create Trip Modal"
    >
      <div
        className="bg-white border border-borderSoft rounded-xl p-6 w-full max-w-md shadow-card"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-xl font-bold mb-4 text-ink-900">Plan a New Trip</h2>
        <div className="space-y-3">
          <label htmlFor="modal-trip-title" className="text-sm font-medium text-ink-500 block mb-1">
            Trip Name
          </label>
          <input
            id="modal-trip-title"
            value={newTrip.title}
            onChange={(e) => setNewTrip({ ...newTrip, title: e.target.value })}
            placeholder="Trip Name"
            className="w-full border border-borderSoft rounded-xl px-3 py-2 text-ink-900 placeholder-ink-400 focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-forest-500 transition-all duration-150"
          />
          <label htmlFor="modal-trip-destination" className="text-sm font-medium text-ink-500 block mb-1">
            Destination City
          </label>
          <input
            id="modal-trip-destination"
            value={newTrip.destination}
            onChange={(e) => setNewTrip({ ...newTrip, destination: e.target.value })}
            placeholder="Destination City"
            className="w-full border border-borderSoft rounded-xl px-3 py-2 text-ink-900 placeholder-ink-400 focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-forest-500 transition-all duration-150"
          />
          <label htmlFor="modal-trip-start" className="text-sm font-medium text-ink-500 block mb-1">
            Start Date
          </label>
          <input
            id="modal-trip-start"
            value={newTrip.start_date}
            onChange={(e) => setNewTrip({ ...newTrip, start_date: e.target.value })}
            type="date"
            className="w-full border border-borderSoft rounded-xl px-3 py-2 text-ink-900 focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-forest-500 transition-all duration-150"
          />
          <label htmlFor="modal-trip-end" className="text-sm font-medium text-ink-500 block mb-1">
            End Date
          </label>
          <input
            id="modal-trip-end"
            value={newTrip.end_date}
            onChange={(e) => setNewTrip({ ...newTrip, end_date: e.target.value })}
            type="date"
            className="w-full border border-borderSoft rounded-xl px-3 py-2 text-ink-900 focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-forest-500 transition-all duration-150"
          />
          <div className="space-y-2">
            <label htmlFor="modal-trip-budget" className="text-sm font-medium text-ink-500 block mb-1">
              Budget ({cfg.symbol})
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-500 text-sm">{cfg.symbol}</span>
              <input
                id="modal-trip-budget"
                type="text"
                value={budgetAmount}
                onChange={(e) => setBudgetAmount(e.target.value)}
                placeholder="0.00"
                className="w-full pl-8 rounded-xl border border-borderSoft bg-white px-3 py-2 text-ink-900 placeholder-ink-400 focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-forest-500 transition-all duration-150"
              />
            </div>
            {budgetError && (
              <p className="text-xs text-terracotta-600">{budgetError}</p>
            )}
          </div>
          <div className="space-y-2">
            <label htmlFor="modal-trip-currency" className="text-sm font-medium text-ink-500 block mb-1">
              Currency
            </label>
            <select
              id="modal-trip-currency"
              value={currency}
              onChange={(e) => setCurrency((e.target.value as Currency))}
              className="w-full rounded-xl border border-borderSoft bg-white px-3 py-2 text-ink-900 focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-forest-500 transition-all duration-150"
            >
              <option value="INR">₹ Indian Rupee (INR)</option>
              <option value="USD">$ US Dollar (USD)</option>
            </select>
          </div>
        </div>
        <div className="flex gap-2 mt-4">
          <button
            type="button"
            onClick={handleSubmit}
            disabled={submitting}
            className="bg-terracotta-500 text-white hover:bg-terracotta-600 active:bg-terracotta-700 shadow-subtle active:shadow-none rounded-xl px-4 py-2 font-bold transition-all duration-150 focus-visible:ring-2 focus-visible:ring-terracotta-500 focus-visible:ring-offset-2"
          >
            {submitting ? 'Creating...' : 'Create'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="border border-borderSoft text-ink-900 hover:bg-sand-100 hover:border-terracotta-500 active:bg-sand-200 rounded-xl px-4 py-2 font-bold transition-all duration-150 focus-visible:ring-2 focus-visible:ring-terracotta-500 focus-visible:ring-offset-2"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}




