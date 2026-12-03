'use client';

import { useCallback, useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { useAuthStore } from '@/lib/store';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { uploadMedia } from '@/lib/services/upload-service';
import {
  User,
  MapPin,
  Globe,
  Lock,
  HelpCircle,
  X,
  ArrowLeft,
  ImageMinus,
  Loader2,
} from 'lucide-react';

export default function EditProfilePage() {
  const router = useRouter();
  const { user: authUser, login } = useAuth();
  const setUser = useAuthStore((s) => s.setUser);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    nickname: authUser?.display_name || '',
    email: authUser?.email || '',
    phone: '',
    homeBase: '',
    homeCurrency: 'USD',
    homeLanguage: 'en',
  });

  useEffect(() => {
    let savedExtra: any = null;
    if (typeof window !== 'undefined') {
      try {
        savedExtra = JSON.parse(localStorage.getItem('travel-marga_profile_extra') || 'null');
      } catch {}
    }

    if (authUser) {
      setFormData((prev) => ({
        ...prev,
        nickname: authUser.display_name || prev.nickname,
        email: authUser.email || prev.email,
        phone: savedExtra?.phone ?? prev.phone,
        homeBase: savedExtra?.homeBase ?? prev.homeBase,
        homeCurrency: savedExtra?.homeCurrency ?? prev.homeCurrency,
        homeLanguage: savedExtra?.homeLanguage ?? prev.homeLanguage,
      }));
    }
  }, [authUser]);

  const handleAvatarChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const { url } = await uploadMedia(file);
      setAvatarPreview(url);
    } catch (err) {
      console.error('Avatar upload failed:', err);
      const fallbackUrl = URL.createObjectURL(file);
      setAvatarPreview(fallbackUrl);
    } finally {
      setUploading(false);
    }
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('travel-marga_auth_token') : null;
      const updatedUser = {
        ...authUser,
        display_name: formData.nickname,
        email: formData.email,
        avatar_url: avatarPreview ?? authUser?.avatar_url ?? undefined,
      } as any;

      if (token) {
        login(updatedUser, token);
      } else {
        setUser(updatedUser);
        if (typeof window !== 'undefined') {
          localStorage.setItem('travel-marga_user', JSON.stringify(updatedUser));
        }
      }

      const extraProfile = {
        phone: formData.phone,
        homeBase: formData.homeBase,
        homeCurrency: formData.homeCurrency,
        homeLanguage: formData.homeLanguage,
      };
      if (typeof window !== 'undefined') {
        localStorage.setItem('travel-marga_profile_extra', JSON.stringify(extraProfile));
        localStorage.setItem(
          'travel-marga_toast',
          JSON.stringify({
            type: 'success',
            title: 'Profile updated successfully',
            message: 'Your details have been saved.',
          }),
        );
      }
      router.push('/dashboard');
    } catch (err) {
      console.error('Save failed:', err);
    } finally {
      setSaving(false);
    }
  };

  const initials = (name: string): string => {
    return name
      .split(' ')
      .map((n) => n[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || '?';
  };

  return (
    <div className="min-h-screen bg-white">
      {/* Header */}
      <header className="bg-white border-b border-#ECE5D8 sticky top-0 z-100">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => router.push('/profile')}
              className="flex items-center gap-2 text-ink-700 hover:text-terracotta-600 active:scale-95 transition-transform duration-100"
            >
              <ArrowLeft size={16} /> Back
            </Button>
            <h1 className="font-serif text-xl font-bold text-ink-900">Edit Profile</h1>
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-20">
        <form onSubmit={handleSave} className="space-y-8">
          {/* Profile Photo */}
          <Card variant="elevated" className="p-6">
            <div className="flex flex-col md:flex-row md:items-center gap-6">
              <div className="relative flex items-center gap-4">
                <div className="relative">
                  {(avatarPreview || authUser?.avatar_url) && (
                    <img
                      src={avatarPreview || authUser!.avatar_url!}
                      alt="Profile"
                      className="w-32 h-32 rounded-full object-cover border-4 border-white shadow-card"
                    />
                  )}
                  {!avatarPreview && !authUser?.avatar_url && (
                    <div className="w-32 h-32 rounded-full bg-sand-100 flex items-center justify-center text-5xl text-ink-400 border-4 border-dashed border-ink-200">
                      {initials(formData.nickname)}
                    </div>
                  )}
                  <button
                    onClick={() => document.getElementById('profile-photo-input')?.click()}
                    className="absolute -right-2 -bottom-2 bg-terracotta-500 text-white rounded-full p-2 hover:bg-terracotta-600 active:scale-95 transition-all duration-150 shadow-card focus:outline-none focus:ring-2 focus:ring-terracotta-300"
                    aria-label="Change photo"
                  >
                    <ImageMinus size={16} />
                  </button>
                </div>
                <input
                  id="profile-photo-input"
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarChange}
                  className="hidden"
                  disabled={uploading}
                />
                {uploading && <Loader2 size={14} className="animate-spin text-white" />}
              </div>
              <div className="flex-1 space-y-2">
                <label className="text-sm font-semibold text-ink-700">Profile Photo</label>
                <p className="text-xs text-ink-500">
                  Upload a photo to personalize your profile. Supported formats: JPG, PNG.
                </p>
              </div>
            </div>
          </Card>

          {/* Name & Contact */}
          <Card variant="elevated" className="p-6">
            <div className="flex items-center gap-3 mb-4">
              <User size={18} className="text-terracotta-500" />
              <h2 className="text-lg font-serif font-bold text-ink-900">Name &amp; Contact</h2>
            </div>
            <p className="text-xs text-ink-500 mb-6">
              Used for booking confirmations and calendar syncs.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label className="text-xs font-semibold text-ink-700 uppercase tracking-wider">
                  Preferred Name / Nickname
                </label>
                <input
                  type="text"
                  value={formData.nickname}
                  onChange={(e) => setFormData({ ...formData, nickname: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl input-fill focus:ring-2 focus:ring-forest-500 focus:border-forest-500 outline-none transition-all"
                  placeholder="e.g. Rohan"
                />
              </div>
              <div className="space-y-2">
                <label className="text-xs font-semibold text-ink-700 uppercase tracking-wider">
                  Email Address
                </label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl input-fill focus:ring-2 focus:ring-forest-500 focus:border-forest-500 outline-none transition-all"
                  placeholder="you@example.com"
                />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <label className="text-xs font-semibold text-ink-700 uppercase tracking-wider">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl input-fill focus:ring-2 focus:ring-forest-500 focus:border-forest-500 outline-none transition-all"
                  placeholder="+91 98765 43210"
                />
              </div>
            </div>
          </Card>

          {/* Home Base / Departure City */}
          <Card variant="elevated" className="p-6">
            <div className="flex items-center gap-3 mb-4">
              <MapPin size={18} className="text-terracotta-500" />
              <h2 className="text-lg font-serif font-bold text-ink-900">Home Base / Departure City</h2>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-semibold text-ink-700 uppercase tracking-wider">
                Primary Airport(s)
              </label>
              <input
                type="text"
                value={formData.homeBase}
                onChange={(e) => setFormData({ ...formData, homeBase: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl input-fill focus:ring-2 focus:ring-forest-500 focus:border-forest-500 outline-none transition-all"
                placeholder="e.g. DEL, BOM, JFK"
              />
            </div>
            <p className="text-xs text-ink-500 mt-2">
              Helps Travel Buddy know where your trips start and finish.
            </p>
          </Card>

          {/* Home Currency & Language */}
          <Card variant="elevated" className="p-6">
            <div className="flex items-center gap-3 mb-4">
              <Globe size={18} className="text-terracotta-500" />
              <h2 className="text-lg font-serif font-bold text-ink-900">Home Currency &amp; Language</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label className="text-xs font-semibold text-ink-700 uppercase tracking-wider">
                  Home Currency
                </label>
                <select
                  value={formData.homeCurrency}
                  onChange={(e) => setFormData({ ...formData, homeCurrency: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl input-fill focus:ring-2 focus:ring-forest-500 focus:border-forest-500 outline-none transition-all"
                >
                  <option value="USD">USD — US Dollar</option>
                  <option value="EUR">EUR — Euro</option>
                  <option value="GBP">GBP — British Pound</option>
                  <option value="INR">INR — Indian Rupee</option>
                  <option value="JPY">JPY — Japanese Yen</option>
                  <option value="CAD">CAD — Canadian Dollar</option>
                  <option value="AUD">AUD — Australian Dollar</option>
                  <option value="SGD">SGD — Singapore Dollar</option>
                </select>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-semibold text-ink-700 uppercase tracking-wider">
                  Language
                </label>
                <select
                  value={formData.homeLanguage}
                  onChange={(e) => setFormData({ ...formData, homeLanguage: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl input-fill focus:ring-2 focus:ring-forest-500 focus:border-forest-500 outline-none transition-all"
                >
                  <option value="en">English</option>
                  <option value="es">Español</option>
                  <option value="fr">Français</option>
                  <option value="de">Deutsch</option>
                  <option value="ja">日本語</option>
                  <option value="hi">हिन्दी</option>
                </select>
              </div>
            </div>
            <p className="text-xs text-ink-500 mt-2">
              For clear pricing, estimates, and local translations.
            </p>
          </Card>

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row gap-4 justify-end pt-6 pb-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => router.push('/profile')}
              disabled={saving}
              className="px-6 py-3 text-ink-700 hover:bg-terracotta-50 active:scale-95 transition-all duration-150"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="terracotta"
              disabled={saving}
              className="px-8 py-3 flex items-center justify-center gap-2 active:scale-95 transition-all duration-150 shadow-card"
            >
              {saving ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Saving…
                </>
              ) : (
                <>
                  <Lock size={16} /> Save Changes
                </>
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}



