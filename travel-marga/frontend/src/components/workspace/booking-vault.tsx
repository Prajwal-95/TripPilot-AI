'use client';

import React, { useState } from 'react';
import type { Booking } from '@/types/api';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Ticket, Plane, TrainFront, BedDouble, Car, Plus, X, Copy, Check, MapPin } from 'lucide-react';
import { formatINR, formatDateTime } from '@/lib/category-styles';

interface BookingVaultProps {
  bookings: Booking[];
  onAdd?: (data: {
    booking_type: Booking['booking_type'];
    provider_name: string;
    confirmation_code: string;
    title: string;
    start_time: string;
    end_time?: string;
    cost?: number;
  }) => Promise<void> | void;
}

const TYPE_META: Record<
  Booking['booking_type'],
  { icon: React.ReactNode; label: string; badge: 'forest' | 'terracotta' | 'forest' | 'default' }
> = {
  flight: { icon: <Plane size={15} />, label: 'Flight', badge: 'forest' },
  train: { icon: <TrainFront size={15} />, label: 'Train', badge: 'default' },
  lodging: { icon: <BedDouble size={15} />, label: 'Lodging', badge: 'forest' },
  rental_cab: { icon: <Car size={15} />, label: 'Rental Cab', badge: 'terracotta' },
};

export const BookingVault: React.FC<BookingVaultProps> = ({ bookings = [], onAdd }) => {
  const [formOpen, setFormOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [form, setForm] = useState({
    booking_type: 'flight' as Booking['booking_type'],
    provider_name: '',
    confirmation_code: '',
    title: '',
    start_time: '',
    end_time: '',
    cost: '',
  });

  const copyPnr = (code: string, id: string) => {
    const done = () => {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(code).then(done).catch(done);
    } else {
      const ta = document.createElement('textarea');
      ta.value = code;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      done();
    }
  };

  const handleSubmit = async () => {
    if (!onAdd) return;
    if (!form.title.trim() || !form.confirmation_code.trim() || !form.start_time) return;
    await onAdd({
      booking_type: form.booking_type,
      provider_name: form.provider_name.trim() || '—',
      confirmation_code: form.confirmation_code.trim(),
      title: form.title.trim(),
      start_time: form.start_time,
      end_time: form.end_time || undefined,
      cost: form.cost ? Number(form.cost) : undefined,
    });
    setForm({
      booking_type: 'flight',
      provider_name: '',
      confirmation_code: '',
      title: '',
      start_time: '',
      end_time: '',
      cost: '',
    });
    setFormOpen(false);
  };

  const inputCls =
    'w-full rounded-md border border-ink-200 bg-white px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-forest-500';

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-ink-200 bg-white">
        <div className="inline-flex items-center gap-2">
          <Ticket size={16} className="text-terracotta-500" />
          <h2 className="font-editorial text-lg font-semibold text-ink-900">Booking Vault</h2>
        </div>
        {onAdd && (
          <Button size="sm" variant="outline" onClick={() => setFormOpen((v) => !v)} className="gap-1.5">
            {formOpen ? <X size={13} /> : <Plus size={13} />}
            {formOpen ? 'Close' : 'Add'}
          </Button>
        )}
      </div>

      <div className="p-4 space-y-3">
        {formOpen && (
          <div className="rounded-md border border-ink-200 bg-white p-3 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-medium text-ink-500 block mb-1">Type</label>
                <select
                  className={inputCls}
                  value={form.booking_type}
                  onChange={(e) =>
                    setForm({ ...form, booking_type: e.target.value as Booking['booking_type'] })
                  }
                >
                  <option value="flight">Flight</option>
                  <option value="train">Train</option>
                  <option value="lodging">Lodging</option>
                  <option value="rental_cab">Rental Cab</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-medium text-ink-500 block mb-1">Provider</label>
                <input
                  className={inputCls}
                  placeholder="IndiGo / IRCTC / OYO…"
                  value={form.provider_name}
                  onChange={(e) => setForm({ ...form, provider_name: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-medium text-ink-500 block mb-1">
                  PNR / Confirmation #
                </label>
                <input
                  className={inputCls}
                  placeholder="ABC123"
                  value={form.confirmation_code}
                  onChange={(e) => setForm({ ...form, confirmation_code: e.target.value })}
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-ink-500 block mb-1">Cost (₹)</label>
                <input
                  className={inputCls}
                  type="number"
                  min="0"
                  placeholder="1200"
                  value={form.cost}
                  onChange={(e) => setForm({ ...form, cost: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-medium text-ink-500 block mb-1">Starts</label>
                <input
                  className={inputCls}
                  type="datetime-local"
                  value={form.start_time}
                  onChange={(e) => setForm({ ...form, start_time: e.target.value })}
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-ink-500 block mb-1">
                  Ends (optional)
                </label>
                <input
                  className={inputCls}
                  type="datetime-local"
                  value={form.end_time}
                  onChange={(e) => setForm({ ...form, end_time: e.target.value })}
                />
              </div>
            </div>
            <div className="flex justify-end pt-1">
              <Button
                size="sm"
                variant="terracotta"
                onClick={handleSubmit}
                disabled={!form.title.trim() || !form.confirmation_code.trim() || !form.start_time}
              >
                Save booking
              </Button>
            </div>
          </div>
        )}

        {(bookings ?? []).length === 0 ? (
          <p className="text-sm text-ink-500 text-center py-3">No bookings stored yet.</p>
        ) : (
          <div className="space-y-2">
            {bookings.map((b) => {
              const meta = TYPE_META[b.booking_type] ?? TYPE_META.flight;
              const loc =
                b.location_start && b.location_end
                  ? `${b.location_start} → ${b.location_end}`
                  : b.location_start ?? b.location_end ?? '';
              return (
                <div key={b.id} className="rounded-md border border-ink-200 bg-white px-3 py-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-ink-400 shrink-0">{meta.icon}</span>
                        <p className="text-[13px] font-semibold text-ink-900 truncate">{b.title}</p>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-500">
                        <Badge variant={meta.badge} size="sm">
                          {meta.label}
                        </Badge>
                        <span>{b.provider_name}</span>
                        {loc && (
                          <span className="inline-flex items-center gap-0.5">
                            <MapPin size={10} /> {loc}
                          </span>
                        )}
                      </div>
                      {b.start_time && (
                        <p className="mt-1 text-[11px] text-ink-400">
                          {formatDateTime(b.start_time)}
                          {b.end_time ? ` — ${formatDateTime(b.end_time)}` : ''}
                        </p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      {b.cost != null && (
                        <p className="text-[13px] font-semibold tabular-nums text-ink-900">
                          {formatINR(b.cost, b.currency)}
                        </p>
                      )}
                      <div className="mt-1 inline-flex items-center gap-1.5">
                        <code className="text-[11px] font-mono bg-sand-100 border border-sand-300 rounded px-1.5 py-0.5 text-ink-700">
                          {b.confirmation_code}
                        </code>
                        <button
                          onClick={() => copyPnr(b.confirmation_code, b.id)}
                          title="Copy PNR / confirmation code"
                          className="p-1 rounded-md border border-ink-200 text-ink-400 hover:bg-sand-100 hover:text-ink-700"
                        >
                          {copiedId === b.id ? (
                            <Check size={11} className="text-forest-600" />
                          ) : (
                            <Copy size={11} />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Card>
  );
};






