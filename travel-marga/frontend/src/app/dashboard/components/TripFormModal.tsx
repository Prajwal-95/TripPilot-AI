'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { api } from '@/lib/api-client';
import type { Trip, CreateTripRequest, TripOptions } from '@/types/api';
import { ChevronDown, X as XIcon, Plus as PlusIcon, Pencil as PencilIcon, Minus, Clock as ClockIcon, User as UserIcon, MapPin as MapPinIcon, Calendar as CalendarIcon, DollarSign as DollarSignIcon, Globe as GlobeIcon, Sparkles as SparklesIcon } from 'lucide-react';

type Mode = 'create' | 'edit';

interface TripFormModalProps {
  open: boolean;
  onClose: () => void;
  mode?: Mode;
  trip?: Trip | null;
  onSave: (trip: Trip) => void;
  onToast: (msg: string) => void;
}

/* ------------------------------------------------------------------ */
/*  Shared searchable single-select                                   */
/* ------------------------------------------------------------------ */
function SearchableSelect({
  value,
  options,
  label,
  placeholder,
  onChange,
  optionLabel,
  optionValue,
  error,
  accent = 'terracotta',
}: {
  value: string | null;
  options: { label: string; value: string }[];
  label: string;
  placeholder: string;
  onChange: (v: string | null) => void;
  optionLabel?: (o: { label: string; value: string }) => string;
  optionValue?: (o: { label: string; value: string }) => string;
  error?: string | null;
  accent?: string;
}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const getLabel = optionLabel || ((o) => o.label);
  const getValue = optionValue || ((o) => o.value);
  const selected = options.find((o) => getValue(o) === value);
  const filtered = options.filter((o) =>
    getLabel(o).toLowerCase().includes(filter.toLowerCase())
  );

  const toggle = () => setOpen((o) => !o);
  const pick = (o: { label: string; value: string }, e: React.MouseEvent) => {
    e.stopPropagation();
    onChange(getValue(o));
    setOpen(false);
    setFilter('');
    inputRef.current?.blur();
  };

  const accentMap: Record<string, string> = {
    terracotta: 'bg-terracotta-50 border-terracotta-100 text-terracotta-700 focus:ring-forest-500 focus:border-forest-500',
    alpine: 'bg-forest-50 border-forest-100 text-forest-600 focus:ring-forest-500 focus:border-forest-500',
    monsoon: 'bg-forest-50 border-forest-100 text-forest-600 focus:ring-forest-500 focus:border-forest-500',
  };
  const accentClass = accentMap[accent] ?? accentMap.terracotta;

  return (
    <div className="space-y-2">
      <label htmlFor={`select-${label}`} className="text-sm font-semibold text-ink-700 block mb-1.5 uppercase tracking-wider tracking-tighter">
        {label}
      </label>
      <div
        id={`select-${label}`}
        className="relative"
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggle();
          }
        }}
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        <div className={`flex items-center justify-between w-full border rounded-xl px-3.5 py-3 text-ink-900 placeholder-ink-400 focus:outline-none focus:ring-2 ${accentClass} transition-all duration-150 bg-white cursor-pointer shadow-sm`}>
          {selected ? (
            <>
              <span className="text-ink-800 font-medium">{getLabel(selected)}</span>
              <ChevronDown size={16} className="text-ink-400 ml-2 transition-transform duration-200" style={{ transform: open ? 'rotate(180deg)' : '' }} />
            </>
          ) : (
            <>
              <span className="text-ink-400">{placeholder}</span>
              <ChevronDown size={16} className="text-ink-400 ml-2 transition-transform duration-200" style={{ transform: open ? 'rotate(180deg)' : '' }} />
            </>
          )}
        </div>
        {open && (
          <div className="z-[60] mt-1.5 w-full border border-borderSoft rounded-xl bg-white shadow-xl max-h-64 overflow-y-auto animate-in fade-in slide-in-from-top-2 duration-200">
            <div className="p-2.5 border-b border-borderSoft">
              <input
                ref={inputRef}
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Search options..."
                className="w-full text-sm border border-borderSoft rounded-xl px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-forest-500"
                autoFocus
              />
            </div>
            <div className="py-1">
              {filtered.length === 0 ? (
                <div className="px-3 py-2.5 text-sm text-ink-400 text-center">No matches found</div>
              ) : (
                filtered.map((o) => (
                  <button
                    key={getValue(o)}
                    onClick={(e) => pick(o, e)}
                    className={`w-full text-left px-3.5 py-2.5 text-sm rounded-xl transition-colors ${
                      getValue(o) === value
                        ? `${accentClass} font-medium`
                        : 'text-ink-600 hover:bg-sand-100 hover:text-ink-900'
                    }`}
                  >
                    {getLabel(o)}
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>
      {error && <p className="text-xs text-terracotta-600 font-medium mt-0.5">{error}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Searchable multi-select with chips                                */
/* ------------------------------------------------------------------ */
function SearchableMultiSelect({
  value,
  options,
  label,
  onChange,
  optionLabel,
  optionValue,
  error,
  accent = 'terracotta',
}: {
  value: string[];
  options: { label: string; value: string }[];
  label: string;
  onChange: (v: string[]) => void;
  optionLabel?: (o: { label: string; value: string }) => string;
  optionValue?: (o: { label: string; value: string }) => string;
  error?: string | null;
  accent?: string;
}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const getLabel = optionLabel || ((o) => o.label);
  const getValue = optionValue || ((o) => o.value);
  const selectedSet = new Set(value);
  const filtered = options.filter(
    (o) => !selectedSet.has(getValue(o)) && getLabel(o).toLowerCase().includes(filter.toLowerCase())
  );

  const toggle = () => setOpen((o) => !o);
  const remove = (v: string, e: React.MouseEvent) => {
    e.stopPropagation();
    onChange(value.filter((x) => x !== v));
  };
  const add = (o: { label: string; value: string }, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!selectedSet.has(getValue(o))) {
      onChange([...value, getValue(o)]);
      setFilter('');
    }
    setOpen(false);
    inputRef.current?.blur();
  };

  const accentMap: Record<string, string> = {
    terracotta: 'bg-terracotta-50 border-terracotta-100 text-terracotta-700 focus:ring-forest-500 focus:border-forest-500',
    alpine: 'bg-forest-50 border-forest-100 text-forest-600 focus:ring-forest-500 focus:border-forest-500',
    monsoon: 'bg-forest-50 border-forest-100 text-forest-600 focus:ring-forest-500 focus:border-forest-500',
  };
  const accentClass = accentMap[accent] ?? accentMap.terracotta;

  return (
    <div className="space-y-2">
      <label htmlFor={`multiselect-${label}`} className="text-sm font-semibold text-ink-700 block mb-1.5 uppercase tracking-wider tracking-tighter">
        {label}
      </label>
      <div
        id={`multiselect-${label}`}
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggle();
          }
        }}
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-haspopup="listbox"
        className="relative cursor-pointer"
      >
        <div className={`flex items-center wrap w-full min-h-[48px] border rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 ${accentClass} transition-all duration-150 bg-white shadow-sm`}>
          {value.map((v) => {
            const o = options.find((x) => getValue(x) === v);
            const labelText = o ? getLabel(o) : v;
            return (
              <span key={v} className="inline-flex items-center gap-1.5 bg-sand-100 text-ink-700 rounded-full px-2.5 py-1 text-xs font-medium mb-1 mr-1 border border-sand-200">
                {labelText}
                <button
                  onClick={(e) => remove(v, e)}
                  className="ml-1 text-ink-500 hover:text-terracotta-600 hover:bg-terracotta-50 rounded-full p-0.5"
                >
                  <XIcon size={10} />
                </button>
              </span>
            );
          })}
          {open ? (
            <input
              ref={inputRef}
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Add…"
              className="w-auto flex-1 min-w-0 text-sm border-none outline-none py-1 px-1 placeholder-ink-300"
              autoFocus
            />
          ) : null}
        </div>
        {open && (
          <div className="z-[60] mt-1.5 w-full border border-borderSoft rounded-xl bg-white shadow-xl max-h-64 overflow-y-auto animate-in fade-in slide-in-from-top-2 duration-200">
            <div className="p-2.5 border-b border-borderSoft">
              <input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Search options..."
                className="w-full text-sm border border-borderSoft rounded-xl px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-forest-500"
                autoFocus
              />
            </div>
            <div className="py-1">
              {filtered.length === 0 ? (
                <div className="px-3 py-2.5 text-sm text-ink-400 text-center">No more options</div>
              ) : (
                filtered.map((o) => (
                  <button
                    key={getValue(o)}
                    onClick={(e) => add(o, e)}
                    className="w-full text-left px-3.5 py-2.5 text-sm rounded-xl transition-colors text-ink-600 hover:bg-sand-100 hover:text-ink-900"
                  >
                    {getLabel(o)}
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>
      {error && <p className="text-xs text-terracotta-600 font-medium mt-0.5">{error}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Section header                                                    */
/* ------------------------------------------------------------------ */
function SectionHeader({ icon: Icon, label, accentColor = 'text-terracotta-500' }: { icon: React.ElementType; label: string; accentColor?: string }) {
  return (
    <div className="mb-5 mt-6 border-b border-borderSoft pb-2">
      <div className="flex items-center gap-2">
        <Icon size={18} className={accentColor} />
        <span className="text-base font-semibold text-ink-800">{label}</span>
      </div>
    </div>
  );
}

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

const toMajorUnits = (minor: number): string => {
  return (minor / 100).toFixed(2);
};

const toISODate = (value: string): string => {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toISOString().slice(0, 10);
};

export function TripFormModal({
  open,
  onClose,
  mode = 'create',
  trip,
  onSave,
  onToast,
}: TripFormModalProps) {
  const [options, setOptions] = useState<TripOptions | null>(null);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const currencyOptions = options?.currencies.map((c) => ({ label: `${c.symbol} ${c.label}`, value: c.code })) ?? [];

  const [form, setForm] = useState<{
    title: string;
    destination: string;
    start_date: string;
    end_date: string;
    travelers: number;
    budgetAmount: string;
    currency: string | null;
    dietary: string[];
    budget_level: string | null;
    pace: string | null;
    interests: string[];
    avoid: string[];
  }>({
    title: '',
    destination: '',
    start_date: '',
    end_date: '',
    travelers: 1,
    budgetAmount: '',
    currency: null,
    dietary: [],
    budget_level: null,
    pace: null,
    interests: [],
    avoid: [],
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setOptionsLoading(true);
    api.fetchOptions()
      .then((o) => setOptions(o))
      .catch(() => {
        setOptions({
          currencies: [
            { code: 'USD', symbol: '$', label: 'US Dollar (USD)' },
            { code: 'INR', symbol: '₹', label: 'Indian Rupee (INR)' },
          ],
          budget_levels: ['low', 'moderate', 'high'],
          paces: ['relaxed', 'moderate', 'fast'],
          dietary: ['vegetarian', 'vegan', 'halal', 'kosher', 'gluten-free', 'nut-free', 'dairy-free', 'pescatarian'],
          interests: ['sightseeing', 'food', 'culture', 'nature', 'adventure', 'relaxation', 'shopping', 'nightlife', 'beaches', 'mountains', 'historical', 'art', 'wildlife', 'architecture', 'museums', 'markets'],
          activity_categories: ['sightseeing', 'food', 'transport', 'nature', 'culture', 'stay'],
          traveler_options: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
        });
      })
      .finally(() => setOptionsLoading(false));

    if (mode === 'edit' && trip) {
      setForm({
        title: trip.title,
        destination: trip.destination,
        start_date: toISODate(trip.start_date),
        end_date: toISODate(trip.end_date),
        travelers: trip.travelers ?? 1,
        budgetAmount: trip.budget_minor ? toMajorUnits(trip.budget_minor) : '',
        currency: trip.currency ?? null,
        dietary: Array.isArray(trip.preferences?.dietary) ? trip.preferences.dietary : [],
        budget_level: trip.preferences?.budget_level ?? null,
        pace: trip.preferences?.pace ?? null,
        interests: Array.isArray(trip.preferences?.interests) ? trip.preferences.interests : [],
        avoid: Array.isArray(trip.preferences?.avoid) ? trip.preferences.avoid : [],
      });
    } else if (mode === 'create') {
      setForm({
        title: '',
        destination: '',
        start_date: '',
        end_date: '',
        travelers: 1,
        budgetAmount: '',
        currency: null,
        dietary: [],
        budget_level: null,
        pace: null,
        interests: [],
        avoid: [],
      });
    }
    setErrors({});
  }, [open, mode, trip]);

  const validate = useCallback((): boolean => {
    const next: Record<string, string> = {};
    if (!form.title.trim()) next.title = 'Trip name is required.';
    if (!form.destination.trim()) next.destination = 'Destination is required.';
    if (!form.start_date) next.start_date = 'Start date is required.';
    if (!form.end_date) next.end_date = 'End date is required.';
    if (form.start_date && form.end_date && form.end_date < form.start_date) {
      next.end_date = 'End date must be on or after start date.';
    }
    const minor = toMinorUnits(form.budgetAmount);
    if (minor === null) next.budget = 'Enter a valid positive budget amount.';
    if (!form.currency) next.currency = 'Currency is required.';
    setErrors(next);
    return Object.keys(next).length === 0;
  }, [form]);

  const handleSubmit = async () => {
    if (submitting) return;
    if (!validate()) return;

    const minor = toMinorUnits(form.budgetAmount)!;
    const payload: Partial<CreateTripRequest> = {
      title: form.title.trim(),
      destination: form.destination.trim(),
      start_date: form.start_date,
      end_date: form.end_date,
      travelers: form.travelers,
      budget_minor: minor,
      currency: form.currency!,
      preferences: {
        dietary: form.dietary,
        budget_level: (form.budget_level as 'low' | 'moderate' | 'high')!,
        pace: (form.pace as 'relaxed' | 'moderate' | 'fast')!,
        interests: form.interests,
        avoid: form.avoid,
      },
    };

    setSubmitting(true);
    try {
      let saved: Trip;
      if (mode === 'edit' && trip) {
        saved = await api.updateTrip(trip.id, payload);
      } else {
        saved = await api.createTrip(payload as CreateTripRequest);
      }
      onSave(saved);
      onClose();
      onToast(mode === 'edit' ? 'Trip updated successfully.' : 'Trip created successfully.');
    } catch (err: any) {
      const status = err?.status ? ` (HTTP ${err.status})` : '';
      const msg = err?.message || 'Failed to save trip';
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

  const isEdit = mode === 'edit';
  const currencyLabel = options?.currencies.find((c) => c.code === form.currency)?.symbol ?? '$';

  return (
    <div
      className="fixed inset-0 bg-ink-900/30 flex items-center justify-center z-50 p-4"
      onClick={onClose}
      aria-modal="true"
      role="dialog"
      aria-label={isEdit ? 'Edit Trip Modal' : 'Create Trip Modal'}
    >
      <div
        className="bg-white border border-ink-200 rounded-xl p-0 w-full max-w-2xl shadow-card max-h-[88vh] overflow-y-auto flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-white backdrop-blur-sm border-b border-ink-200 rounded-t-xl px-6 py-5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-terracotta-500 flex items-center justify-center text-terracotta-500 font-bold">
              {isEdit ? <PencilIcon /> : <PlusIcon />}
            </div>
            <h2 className="text-xl font-bold text-ink-900 tracking-tight">
              {isEdit ? 'Edit Trip' : 'Plan a New Trip'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-ink-400 hover:text-terracotta-600 hover:bg-sand-100 rounded-xl transition-colors"
            aria-label="Close modal"
          >
            <XIcon />
          </button>
        </div>

        {/* Scrollable form body */}
        <div className="p-6 overflow-y-auto max-h-[calc(88vh-140px)] pr-2">
          {optionsLoading && !options ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="w-8 h-8 rounded-full border-4 border-terracotta-200 border-t-terracotta-500 animate-spin mb-3" />
              <p className="text-ink-500 text-sm">Loading options…</p>
            </div>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); void handleSubmit(); }} className="space-y-6">
              {/* Basic Info Section */}
              <SectionHeader icon={MapPinIcon} label="Trip Details" accentColor="text-terracotta-500" />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-2">
                  <label htmlFor="form-trip-title" className="text-sm font-semibold text-ink-700 block mb-1.5 uppercase tracking-wider tracking-tighter">
                    Trip Name
                  </label>
                  <div className="relative">
                    <MapPinIcon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
                    <input
                      id="form-trip-title"
                      value={form.title}
                      onChange={(e) => setForm({ ...form, title: e.target.value })}
                      placeholder="e.g. Kyoto Autumn Getaway"
                      className={`w-full border rounded-xl px-3.5 py-3 pl-10 text-ink-900 focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-forest-500 transition-all duration-150 bg-white ${
                        errors.title ? 'border-terracotta-500' : 'border-borderSoft'
                      }`}
                    />
                  </div>
                  {errors.title && <p className="text-xs text-terracotta-600 font-medium">{errors.title}</p>}
                </div>

                <div className="space-y-2">
                  <label htmlFor="form-trip-destination" className="text-sm font-semibold text-ink-700 block mb-1.5 uppercase tracking-wider tracking-tighter">
                    Destination City
                  </label>
                  <div className="relative">
                    <GlobeIcon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
                    <input
                      id="form-trip-destination"
                      value={form.destination}
                      onChange={(e) => setForm({ ...form, destination: e.target.value })}
                      placeholder="Destination City"
                      className={`w-full border rounded-xl px-3.5 py-3 pl-10 text-ink-900 focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-forest-500 transition-all duration-150 bg-white ${
                        errors.destination ? 'border-terracotta-500' : 'border-borderSoft'
                      }`}
                    />
                  </div>
                  {errors.destination && <p className="text-xs text-terracotta-600 font-medium">{errors.destination}</p>}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-2">
                  <label htmlFor="form-trip-start" className="text-sm font-semibold text-ink-700 block mb-1.5 uppercase tracking-wider tracking-tighter">
                    Start Date
                  </label>
                  <div className="relative">
                    <CalendarIcon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
                    <input
                      id="form-trip-start"
                      value={form.start_date}
                      onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                      type="date"
                      className={`w-full border rounded-xl px-3.5 py-3 pl-10 text-ink-900 focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-forest-500 transition-all duration-150 bg-white ${
                        errors.start_date ? 'border-terracotta-500' : 'border-borderSoft'
                      }`}
                    />
                  </div>
                  {errors.start_date && <p className="text-xs text-terracotta-600 font-medium">{errors.start_date}</p>}
                </div>

                <div className="space-y-2">
                  <label htmlFor="form-trip-end" className="text-sm font-semibold text-ink-700 block mb-1.5 uppercase tracking-wider tracking-tighter">
                    End Date
                  </label>
                  <div className="relative">
                    <CalendarIcon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
                    <input
                      id="form-trip-end"
                      value={form.end_date}
                      onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                      type="date"
                      className={`w-full border rounded-xl px-3.5 py-3 pl-10 text-ink-900 focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-forest-500 transition-all duration-150 bg-white ${
                        errors.end_date ? 'border-terracotta-500' : 'border-borderSoft'
                      }`}
                    />
                  </div>
                  {errors.end_date && <p className="text-xs text-terracotta-600 font-medium">{errors.end_date}</p>}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-2">
                  <label htmlFor="form-trip-travelers" className="text-sm font-semibold text-ink-700 block mb-1.5 uppercase tracking-wider tracking-tighter">
                    Travelers
                  </label>
                  <div className="relative">
                    <UserIcon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
                    <input
                      id="form-trip-travelers"
                      type="number"
                      min="1"
                      value={form.travelers}
                      onChange={(e) => {
                        const v = Math.max(1, parseInt(e.target.value) || 1);
                        setForm({ ...form, travelers: v });
                      }}
                      className="w-full border rounded-xl px-3.5 py-3 pl-10 text-ink-900 focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-forest-500 transition-all duration-150 bg-white"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-semibold text-ink-700 block mb-1.5 uppercase tracking-wider tracking-tighter">
                    Budget
                  </label>
                  <div className="relative group">
                    <DollarSignIcon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400 group-focus-within:text-terracotta-500 transition-colors" />
                    <input
                      id="form-trip-budget"
                      type="text"
                      value={form.budgetAmount}
                      onChange={(e) => setForm({ ...form, budgetAmount: e.target.value })}
                      placeholder="0.00"
                      className={`pl-10 w-full border rounded-xl px-3.5 py-3 text-ink-900 focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-forest-500 transition-all duration-150 bg-white ${
                        errors.budget ? 'border-terracotta-500' : 'border-borderSoft'
                      }`}
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-400 font-medium">
                      {currencyLabel}
                    </span>
                  </div>
                  {errors.budget && <p className="text-xs text-terracotta-600 font-medium">{errors.budget}</p>}
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="form-trip-currency" className="text-sm font-semibold text-ink-700 block mb-1.5 uppercase tracking-wider tracking-tighter">
                  Currency
                </label>
                <SearchableSelect
                  value={form.currency}
                  options={currencyOptions}
                  label=" "
                  placeholder="Select currency"
                  onChange={(v) => setForm({ ...form, currency: v })}
                  error={errors.currency || null}
                  accent="terracotta"
                />
              </div>

              {/* Preferences Section */}
              <SectionHeader icon={SparklesIcon} label="Trip Preferences" accentColor="text-forest-500" />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <SearchableMultiSelect
                  value={form.dietary}
                  options={options?.dietary.map((v) => ({ label: v, value: v })) ?? []}
                  label="Dietary preferences"
                  onChange={(v) => setForm({ ...form, dietary: v })}
                  error={null}
                  accent="forest"
                />
                <div className="space-y-2">
                  <SearchableSelect
                    value={form.budget_level}
                    options={options?.budget_levels.map((v) => ({ label: v.charAt(0).toUpperCase() + v.slice(1), value: v })) ?? []}
                    label="Budget level"
                    placeholder="Select budget level"
                    onChange={(v) => setForm({ ...form, budget_level: v })}
                    error={null}
                    accent="forest"
                  />
                  <SearchableSelect
                    value={form.pace}
                    options={options?.paces.map((v) => ({ label: v.charAt(0).toUpperCase() + v.slice(1), value: v })) ?? []}
                    label="Travel pace"
                    placeholder="Select pace"
                    onChange={(v) => setForm({ ...form, pace: v })}
                    error={null}
                    accent="forest"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mt-2">
                <SearchableMultiSelect
                  value={form.interests}
                  options={options?.interests.map((v) => ({ label: v, value: v })) ?? []}
                  label="Interests"
                  onChange={(v) => setForm({ ...form, interests: v })}
                  error={null}
                  accent="terracotta"
                />
                <SearchableMultiSelect
                  value={form.avoid}
                  options={options?.interests.map((v) => ({ label: v, value: v })) ?? []}
                  label="Avoid"
                  onChange={(v) => setForm({ ...form, avoid: v })}
                  error={null}
                  accent="terracotta"
                />
              </div>

              {/* Actions */}
              <div className="flex justify-end gap-3 pt-2 border-t border-ink-200">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  className="border border-ink-200 text-ink-700 font-semibold hover:bg-sand-100 hover:border-terracotta-500 active:bg-sand-200 rounded-xl px-6 py-3 transition-all duration-200 focus-visible:ring-2 focus-visible:ring-terracotta-500 focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-terracotta-500 text-white font-bold hover:bg-terracotta-600 active:bg-terracotta-700 shadow-card active:shadow-none rounded-xl px-6 py-3 transition-all duration-200 focus-visible:ring-2 focus-visible:ring-terracotta-500 focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none text-sm"
                >
                  {submitting ? (isEdit ? 'Updating…' : 'Creating…') : isEdit ? 'Save Changes' : 'Create Trip'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}






