'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { useTheme } from '@/context/theme-context';
import { api } from '@/lib/api-client';
import { Navbar } from '@/components/layout/navbar';
import { FollowersFollowingModal } from '@/components/profile/FollowersFollowingModal';
import type { FollowMeResponse, TravelerProfile } from '@/types/api';
import {
  User,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Compass,
  Languages as LanguagesIcon,
  Image as ImageIcon,
  ImageMinus,
  Plus,
  Loader2,
  CheckCircle,
  AlertCircle,
  X,
  BadgeCheck,
  Moon,
  Sun,
} from 'lucide-react';

// Stable default so the modal's `initialData` prop reference doesn't churn on
// every render while `followsData` is still null (which would otherwise cause
// an infinite re-render loop in FollowersFollowingModal).
const DEFAULT_FOLLOWS: FollowMeResponse = {
  followers_count: 0,
  following_count: 0,
  followers: [],
  following: [],
  pending_requests: [],
};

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

type Banner = { type: 'success' | 'error'; text: string };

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
 * Resize + compress an uploaded image on an HTML canvas so it can be persisted
 * as a compact ``data:image/jpeg;base64,...`` data-URI (~25-45 KB). A data-URI
 * survives navigation (unlike an ephemeral ``blob:`` object URL), so the avatar
 * is still there when the user leaves /profile and comes back.
 */
async function compressImage(file: File, max = 192, quality = 0.8): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('decode failed'));
    el.src = dataUrl;
  });
  const longest = Math.max(img.width, img.height) || 1;
  const scale = Math.min(1, max / longest);
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  // White background so transparent PNGs don't turn black as JPEG.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', quality);
}

// Dual-layer persistence: a per-user localStorage cache is an instant fallback
// so the avatar never flashes "PB" or disappears while the server responds (or
// if a GET is slow / fails). The server profile is always the source of truth.
const AVATAR_CACHE_PREFIX = 'travel-marga_avatar_';
function readCachedAvatar(userId?: string | null): string | null {
  if (!userId || typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(AVATAR_CACHE_PREFIX + userId);
  } catch {
    return null;
  }
}
function writeCachedAvatar(userId: string | null | undefined, dataUrl: string | null): void {
  if (!userId || typeof window === 'undefined') return;
  try {
    if (dataUrl) localStorage.setItem(AVATAR_CACHE_PREFIX + userId, dataUrl);
    else localStorage.removeItem(AVATAR_CACHE_PREFIX + userId);
  } catch {
    /* storage unavailable — non-fatal */
  }
}

export default function ProfilePage() {
  const router = useRouter();
  const { user: authUser, isReady, isAuthenticated, isLoading, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [profile, setProfile] = useState<TravelerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [followsData, setFollowsData] = useState<FollowMeResponse | null>(null);
  const [followsLoading, setFollowsLoading] = useState(false);
  const [followModalOpen, setFollowModalOpen] = useState(false);

  // Editable draft fields.
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [homeCity, setHomeCity] = useState('');
  const [gender, setGender] = useState('');
  const [styles, setStyles] = useState<string[]>([]);
  const [languages, setLanguages] = useState<string[]>([]);
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');

  useEffect(() => {
    if (isReady && !isAuthenticated && !isLoading) {
      router.replace('/login');
    }
  }, [isReady, isAuthenticated, isLoading, router]);

  const showBanner = useCallback((type: Banner['type'], text: string) => {
    setBanner({ type, text });
    window.setTimeout(() => setBanner(null), 5000);
  }, []);

  const hydrate = useCallback((p: TravelerProfile) => {
    setProfile(p);
    setDisplayName(p.display_name || authUser?.display_name || '');
    setBio(p.bio ?? '');
    setHomeCity(p.home_city ?? '');
    setGender(p.gender ?? '');
    setStyles(p.travel_styles ?? []);
    setLanguages(p.languages ?? []);
    setEmergencyName(p.emergency_contact_name ?? '');
    setEmergencyPhone(p.emergency_contact_phone ?? '');
    // Server value wins; fall back to the per-user cache, then the auth avatar.
    const resolved = p.avatar_url || readCachedAvatar(authUser?.id) || authUser?.avatar_url || null;
    setAvatarPreview(resolved);
    // Keep the cache warm so a reload/navigation shows it instantly.
    if (p.avatar_url) writeCachedAvatar(authUser?.id, p.avatar_url);
  }, [authUser]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getMyTravelerProfile()
      .then((p) => {
        if (active) hydrate(p);
      })
      .catch((err) => {
        // Even on failure, fall back to the auth identity so the page renders.
        if (!active) return;
        console.error('Failed to load traveler profile:', err);
        setDisplayName(authUser?.display_name || '');
        setAvatarPreview(authUser?.avatar_url ?? null);
        showBanner('error', 'Could not load your full profile. Showing account info only.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser?.id]);

  // Instant cache hydration — paint the cached avatar immediately on mount/reload
  // so the initials ("PB") never flash while the server profile is still loading.
  useEffect(() => {
    if (!authUser?.id) return;
    const cached = readCachedAvatar(authUser.id);
    if (cached) setAvatarPreview((prev) => prev ?? cached);
  }, [authUser?.id]);

  // Load the owner-only followers / following / private requests feed.
  const loadFollows = useCallback(async () => {
    if (!authUser?.id) return;
    setFollowsLoading(true);
    try {
      const data = await api.getMyFollows();
      setFollowsData(data);
    } catch (err) {
      console.error('Failed to load follow feed:', err);
    } finally {
      setFollowsLoading(false);
    }
  }, [authUser?.id]);

  useEffect(() => {
    loadFollows();
  }, [loadFollows]);

  const toggle = (list: string[], setList: (v: string[]) => void, value: string) => {
    setList(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
  };

  // ---- Photo upload: never submits a form, never navigates away ----
  const handleAvatarChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      // Reset the input so selecting the same file again re-triggers change.
      e.target.value = '';
      if (!file) return;
      setUploading(true);
      setBanner(null);
      try {
        // Compress on a canvas → persistent 192x192 JPEG data-URI (~15-25 KB).
        const dataUrl = await compressImage(file);
        setAvatarPreview(dataUrl); // instant preview
        // Persist via PUT /api/v1/profiles/me and stay on /profile.
        const updated = await api.updateMyTravelerProfile({ avatar_url: dataUrl });
        // Verify the server actually stored + echoed the avatar back.
        if (!updated || updated.avatar_url !== dataUrl) {
          throw new Error(
            'Server did not confirm the new photo (avatar_url missing in response).',
          );
        }
        setProfile(updated);
        setAvatarPreview(updated.avatar_url);
        // Dual-layer cache: per-user localStorage (instant fallback) + auth state.
        writeCachedAvatar(authUser?.id, updated.avatar_url);
        if (typeof window !== 'undefined') {
          try {
            const current = JSON.parse(localStorage.getItem('travel-marga_user') || '{}');
            localStorage.setItem(
              'travel-marga_user',
              JSON.stringify({ ...current, avatar_url: updated.avatar_url }),
            );
          } catch {
            /* storage unavailable — non-fatal */
          }
        }
        showBanner('success', 'Profile photo updated!');
      } catch (err) {
        console.error('Avatar upload failed:', err);
        // Surface the exact failure instead of swallowing it silently.
        const msg = err instanceof Error ? err.message : String(err);
        const detail = /avatar|profile|relation|column|uuid|value too long|invalid/i.test(msg)
          ? msg
          : `Could not upload your photo. ${msg}`.trim();
        showBanner('error', detail || 'Could not upload your photo. Please try again.');
      } finally {
        setUploading(false);
      }
    },
    [authUser?.id, showBanner],
  );

  const removeAvatar = useCallback(async () => {
    setUploading(true);
    setBanner(null);
    try {
      const updated = await api.updateMyTravelerProfile({ avatar_url: null });
      setProfile(updated);
      setAvatarPreview(null);
      writeCachedAvatar(authUser?.id, null);
      showBanner('success', 'Profile photo removed.');
    } catch (err) {
      console.error('Avatar removal failed:', err);
      showBanner('error', 'Could not remove your photo. Please try again.');
    } finally {
      setUploading(false);
    }
  }, [authUser?.id, showBanner]);

  const handleSave = useCallback(async () => {
    setSaving(true);
    setBanner(null);
    try {
      const updated = await api.updateMyTravelerProfile({
        display_name: displayName.trim() || undefined,
        // Include the current avatar so Save never overwrites it with null/"".
        // ``undefined`` is dropped by JSON.stringify → exclude_unset keeps the
        // stored value untouched when there is no photo.
        avatar_url: avatarPreview || undefined,
        bio: bio.trim() || null,
        home_city: homeCity.trim() || null,
        gender: gender || null,
        travel_styles: styles,
        languages,
        emergency_contact_name: emergencyName.trim() || null,
        emergency_contact_phone: emergencyPhone.trim() || null,
      });
      setProfile(updated);
      if (updated.avatar_url) setAvatarPreview(updated.avatar_url);
      showBanner('success', 'Profile saved successfully.');
    } catch (err) {
      console.error('Save failed:', err);
      showBanner('error', err instanceof Error ? err.message : 'Could not save your profile.');
    } finally {
      setSaving(false);
    }
  }, [displayName, avatarPreview, bio, homeCity, gender, styles, languages, emergencyName, emergencyPhone, showBanner]);

  if (!isReady || isLoading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-terracotta-500" />
      </div>
    );
  }

  const userName = displayName || authUser?.display_name || 'Traveler';
  const userEmail = authUser?.email || '';
  const userAvatar = avatarPreview || authUser?.avatar_url || undefined;
  const badges = profile?.trust_badges;

  const sectionCard = 'rounded-2xl border border-ink-200 bg-white shadow-subtle overflow-hidden';
  const sectionHeader = (title: string, subtitle: string, icon: React.ReactNode) => (
    <div className="flex items-center gap-3 px-6 py-4 border-b border-ink-100 bg-sand-50">
      <div className="w-10 h-10 rounded-xl bg-terracotta-50 border border-terracotta-100 flex items-center justify-center">
        {icon}
      </div>
      <div>
        <h3 className="font-serif font-bold text-lg text-ink-900 leading-tight">{title}</h3>
        <p className="text-xs text-ink-500">{subtitle}</p>
      </div>
    </div>
  );

  const chip = (label: string, active: boolean, onClick: () => void, tone: 'orange' | 'green' | 'sky' = 'orange') => {
    const activeMap = {
      orange: 'bg-terracotta-500 text-white border-terracotta-500',
      green: 'bg-forest-500 text-white border-forest-500',
      sky: 'bg-[#15803D] text-white border-[#116B33]',
    };
    return (
      <button
        key={label}
        type="button"
        onClick={onClick}
        aria-pressed={active}
        className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
          active ? activeMap[tone] : 'bg-white text-ink-600 border-ink-200 hover:border-terracotta-300 hover:text-terracotta-700'
        }`}
      >
        {label}
      </button>
    );
  };

  return (
    <div className="min-h-screen bg-white text-ink-900 flex flex-col">
      <Navbar />

      {/* Compact editorial page header */}
      <section className="w-full border-b border-ink-100 bg-gradient-to-r from-sand-50 via-white to-terracotta-50/40">
        <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h1 className="font-serif text-3xl sm:text-4xl font-bold tracking-tight text-ink-900">
                My Profile
              </h1>
              <p className="mt-1.5 text-sm sm:text-base text-ink-500">
                Your travel identity, account details, and verified badges — all in one place.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-full bg-forest-50 border border-forest-100 px-4 py-2 text-xs font-serif font-bold text-forest-700">
              <ShieldCheck size={14} className="text-forest-600" /> Verified Traveler
            </span>
          </div>
        </div>
      </section>

      {/* Success / error banner */}
      {banner && (
        <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 lg:px-8 pt-6">
          <div
            role="status"
            className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
              banner.type === 'success'
                ? 'bg-forest-50 border-forest-100 text-forest-800'
                : 'bg-terracotta-50 border-terracotta-100 text-terracotta-800'
            }`}
          >
            {banner.type === 'success' ? <CheckCircle size={16} /> : <AlertCircle size={16} />}
            <span className="flex-1">{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              aria-label="Dismiss"
              className="p-0.5 text-current/70 hover:text-current"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 sm:px-6 lg:px-8 py-8">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-6 h-6 animate-spin text-terracotta-500" />
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left column: identity + account + photo */}
            <div className="lg:col-span-1 space-y-6">
              <div className={sectionCard}>
                {sectionHeader('Account', 'Your signed-in identity', <User size={18} className="text-terracotta-500" />)}
                <div className="px-6 py-6 flex flex-col items-center text-center">
                  <div className="relative group">
                    {userAvatar ? (
                      <div className="relative">
                        <img
                          src={userAvatar}
                          alt="Avatar"
                          className="w-28 h-28 rounded-full object-cover border-4 border-white shadow-card"
                        />
                        <button
                          type="button"
                          onClick={removeAvatar}
                          disabled={uploading}
                          className="absolute -right-2 -bottom-2 bg-forest-500 text-white rounded-full p-2 opacity-0 group-hover:opacity-100 transition-opacity active:scale-95 disabled:opacity-50"
                          aria-label="Remove avatar"
                        >
                          <ImageMinus size={15} />
                        </button>
                      </div>
                    ) : (
                      <div className="w-28 h-28 rounded-full bg-sand-100 flex items-center justify-center text-4xl text-ink-400 border-4 border-dashed border-ink-200">
                        {initials(userName)}
                      </div>
                    )}
                    {uploading && (
                      <div className="absolute inset-0 flex items-center justify-center rounded-full bg-white/70">
                        <Loader2 className="w-6 h-6 animate-spin text-terracotta-500" />
                      </div>
                    )}
                  </div>

                  {/* Upload trigger — type="button" so it never submits / navigates */}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                    className="mt-4 inline-flex items-center gap-2 rounded-xl bg-terracotta-500 hover:bg-terracotta-600 disabled:opacity-60 px-4 py-2 text-sm font-semibold text-white transition-colors active:scale-95"
                  >
                    {uploading ? <Loader2 size={15} className="animate-spin" /> : <ImageIcon size={15} />}
                    {uploading ? 'Uploading…' : userAvatar ? 'Change photo' : 'Add photo'}
                  </button>
                  <input
                    ref={fileInputRef}
                    id="profile-photo-input"
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarChange}
                    className="hidden"
                    disabled={uploading}
                  />

                  <h2 className="mt-4 font-serif font-bold text-2xl text-ink-900">{userName}</h2>
                  <p className="text-[10px] font-serif font-bold uppercase tracking-widest text-terracotta-600 mt-1">
                    Verified Traveler
                  </p>
                  <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-ink-500 break-all">
                    <Mail size={13} className="shrink-0" /> {userEmail}
                  </p>

                  {/* Instagram-style stats bar */}
                  <div
                    className="mt-4 flex items-center justify-center gap-4 border-t border-ink-100 pt-3"
                    role="group"
                    aria-label="Follower and following counts"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setFollowModalOpen(true);
                      }}
                      className="flex flex-col items-center gap-1 text-sm font-medium text-ink-700 hover:text-terracotta-600 transition-colors"
                      aria-label="View your followers"
                    >
                      <span className="font-bold text-ink-900 tabular-nums">
                        {followsData?.followers_count ?? 0}
                      </span>{' '}
                      <span>Followers</span>
                    </button>
                    <span className="w-px h-4 bg-ink-200 shrink-0" />
                    <button
                      type="button"
                      onClick={() => {
                        setFollowModalOpen(true);
                      }}
                      className="flex flex-col items-center gap-1 text-sm font-medium text-ink-700 hover:text-terracotta-600 transition-colors"
                      aria-label="View who you follow"
                    >
                      <span className="font-bold text-ink-900 tabular-nums">
                        {followsData?.following_count ?? 0}
                      </span>{' '}
                      <span>Following</span>
                    </button>
                    {followsData?.pending_requests.length && followsData.pending_requests.length > 0 && (
                      <>
                        <span className="w-px h-4 bg-ink-200 shrink-0" />
                        <span className="flex items-center gap-1 text-[11px] font-bold text-terracotta-700 bg-terracotta-50 px-2 py-0.5 rounded-full border border-terracotta-200">
                          • {followsData.pending_requests.length} Requests
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Trust badges */}
                <div className="px-6 pb-6">
                  <div className="flex flex-wrap gap-1.5 justify-center">
                    <Badge on={badges?.email_verified} icon={<Mail size={11} />} label="Email Verified" />
                    <Badge on={badges?.phone_verified} icon={<Phone size={11} />} label="Phone Verified" />
                    <Badge on={badges?.id_verified} icon={<BadgeCheck size={11} />} label="ID Verified" />
                  </div>
                </div>

                {/* Stats */}
                <div className="grid grid-cols-2 gap-3 border-t border-ink-100 px-6 py-5">
                  <Stat icon={<Compass size={14} />} label="Trips Joined" value={profile?.completed_trips_count ?? 0} />
                  <Stat icon={<ShieldCheck size={14} />} label="Trips Hosted" value={profile?.hosted_trips_count ?? 0} />
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
                  aria-pressed={theme === 'dark'}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-ink-200 bg-white px-4 py-2.5 text-sm font-medium text-ink-700 hover:bg-sand-50 transition-colors"
                >
                  {theme === 'dark' ? <Sun size={16} className="text-terracotta-500" /> : <Moon size={16} className="text-forest-600" />}
                  {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
                </button>
                <button
                  type="button"
                  onClick={() => router.push('/settings')}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-ink-200 bg-white px-4 py-2.5 text-sm font-medium text-ink-700 hover:bg-sand-50 transition-colors"
                >
                  Account Settings
                </button>
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    window.location.href = '/login?from=logout';
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-terracotta-200 bg-terracotta-50 px-4 py-2.5 text-sm font-medium text-terracotta-600 hover:bg-terracotta-100 transition-colors"
                >
                  Sign Out
                </button>
              </div>
            </div>

            {/* Right column: traveler profile details */}
            <div className="lg:col-span-2 space-y-6">
              <div className={sectionCard}>
                {sectionHeader('Traveler Profile', 'Bio, home base & travel preferences', <Compass size={18} className="text-forest-600" />)}
                <div className="px-6 py-6 space-y-5">
                  <div>
                    <label className="block text-sm font-medium text-ink-700 mb-1.5">Display Name</label>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Your name"
                      className="w-full rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-sm text-ink-900 focus:border-forest-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-ink-700 mb-1.5">Bio</label>
                    <textarea
                      value={bio}
                      onChange={(e) => setBio(e.target.value.slice(0, 300))}
                      placeholder="Tell co-travelers about yourself (max 300 chars)"
                      rows={3}
                      className="w-full rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-sm text-ink-900 focus:border-forest-500 focus:outline-none resize-none"
                    />
                    <p className="text-[11px] text-ink-400 mt-1 text-right">{bio.length}/300</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-ink-700 mb-1.5 inline-flex items-center gap-1.5">
                        <MapPin size={14} className="text-terracotta-500" /> Home City
                      </label>
                      <input
                        type="text"
                        value={homeCity}
                        onChange={(e) => setHomeCity(e.target.value)}
                        placeholder="e.g. Bengaluru, India"
                        className="w-full rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-sm text-ink-900 focus:border-forest-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-ink-700 mb-1.5">Gender (optional)</label>
                      <select
                        value={gender}
                        onChange={(e) => setGender(e.target.value)}
                        className="w-full rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-sm text-ink-900 focus:border-forest-500 focus:outline-none"
                      >
                        <option value="">Prefer not to say</option>
                        {GENDERS.map((g) => (
                          <option key={g} value={g}>
                            {g.replace('_', ' ')}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-ink-700 mb-2 inline-flex items-center gap-1.5">
                      <Compass size={14} className="text-terracotta-500" /> Travel Styles
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {STYLE_SUGGESTIONS.map((s) => chip(s, styles.includes(s), () => toggle(styles, setStyles, s)))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-ink-700 mb-2 inline-flex items-center gap-1.5">
                      <LanguagesIcon size={14} className="text-terracotta-500" /> Languages Spoken
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {LANGUAGE_SUGGESTIONS.map((l) => chip(l, languages.includes(l), () => toggle(languages, setLanguages, l), 'sky'))}
                    </div>
                  </div>
                </div>
              </div>

              <div className={sectionCard}>
                {sectionHeader('Emergency Contact', 'Someone we can reach if plans change', <Phone size={18} className="text-terracotta-500" />)}
                <div className="px-6 py-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-ink-700 mb-1.5">Contact Name</label>
                    <input
                      type="text"
                      value={emergencyName}
                      onChange={(e) => setEmergencyName(e.target.value)}
                      placeholder="e.g. Alex Sharma"
                      className="w-full rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-sm text-ink-900 focus:border-forest-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-ink-700 mb-1.5">Contact Phone</label>
                    <input
                      type="tel"
                      value={emergencyPhone}
                      onChange={(e) => setEmergencyPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="w-full rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-sm text-ink-900 focus:border-forest-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => hydrate(profile!)}
                  disabled={saving}
                  className="rounded-xl border border-ink-200 bg-white px-5 py-2.5 text-sm font-medium text-ink-700 hover:bg-sand-50 transition-colors disabled:opacity-50"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving || uploading}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-forest-600 hover:bg-forest-700 disabled:opacity-60 px-6 py-2.5 text-sm font-semibold text-white shadow-card transition-colors active:scale-95"
                >
                  {saving ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle size={16} />}
                  {saving ? 'Saving…' : 'Save Profile'}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Owner-only private followers & following modal */}
      <FollowersFollowingModal
        open={followModalOpen}
        onClose={() => setFollowModalOpen(false)}
        initialData={followsData ?? DEFAULT_FOLLOWS}
        onRefresh={loadFollows}
      />
    </div>
  );
}

function Badge({ on, icon, label }: { on?: boolean; icon: React.ReactNode; label: string }) {
  if (!on) return null;
  return (
    <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
      {icon} {label}
    </span>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <div className="rounded-xl border border-ink-100 bg-white px-3 py-2 text-center">
      <p className="text-[10.5px] uppercase tracking-wider font-semibold text-ink-400 inline-flex items-center gap-1">
        {icon} {label}
      </p>
      <p className="text-xl font-bold text-ink-900 tabular-nums">{value}</p>
    </div>
  );
}