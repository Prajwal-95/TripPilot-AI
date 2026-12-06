'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { getBrowserClient } from '@/lib/supabase';
import { supabaseApi } from '@/lib/supabase-api';
import { Button } from '@/components/ui/button';
import { Navbar } from '@/components/layout/navbar';
import { useTheme } from '@/context/theme-context';
import { Loader2, CheckCircle, AlertCircle, User, Globe, Clock, Palette, Sun, Moon, Settings as SettingsIcon } from 'lucide-react';

const CURRENCIES = [
  { code: 'USD', label: 'US Dollar (USD)' },
  { code: 'INR', label: 'Indian Rupee (INR)' },
  { code: 'EUR', label: 'Euro (EUR)' },
  { code: 'GBP', label: 'British Pound (GBP)' },
  { code: 'CAD', label: 'Canadian Dollar (CAD)' },
  { code: 'AUD', label: 'Australian Dollar (AUD)' },
  { code: 'JPY', label: 'Japanese Yen (JPY)' },
  { code: 'SGD', label: 'Singapore Dollar (SGD)' },
  { code: 'AED', label: 'UAE Dirham (AED)' },
  { code: 'THB', label: 'Thai Baht (THB)' },
];

const TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Paris',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
];

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [displayName, setDisplayName] = useState('');
  const [preferredCurrency, setPreferredCurrency] = useState('USD');
  const [timezone, setTimezone] = useState('UTC');
  const [email, setEmail] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const authUser = await supabaseApi.supabaseGetCurrentUser();
        if (!active) return;
        if (authUser) {
          setDisplayName(authUser.display_name || '');
          setEmail(authUser.email || '');
        }
        const client = getBrowserClient();
        const { data: profile } = await client
          .from('profiles')
          .select('display_name, preferred_currency, timezone')
          .eq('id', authUser?.id ?? '')
          .maybeSingle();
        if (!active) return;
        const p = profile as
          | { display_name?: string; preferred_currency?: string; timezone?: string }
          | null
          | undefined;
        if (p) {
          setDisplayName(p.display_name ?? authUser?.display_name ?? '');
          setPreferredCurrency(p.preferred_currency ?? 'USD');
          setTimezone(p.timezone ?? 'UTC');
        }
      } catch (err) {
        if (active) {
          setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to load settings' });
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleSave = useCallback(async () => {
    setSaving(true);
    setMessage(null);
    try {
      await supabaseApi.supabaseUpdateProfile({
        display_name: displayName.trim() || undefined,
        preferred_currency: preferredCurrency,
        timezone,
      });
      setMessage({ type: 'success', text: 'Settings saved successfully.' });
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to save settings' });
    } finally {
      setSaving(false);
    }
  }, [displayName, preferredCurrency, timezone]);

  return (
    <div className="min-h-screen bg-white text-ink-900 flex flex-col">
      <Navbar />

      {/* Compact editorial page header */}
      <section className="w-full border-b border-ink-100 bg-gradient-to-r from-sand-50 via-white to-terracotta-50/40">
        <div className="mx-auto w-full max-w-2xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-terracotta-50 border border-terracotta-100 flex items-center justify-center">
              <SettingsIcon size={20} className="text-terracotta-500" />
            </div>
            <div>
              <h1 className="font-serif text-3xl sm:text-4xl font-bold tracking-tight text-ink-900">Settings</h1>
              <p className="mt-1 text-sm sm:text-base text-ink-500">Manage your profile and account preferences.</p>
            </div>
          </div>
        </div>
      </section>

      <div className="max-w-2xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1">
        {message ? (
          <div
            className={`mb-6 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
              message.type === 'success'
                ? 'bg-forest-50 border-forest-100 text-forest-800'
                : 'bg-terracotta-50 border-terracotta-100 text-terracotta-800'
            }`}
          >
            {message.type === 'success' ? <CheckCircle size={16} /> : <AlertCircle size={16} />}
            {message.text}
          </div>
        ) : null}

        <section className="glass-card mb-6 overflow-hidden">
          <div className="px-6 py-4 border-b border-ink-100 bg-sand-50">
            <h2 className="font-serif font-bold text-lg text-ink-900 flex items-center gap-2">
              <Palette size={18} className="text-forest-500" /> Appearance
            </h2>
            <p className="text-xs text-ink-500 mt-1">
              Saved instantly on this device as <code className="font-mono">travel-marga-theme</code>.
            </p>
          </div>
          <div className="p-6">
            <div
              role="radiogroup"
              aria-label="Appearance"
              className="grid grid-cols-1 sm:grid-cols-2 gap-3"
            >
              {([
                { id: 'light' as const, label: 'Light', description: 'Warm sand canvas and ink text', icon: Sun },
                { id: 'dark' as const, label: 'Dark', description: 'Warm obsidian canvas and off-white text', icon: Moon },
              ]).map((option) => {
                const active = theme === option.id;
                const Icon = option.icon;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setTheme(option.id)}
                    className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-all duration-200 focus-visible:ring-2 focus-visible:ring-forest-500 ${
                      active
                        ? 'border-terracotta-500 bg-terracotta-50 text-terracotta-700 shadow-card'
                        : 'border-ink-200 bg-[var(--surface-solid)] text-ink-700 hover:border-forest-500'
                    }`}
                  >
                    <span className={`w-9 h-9 rounded-lg flex items-center justify-center ${active ? 'bg-terracotta-500 text-white' : 'bg-forest-50 text-forest-600'}`}>
                      <Icon size={18} />
                    </span>
                    <span>
                      <span className="block text-sm font-semibold">{option.label}</span>
                      <span className="block text-xs text-ink-500">{option.description}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <div className="glass-card overflow-hidden">
          <div className="px-6 py-4 border-b border-ink-100 bg-sand-50">
            <h2 className="font-serif font-bold text-lg text-ink-900">Profile & Preferences</h2>
          </div>

          {loading ? (
            <div className="p-10 flex items-center justify-center gap-2 text-ink-500">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading settings…
            </div>
          ) : (
            <div className="p-6 space-y-6">
              <div>
                <label className="flex items-center gap-1.5 text-sm font-medium text-ink-700 mb-1.5">
                  <User size={14} className="text-terracotta-500" /> Display Name
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-sm text-ink-900 focus:outline-none focus:ring-2 focus:ring-forest-500"
                  placeholder="Your name"
                />
                {email ? <p className="text-xs text-ink-400 mt-1">{email}</p> : null}
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-sm font-medium text-ink-700 mb-1.5">
                  <Globe size={14} className="text-terracotta-500" /> Preferred Currency
                </label>
                <select
                  value={preferredCurrency}
                  onChange={(e) => setPreferredCurrency(e.target.value)}
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-sm text-ink-900 bg-white focus:outline-none focus:ring-2 focus:ring-forest-500"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-sm font-medium text-ink-700 mb-1.5">
                  <Clock size={14} className="text-terracotta-500" /> Timezone
                </label>
                <select
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-sm text-ink-900 bg-white focus:outline-none focus:ring-2 focus:ring-forest-500"
                >
                  {TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <Link
                  href="/settings/security"
                  className="text-sm text-terracotta-600 hover:underline font-medium"
                >
                  Security &amp; 2FA →
                </Link>
                <Button onClick={handleSave} disabled={saving} variant="secondary">
                  {saving ? (
                    <span className="flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" /> Saving…
                    </span>
                  ) : (
                    'Save Changes'
                  )}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}