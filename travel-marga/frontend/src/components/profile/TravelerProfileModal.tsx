'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  X,
  Clock,
  ShieldCheck,
  Mail,
  Phone,
  BadgeCheck,
  MapPin,
  Compass,
  Languages as LanguagesIcon,
  Loader2,
  Pencil,
  Send,
  MessageCircle,
  UserPlus,
  UserCheck,
  UserX,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import type { TravelerProfile, ProfilePrivacyResponse } from '@/types/api';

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
const LANGUAGE_SUGGESTIONS = [
  'English',
  'Hindi',
  'Kannada',
  'Tamil',
  'Telugu',
  'Marathi',
  'Bengali',
  'Spanish',
  'French',
];

interface TravelerProfileModalProps {
  userId: string;
  open: boolean;
  onClose: () => void;
  /** When true, render the editable "my profile" variant (loads /profiles/me). */
  editable?: boolean;
  onSaved?: (profile: TravelerProfile) => void;
  /** Pre-fetched public profile for viewing another user. */
  initialPublicProfile?: ProfilePrivacyResponse | null;
  /** Fired when a friend request is sent/accepted/declined so lists can refresh. */
  onFriendChange?: () => void;
}

function initials(name: string): string {
  return (
    name
      .split(' ')
      .map((n) => n[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || '?'
  );
}

/**
 * Reusable traveler card modal.
 *
 * Two modes:
 *  * ``editable`` (self): loads /profiles/me and lets the owner customize their
 *    bio, home city, travel styles, languages, and earn the Phone Verified badge.
 *  * view (another user): loads /profiles/{userId} and renders a privacy-gated
 *    card. Locked profiles show only name + photo + a security notice and a
 *    Send Friend Request button; accepted friends unlock the full safe profile
 *    plus a Message Friend button.
 */
export function TravelerProfileModal({
  userId,
  open,
  onClose,
  editable,
  onSaved,
  initialPublicProfile,
  onFriendChange,
}: TravelerProfileModalProps) {
  const [profile, setProfile] = useState<TravelerProfile | null>(null);
  const [publicProfile, setPublicProfile] = useState<ProfilePrivacyResponse | null>(
    initialPublicProfile ?? null,
  );
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Friend-action in-flight state.
  const [actingOn, setActingOn] = useState<string | null>(null);

  // Editable draft fields (self mode).
  const [bio, setBio] = useState('');
  const [homeCity, setHomeCity] = useState('');
  const [gender, setGender] = useState('');
  const [styles, setStyles] = useState<string[]>([]);
  const [languages, setLanguages] = useState<string[]>([]);

  const load = useCallback(async () => {
    if (!open) return;
    if (editable) {
      setLoading(true);
      setError(null);
      try {
        const p = await api.getMyTravelerProfile();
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
    } else {
      setLoading(true);
      setError(null);
      try {
        const pp =
          initialPublicProfile ?? (await api.getPublicTravelerProfile(userId));
        setPublicProfile(pp);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load profile');
        setPublicProfile(null);
      } finally {
        setLoading(false);
      }
    }
  }, [open, editable, userId, initialPublicProfile]);

  useEffect(() => {
    load();
  }, [load]);

  if (!open) return null;

  const toggle = (list: string[], setList: (v: string[]) => void, value: string) => {
    setList(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
  };

  // ------------------------------------------------------------------
  // Self (editable) mode actions
  // ------------------------------------------------------------------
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

  // ------------------------------------------------------------------
  // Other-user (view) mode friend actions
  // ------------------------------------------------------------------
  const handleFriendAction = async (action: 'send' | 'accept' | 'decline' | 'remove') => {
    setActingOn(action);
    try {
      if (action === 'send') {
        await api.sendFriendRequest(userId);
      } else if (action === 'accept' || action === 'decline') {
        const pp = publicProfile;
        if (!pp?.friendship_id) throw new Error('No pending request to respond to');
        await api.respondToFriendRequest(pp.friendship_id, action === 'accept' ? 'accepted' : 'declined');
      } else if (action === 'remove') {
        // No dedicated remove endpoint; decline any pending request.
        const pp = publicProfile;
        if (pp?.friendship_id) {
          await api.respondToFriendRequest(pp.friendship_id, 'declined');
        }
      }
      onFriendChange?.();
      // Refresh the public card so the button state flips.
      const refreshed = await api.getPublicTravelerProfile(userId);
      setPublicProfile(refreshed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Friend action failed');
    } finally {
      setActingOn(null);
    }
  };

  const badges = profile?.trust_badges ?? publicProfile?.trust_badges;

  // ------------------------------------------------------------------
  // Render
  // ------------------------------------------------------------------
  if (!open) return null;

  const isViewMode = !editable;
  const pp = publicProfile;
  const locked = isViewMode && Boolean(pp?.profile_locked);
  const isFriend = isViewMode ? Boolean(pp?.is_friend) : true;
  const friendshipStatus = isViewMode ? pp?.friendship_status ?? null : null;

  return (
    <div className="fixed inset-0 z-[70] bg-ink-900/60 backdrop-blur-sm flex items-stretch sm:items-center justify-center">
      <div className="bg-sand-50 w-full sm:max-w-md h-full sm:h-auto sm:max-h-[92vh] sm:rounded-2xl overflow-y-auto shadow-2xl flex flex-col">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 bg-white border-b border-ink-100">
          <span className="text-sm font-bold text-ink-900">
            {editable ? 'My Traveler Profile' : 'Traveler Profile'}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="p-1.5 rounded-lg text-ink-400 hover:bg-sand-100"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-4">
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 size={28} className="animate-spin text-terracotta-500" />
            </div>
          ) : editable ? (
            <EditableView
              profile={profile}
              error={error}
              bio={bio}
              setBio={setBio}
              homeCity={homeCity}
              setHomeCity={setHomeCity}
              gender={gender}
              setGender={setGender}
              styles={styles}
              setStyles={setStyles}
              languages={languages}
              setLanguages={setLanguages}
              badges={badges}
              editing={editing}
              setEditing={setEditing}
              saving={saving}
              save={save}
              verifyPhone={verifyPhone}
              toggle={toggle}
            />
          ) : (
            <ViewView
              publicProfile={pp}
              error={error}
              locked={locked}
              isFriend={isFriend}
              friendshipStatus={friendshipStatus}
              actingOn={actingOn}
              onSendFriendRequest={() => handleFriendAction('send')}
              onAccept={() => handleFriendAction('accept')}
              onDecline={() => handleFriendAction('decline')}
              onRemove={() => handleFriendAction('remove')}
              userId={userId}
            />
          )}
        </div>
      </div>
    </div>
  );
}

// ========================================================================
// Self (editable) view
// ========================================================================

function EditableView({
  profile,
  error,
  bio,
  setBio,
  homeCity,
  setHomeCity,
  gender,
  setGender,
  styles,
  setStyles,
  languages,
  setLanguages,
  badges,
  editing,
  setEditing,
  saving,
  save,
  verifyPhone,
  toggle,
}: {
  profile: TravelerProfile | null;
  error: string | null;
  bio: string;
  setBio: (v: string) => void;
  homeCity: string;
  setHomeCity: (v: string) => void;
  gender: string;
  setGender: (v: string) => void;
  styles: string[];
  setStyles: (v: string[]) => void;
  languages: string[];
  setLanguages: (v: string[]) => void;
  badges: { email_verified?: boolean; phone_verified?: boolean; id_verified?: boolean } | undefined;
  editing: boolean;
  setEditing: (v: boolean) => void;
  saving: boolean;
  save: () => void;
  verifyPhone: () => void;
  toggle: (list: string[], setList: (v: string[]) => void, value: string) => void;
}) {
  if (!profile) {
    return (
      <div className="flex items-center justify-center py-16 text-ink-400 text-sm">
        {error || 'Profile not found.'}
      </div>
    );
  }

  return (
    <div className="space-y-4">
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

      <div className="flex flex-wrap gap-1.5">
        <Badge email={badges?.email_verified} />
        <Badge phone={badges?.phone_verified} />
        <Badge id={badges?.id_verified} />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Stat icon={<Compass size={14} />} label="Trips Joined" value={profile.completed_trips_count} />
        <Stat icon={<ShieldCheck size={14} />} label="Trips Hosted" value={profile.hosted_trips_count} />
      </div>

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

      <div>
        <p className="text-[11px] uppercase tracking-wider font-semibold text-ink-400 mb-1.5 inline-flex items-center gap-1">
          <LanguagesIcon size={12} /> Languages Spoken
        </p>
        {editing ? (
          <ChipPicker options={LANGUAGE_SUGGESTIONS} selected={languages} onToggle={(v) => toggle(languages, setLanguages, v)} />
        ) : profile.languages.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {profile.languages.map((l) => (
              <span key={l} className="text-[11.5px] font-medium px-2 py-0.5 rounded-full bg-[#FFF4EA] text-[#C25E12] border border-[#FFC99A]">
                {l}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-[12px] text-ink-400">No languages added yet.</p>
        )}
      </div>

      {error && <p className="text-[11.5px] text-terracotta-600 break-words">{error}</p>}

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
    </div>
  );
}

// ========================================================================
// Other-user (view) view — privacy-gated
// ========================================================================

function ViewView({
  publicProfile,
  error,
  locked,
  isFriend,
  friendshipStatus,
  actingOn,
  onSendFriendRequest,
  onAccept,
  onDecline,
  onRemove,
  userId,
}: {
  publicProfile: ProfilePrivacyResponse | null;
  error: string | null;
  locked: boolean;
  isFriend: boolean;
  friendshipStatus: 'pending' | 'accepted' | 'declined' | null;
  actingOn: string | null;
  onSendFriendRequest: () => void;
  onAccept: () => void;
  onDecline: () => void;
  onRemove: () => void;
  userId: string;
}) {
  if (error) {
    return (
      <div className="flex items-center justify-center py-16 text-[12px] text-terracotta-600 text-center">
        {error}
      </div>
    );
  }
  if (!publicProfile) {
    return (
      <div className="flex items-center justify-center py-16 text-ink-400 text-sm">
        Profile not found.
      </div>
    );
  }

  const pendingOutgoing = friendshipStatus === 'pending';
  const canRespond = friendshipStatus === 'pending' && !isFriend;
  const busy = actingOn !== null;

  return (
    <div className="space-y-4">
      {/* Identity */}
      <div className="flex items-center gap-3">
        <div className="relative shrink-0">
          <Avatar
            name={publicProfile.display_name}
            src={publicProfile.avatar_url ?? undefined}
            size="lg"
          />
          {!publicProfile.avatar_url && (
            <span className="absolute -right-1 -bottom-1 bg-white border border-ink-200 rounded-full text-[10px] font-bold text-ink-900 px-1.5">
              ?
            </span>
          )}
        </div>
        <div className="min-w-0">
          <p className="text-base font-bold text-ink-900 truncate">{publicProfile.display_name}</p>
          <p className="text-[12.5px] text-ink-500 flex items-center gap-1">
            {isFriend ? (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-forest-500" /> Following
              </>
            ) : pendingOutgoing ? (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" /> Requested
              </>
            ) : null}
          </p>
        </div>
      </div>

      {/* Lock notice */}
      {locked && (
        <div className="rounded-xl border border-amber-100 bg-amber-50 px-4 py-3">
          <div className="flex items-start gap-2">
            <ShieldAlert size={16} className="shrink-0 text-amber-600 mt-0.5" />
            <div className="text-sm text-amber-800 leading-relaxed">
              <p className="font-semibold">Full profile &amp; direct messaging locked</p>
              <p className="text-[12px] mt-1">
                Follow this traveler to view their home city, bio, travel styles and
                languages. Email &amp; phone numbers are always kept private.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Trust badges (always safe to show) */}
      <div className="flex flex-wrap gap-1.5">
        {Boolean(publicProfile.trust_badges?.email_verified) && (
          <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
            <Mail size={11} /> Email Verified
          </span>
        )}
        {Boolean(publicProfile.trust_badges?.phone_verified) && (
          <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
            <Phone size={11} /> Phone Verified
          </span>
        )}
        {Boolean(publicProfile.trust_badges?.id_verified) && (
          <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
            <BadgeCheck size={11} /> ID Verified
          </span>
        )}
      </div>

      {/* Unlocked safe profile fields */}
      {!locked && (
        <div className="space-y-3">
          {publicProfile.home_city && (
            <div className="flex items-center gap-2 px-4 py-2 rounded-xl border border-ink-100 bg-white">
              <MapPin size={14} className="shrink-0 text-terracotta-500" />
              <span className="text-sm text-ink-700">{publicProfile.home_city}</span>
            </div>
          )}
          {publicProfile.bio && (
            <p className="px-4 py-2 text-[13px] text-ink-600 leading-relaxed break-words">
              {publicProfile.bio}
            </p>
          )}
          {publicProfile.travel_styles?.length && (
            <div className="px-4">
              <p className="text-[11px] uppercase tracking-wider font-semibold text-ink-400 mb-1.5 inline-flex items-center gap-1">
                <Compass size={12} /> Travel Style
              </p>
              <div className="flex flex-wrap gap-1.5">
                {publicProfile.travel_styles.map((s) => (
                  <span key={s} className="text-[11.5px] font-medium px-2 py-0.5 rounded-full bg-terracotta-50 text-terracotta-700 border border-terracotta-200">
                    {s}
                  </span>
                ))}
              </div>
            </div>
          )}
          {publicProfile.languages?.length && (
            <div className="px-4">
              <p className="text-[11px] uppercase tracking-wider font-semibold text-ink-400 mb-1.5 inline-flex items-center gap-1">
                <LanguagesIcon size={12} /> Languages Spoken
              </p>
              <div className="flex flex-wrap gap-1.5">
                {publicProfile.languages.map((l) => (
                  <span key={l} className="text-[11.5px] font-medium px-2 py-0.5 rounded-full bg-[#FFF4EA] text-[#C25E12] border border-[#FFC99A]">
                    {l}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-col sm:flex-row gap-2 pt-1">
        {locked ? (
          <Button
            size="sm"
            onClick={onSendFriendRequest}
            disabled={busy || pendingOutgoing}
            className="flex-1 sm:flex-1 justify-center"
          >
            {busy ? (
              <Loader2 size={14} className="mr-2 animate-spin" />
            ) : pendingOutgoing ? (
              <>
                <Clock size={14} className="mr-1.5" /> Requested
              </>
            ) : (
              <>
                <UserPlus size={14} className="mr-1.5" /> Follow
              </>
            )}
          </Button>
        ) : (
          <>
            {canRespond ? (
              <div className="flex gap-1 flex-1">
                <Button size="sm" onClick={onAccept} disabled={busy} className="flex-1 bg-forest-600 text-white">
                  <UserCheck size={14} className="mr-1.5" /> Accept Follow Request
                </Button>
                <Button size="sm" variant="outline" onClick={onDecline} disabled={busy} className="flex-1">
                  <UserX size={14} className="mr-1.5" /> Decline
                </Button>
              </div>
            ) : null}
            <Button
              size="sm"
              onClick={onRemove}
              disabled={busy || !isFriend}
              className="flex-1 sm:flex-1"
            >
              {isFriend ? (
                <>
                  <MessageCircle size={14} className="mr-1.5" /> Following · Message
                </>
              ) : (
                <>
                  <RefreshCw size={14} className="mr-1.5" /> Remove
                </>
              )}
            </Button>
          </>
        )}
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
