'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  X,
  ShieldCheck,
  Mail,
  Phone,
  BadgeCheck,
  MapPin,
  Compass,
  Languages as LanguagesIcon,
  Loader2,
  Pencil,
} from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import type { TravelerProfile } from '@/types/api';

const GENDERS = ['female', 'male', 'non_binary', 'prefer_not_to_say'] as const;
const STYLE_SUGGESTIONS = [
  'Backpacking',
  'Foodie',
  'Adventure',
  'Cultural',
  'Photography',
  'Slow Travel',
  'Luxury',
  'Nature',
];
const LANGUAGE_SUGGESTIONS = ['English', 'Hindi', 'Kannada', 'Tamil', 'Telugu', 'Marathi', 'Bengali', 'Spanish', 'French'];

interface TravelerProfileModalProps {
  userId: string;
  open: boolean;
  onClose: () => void;
  /** When true, render the editable "my profile" variant. */
  editable?: boolean;
  onSaved?: (profile: TravelerProfile) => void;
}

/**
 * Reusable traveler card modal.
 *
 * Read-only by default (inspect any user's card + trust badges). When
 * ``editable`` is set it loads /profiles/me and lets the owner customize their
 * bio, home city, travel styles, languages, and earn the Phone Verified badge.
 */
export function TravelerProfileModal({ userId, open, onClose, editable, onSaved }: TravelerProfileModalProps) {
  const [profile, setProfile] = useState<TravelerProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Editable draft fields.
  const [bio, setBio] = useState('');
  const [homeCity, setHomeCity] = useState('');
  const [gender, setGender] = useState('');
  const [styles, setStyles] = useState<string[]>([]);
  const [languages, setLanguages] = useState<string[]>([]);

  const load = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    setError(null);
    try {
      const p = editable ? await api.getMyTravelerProfile() : await api.getTravelerProfile(userId);
      setProfile(p);
      setBio(p.bio ?? '');
      setHomeCity(p.home_city ?? '');
      setGender(p.gender ?? '');
      setStyles(p.travel_styles ?? []);
      setLanguages(p.languages ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load profile');
    } finally {
      setLoading(false);
    }
  }, [open, editable, userId]);

  useEffect(() => {
    load();
  }, [load]);

  if (!open) return null;

  const toggle = (list: string[], setList: (v: string[]) => void, value: string) => {
    setList(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const updated = await api.updateMyTravelerProfile({
        bio: bio.trim() || null,
        home_city: homeCity.trim() || null,
        gender: gender || null,
        travel_styles: styles,
        languages,
      });
      setProfile(updated);
      setEditing(false);
      onSaved?.(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const verifyPhone = async () => {
    setSaving(true);
    setError(null);
    try {
      const updated = await api.verifyTravelerPhone();
      setProfile(updated);
      onSaved?.(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to verify');
    } finally {
      setSaving(false);
    }
  };

  const badges = profile?.trust_badges;

  return (
    <div className="fixed inset-0 z-[70] bg-ink-900/60 backdrop-blur-sm flex items-stretch sm:items-center justify-center">
      <div className="bg-sand-50 w-full sm:max-w-md h-full sm:h-auto sm:max-h-[92vh] sm:rounded-2xl overflow-y-auto shadow-2xl flex flex-col">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 bg-white border-b border-ink-100">
          <span className="text-sm font-bold text-ink-900">
            {editable ? 'My Traveler Profile' : 'Traveler Profile'}
          </span>
          <button type="button" onClick={onClose} aria-label="Close profile" className="p-1.5 rounded-lg text-ink-400 hover:bg-sand-100">
            <X size={18} />
          </button>
        </div>

        <div className="p-4">
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 size={28} className="animate-spin text-terracotta-500" />
            </div>
          ) : !profile ? (
            <p className="text-sm text-ink-400 py-8 text-center">{error || 'Profile not found.'}</p>
          ) : (
            <div className="space-y-4">
              {/* Identity */}
              <div className="flex items-center gap-3">
                <Avatar name={profile.display_name} src={profile.avatar_url ?? undefined} size="lg" />
                <div className="min-w-0">
                  <p className="text-base font-bold text-ink-900 truncate">{profile.display_name}</p>
                  {profile.home_city && (
                    <p className="text-[12.5px] text-ink-500 inline-flex items-center gap-1 break-words">
                      <MapPin size={12} className="shrink-0" /> {profile.home_city}
                    </p>
                  )}
                </div>
              </div>

              {/* Trust badges */}
              <div className="flex flex-wrap gap-1.5">
                <Badge email={badges?.email_verified} />
                <Badge phone={badges?.phone_verified} />
                <Badge id={badges?.id_verified} />
              </div>

              {/* Stats */}
              <div className="grid grid-cols-2 gap-2">
                <Stat icon={<Compass size={14} />} label="Trips Joined" value={profile.completed_trips_count} />
                <Stat icon={<ShieldCheck size={14} />} label="Trips Hosted" value={profile.hosted_trips_count} />
              </div>

              {/* Bio */}
              {editing ? (
                <textarea
                  value={bio}
                  onChange={(e) => setBio(e.target.value.slice(0, 300))}
                  placeholder="Tell co-travelers about yourself (max 300 chars)"
                  rows={3}
                  className="w-full px-3 py-2 text-[13px] bg-white border border-ink-200 rounded-xl focus:ring-2 focus:ring-terracotta-500 outline-none resize-none"
                />
              ) : (
                profile.bio && <p className="text-[13.5px] text-ink-600 leading-relaxed break-words">{profile.bio}</p>
              )}

              {/* Home city (editable) */}
              {editing && (
                <div className="grid grid-cols-1 gap-2">
                  <input
                    value={homeCity}
                    onChange={(e) => setHomeCity(e.target.value)}
                    placeholder="Home city (e.g. Bengaluru, India)"
                    className="w-full px-3 py-2 text-[13px] bg-white border border-ink-200 rounded-xl focus:ring-2 focus:ring-terracotta-500 outline-none"
                  />
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    className="w-full px-3 py-2 text-[13px] bg-white border border-ink-200 rounded-xl focus:ring-2 focus:ring-terracotta-500 outline-none"
                  >
                    <option value="">Gender (optional)</option>
                    {GENDERS.map((g) => (
                      <option key={g} value={g}>
                        {g.replace('_', ' ')}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Travel styles */}
              <div>
                <p className="text-[11px] uppercase tracking-wider font-semibold text-ink-400 mb-1.5 inline-flex items-center gap-1">
                  <Compass size={12} /> Travel Style
                </p>
                {editing ? (
                  <ChipPicker options={STYLE_SUGGESTIONS} selected={styles} onToggle={(v) => toggle(styles, setStyles, v)} />
                ) : profile.travel_styles.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {profile.travel_styles.map((s) => (
                      <span key={s} className="text-[11.5px] font-medium px-2 py-0.5 rounded-full bg-terracotta-50 text-terracotta-700 border border-terracotta-200">
                        {s}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[12px] text-ink-400">No styles added yet.</p>
                )}
              </div>

              {/* Languages */}
              <div>
                <p className="text-[11px] uppercase tracking-wider font-semibold text-ink-400 mb-1.5 inline-flex items-center gap-1">
                  <LanguagesIcon size={12} /> Languages Spoken
                </p>
                {editing ? (
                  <ChipPicker options={LANGUAGE_SUGGESTIONS} selected={languages} onToggle={(v) => toggle(languages, setLanguages, v)} />
                ) : profile.languages.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {profile.languages.map((l) => (
                      <span key={l} className="text-[11.5px] font-medium px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
                        {l}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[12px] text-ink-400">No languages added yet.</p>
                )}
              </div>

              {error && <p className="text-[11.5px] text-terracotta-600 break-words">{error}</p>}

              {/* Actions */}
              {editable && (
                <div className="flex flex-col gap-2 pt-1">
                  {!badges?.phone_verified && (
                    <Button variant="outline" size="sm" isLoading={saving} onClick={verifyPhone}>
                      <Phone size={14} /> Verify Phone / Safety Ready
                    </Button>
                  )}
                  {editing ? (
                    <div className="flex justify-end gap-1.5">
                      <Button variant="ghost" size="sm" onClick={() => setEditing(false)} disabled={saving}>
                        Cancel
                      </Button>
                      <Button variant="secondary" size="sm" isLoading={saving} onClick={save}>
                        Save Profile
                      </Button>
                    </div>
                  ) : (
                    <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
                      <Pencil size={14} /> Edit Profile
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Badge({ email, phone, id }: { email?: boolean; phone?: boolean; id?: boolean }) {
  const items: { key: string; label: string; on: boolean; Icon: React.ComponentType<{ size?: number }> }[] = [
    { key: 'email', label: 'Email Verified', on: Boolean(email), Icon: Mail },
    { key: 'phone', label: 'Phone Verified', on: Boolean(phone), Icon: Phone },
    { key: 'id', label: 'ID Verified', on: Boolean(id), Icon: BadgeCheck },
  ];
  return (
    <>
      {items
        .filter((i) => i.on)
        .map((i) => (
          <span
            key={i.key}
            className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200"
          >
            <i.Icon size={11} /> {i.label}
          </span>
        ))}
    </>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <div className="rounded-xl border border-ink-100 bg-white px-3 py-2">
      <p className="text-[10.5px] uppercase tracking-wider font-semibold text-ink-400 inline-flex items-center gap-1">
        {icon} {label}
      </p>
      <p className="text-xl font-bold text-ink-900 tabular-nums">{value}</p>
    </div>
  );
}

function ChipPicker({
  options,
  selected,
  onToggle,
}: {
  options: string[];
  selected: string[];
  onToggle: (value: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((opt) => {
        const on = selected.includes(opt);
        return (
          <button
            key={opt}
            type="button"
            onClick={() => onToggle(opt)}
            className={`text-[11.5px] font-medium px-2 py-1 rounded-full border transition-colors ${
              on ? 'bg-terracotta-600 text-white border-terracotta-600' : 'bg-white text-ink-500 border-ink-200'
            }`}
          >
            {opt}
          </button>
        );
      })}
    </div>
  );
}