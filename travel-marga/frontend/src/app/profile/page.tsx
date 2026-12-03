'use client';

import React, { useCallback, useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/avatar';
import { uploadMedia } from '@/lib/services/upload-service';
import {
  Image as ImageIcon,
  ImageMinus,
  Plus,
  X,
  User,
  Loader2,
  ShieldCheck,
  Compass,
  CheckCircle,
  AlertCircle,
  Info,
} from 'lucide-react';

type Toast = {
  id: string;
  type: 'success' | 'info' | 'error';
  title: string;
  message?: string;
};

function initials(name: string): string {
  return name
    .split(' ')
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase() || '?';
}

export default function ProfilePage() {
  const router = useRouter();
  const { user: authUser, logout } = useAuth();
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    if (typeof window !== 'undefined' && authUser) {
      const savedUser = localStorage.getItem('travel-marga_user');
      if (savedUser) {
        try {
          const parsed = JSON.parse(savedUser);
          if (parsed.avatar_url) setAvatarPreview(parsed.avatar_url);
        } catch {}
      }
    }
  }, [authUser]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('travel-marga_toast');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.title) {
            setToasts((prev) => [...prev, { id: Date.now().toString(), ...parsed }]);
          }
          localStorage.removeItem('travel-marga_toast');
        }
      } catch {}
    }
  }, []);

  const showToast = useCallback((type: Toast['type'], title: string, message?: string) => {
    const id = Date.now().toString();
    setToasts((prev) => [...prev, { id, type, title, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleAvatarChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const { url } = await uploadMedia(file);
      setAvatarPreview(url);
      if (typeof window !== 'undefined' && authUser) {
        const current = JSON.parse(localStorage.getItem('travel-marga_user') || '{}');
        localStorage.setItem(
          'travel-marga_user',
          JSON.stringify({ ...current, avatar_url: url }),
        );
      }
      showToast('success', 'Profile updated successfully', 'Your photo has been updated.');
    } catch (err) {
      console.error('Avatar upload failed:', err);
      setAvatarPreview(URL.createObjectURL(file));
      showToast('error', 'Upload failed', 'Could not upload your photo.');
    } finally {
      setUploading(false);
    }
  }, [authUser, showToast]);

  const removeAvatar = useCallback(() => {
    setAvatarPreview(null);
    if (typeof window !== 'undefined' && authUser) {
      const current = JSON.parse(localStorage.getItem('travel-marga_user') || '{}');
      localStorage.setItem(
        'travel-marga_user',
        JSON.stringify({ ...current, avatar_url: undefined }),
      );
    }
    showToast('success', 'Profile updated successfully', 'Profile photo removed.');
  }, [authUser, showToast]);

  const userName = authUser?.display_name || 'Traveler';
  const userEmail = authUser?.email || '';
  const userAvatar = avatarPreview || authUser?.avatar_url || undefined;

  const pillButton = ({
    children,
    onClick,
    active,
    variant = 'terracotta',
  }: {
    children: React.ReactNode;
    onClick: () => void;
    active: boolean;
    variant?: 'terracotta' | 'forest' | 'amber';
  }) => {
    const colorMap = {
      terracotta: 'bg-terracotta-500 text-white border-terracotta-500 hover:bg-terracotta-600',
      forest: 'bg-forest-500 text-white border-forest-500 hover:bg-forest-600',
      amber: 'bg-amber-500 text-white border-amber-500 hover:bg-amber-600',
    };
    return (
      <button
        onClick={onClick}
        className={`flex items-center justify-center gap-2 rounded-xl px-6 py-3 font-serif font-bold text-sm text-ink-700 border-2 transition-all duration-200 active:scale-95 shadow-sm ${
          active
            ? colorMap[variant]
            : 'border-ink-200 bg-white hover:bg-sand-100 hover:border-terracotta-200'
        }`}
      >
        {children}
      </button>
    );
  };

  const sectionCard = (children: React.ReactNode) => (
    <div className="glass-card overflow-hidden">{children}</div>
  );

  const sectionHeader = (title: string, subtitle: string, icon: React.ReactNode) => (
    <div className="px-6 py-5 border-b border-#ECE5D8 bg-white">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-terracotta-50 flex items-center justify-center border border-terracotta-100">
          {icon}
        </div>
        <div>
          <h3 className="font-serif font-bold text-xl text-ink-900">{title}</h3>
          <p className="text-xs text-ink-500">{subtitle}</p>
        </div>
      </div>
    </div>
  );

  const toastIcon = (type: Toast['type']) => {
    if (type === 'success') return <CheckCircle size={16} className="text-forest-600" />;
    if (type === 'error') return <AlertCircle size={16} className="text-terracotta-600" />;
    return <Info size={16} className="text-amber-600" />;
  };

  const toastColor = (type: Toast['type']) => {
    if (type === 'success') return 'bg-forest-50 border-forest-100 text-forest-800';
    if (type === 'error') return 'bg-terracotta-50 border-terracotta-100 text-terracotta-800';
    return 'bg-amber-50 border-amber-100 text-amber-800';
  };

  return (
    <div className="min-h-screen bg-white text-ink-900 selection:bg-terracotta-50 selection:text-forest-500">
      {/* Toast Notifications at Bottom */}
      <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-3 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-3 px-5 py-4 rounded-xl border shadow-card ${
              toastColor(t.type)
            } transition-all duration-300 transform hover:scale-105`}
          >
            <div className="flex-shrink-0 mt-0.5">{toastIcon(t.type)}</div>
            <div className="flex flex-col min-w-0">
              <h4 className="font-serif font-bold text-sm text-ink-900">{t.title}</h4>
              {t.message && (
                <p className="text-xs text-ink-500 mt-0.5 leading-relaxed">{t.message}</p>
              )}
            </div>
            <button
              onClick={() => dismissToast(t.id)}
              className="ml-2 flex-shrink-0 p-1 text-ink-400 hover:text-ink-700 active:scale-95 transition-all"
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <header className="mb-8 flex items-center justify-between">
          <div>
            <h1 className="font-serif text-4xl font-bold text-ink-900 tracking-tight">My Profile</h1>
            <p className="text-ink-500 text-base mt-1">Your travel identity and account details.</p>
          </div>
          <div className="flex items-center gap-3">
            <Badge
              variant="forest"
              className="px-4 py-2 rounded-xl text-xs font-serif font-bold bg-white/85 backdrop-blur-sm-sm"
            >
              <ShieldCheck size={12} className="mr-1.5 text-white" />
              Verified Traveler
            </Badge>
            <Button
              variant="outline"
              size="sm"
              onClick={() => router.push('/profile/edit')}
              className="rounded-xl px-5 py-2.5 text-sm font-serif font-bold text-ink-700 hover:bg-terracotta-50 hover:text-terracotta-600 border-#D6CFC2 active:scale-95 transition-all"
            >
              <Plus size={14} className="mr-1.5" /> Edit Details
            </Button>
          </div>
        </header>

        {sectionCard(
          <div className="p-6">
            {sectionHeader('Profile', 'Your travel identity and account details', <User size={16} className="text-terracotta-500" />)}
            <div className="px-6 py-6">
              <div className="flex flex-col items-center gap-6 mb-8">
                <div className="relative group">
                  {userAvatar ? (
                    <div className="relative">
                      <img
                        src={userAvatar}
                        alt="Avatar"
                        className="w-32 h-32 rounded-full object-cover border-6 border-white shadow-card transition-all duration-300"
                      />
                      <button
                        onClick={removeAvatar}
                        className="absolute -right-3 -bottom-3 bg-forest-500 text-white rounded-full p-2.5 opacity-0 group-hover:opacity-100 transition-opacity active:scale-95"
                        aria-label="Remove avatar"
                      >
                        <ImageMinus size={16} />
                      </button>
                    </div>
                  ) : (
                    <div className="w-32 h-32 rounded-full bg-sand-100 flex items-center justify-center text-7xl text-ink-400 border-5 border-dashed border-ink-200 shadow-subtle transition-all duration-300">
                      {initials(userName)}
                    </div>
                  )}
                  <label
                    onClick={() => document.getElementById('profile-photo-input')?.click()}
                    className="mt-5 flex items-center gap-2 cursor-pointer text-sm font-serif font-bold text-terracotta-600 underline-offset-4 hover:underline active:scale-95 transition-all"
                  >
                    <ImageIcon size={16} className="text-terracotta-500" />
                    {uploading ? <Loader2 size={14} className="animate-spin" /> : 'Change photo'}
                  </label>
                  <input
                    id="profile-photo-input"
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarChange}
                    className="hidden"
                    disabled={uploading}
                  />
                </div>
                <div className="text-center">
                  <h2 className="font-serif font-bold text-3xl text-ink-900">{userName}</h2>
                  <p className="text-[10px] font-serif font-bold uppercase tracking-widest text-terracotta-600">
                    Verified Traveler
                  </p>
                  <p className="text-ink-500 text-sm">{userEmail}</p>
                </div>
                <div className="w-full flex flex-wrap gap-2 justify-center">
                  {pillButton({
                    children: <> <User size={14} className="mr-1" /> Edit Profile </>,
                    onClick: () => router.push('/profile/edit'),
                    active: false,
                  })}
                  {pillButton({
                    children: <> <Compass size={14} className="mr-1" /> Go to Dashboard </>,
                    onClick: () => router.push('/dashboard'),
                    active: false,
                    variant: 'forest',
                  })}
                  {pillButton({
                    children: <> <X size={14} className="mr-1" /> Sign Out </>,
                    onClick: () => {
                      logout();
                      window.location.href = '/login?from=logout';
                    },
                    active: false,
                    variant: 'terracotta',
                  })}
                </div>
              </div>

              <div className="mt-8 grid grid-cols-3 gap-3 border-t border-#ECE5D8 pt-6">
                <div className="text-center p-3 rounded-xl bg-white border border-ink-200 transition-all duration-300 hover:bg-sand-100">
                  <div className="text-2xl font-serif font-bold text-ink-900">100%</div>
                  <div className="text-[10px] font-serif font-bold uppercase tracking-wider text-ink-400">Complete</div>
                </div>
                <div className="text-center p-3 rounded-xl bg-white border border-ink-200 transition-all duration-300 hover:bg-sand-100">
                  <div className="text-2xl font-serif font-bold text-ink-900">0</div>
                  <div className="text-[10px] font-serif font-bold uppercase tracking-wider text-ink-400">Trips</div>
                </div>
                <div className="text-center p-3 rounded-xl bg-white border border-ink-200 transition-all duration-300 hover:bg-sand-100">
                  <div className="text-2xl font-serif font-bold text-ink-900">5</div>
                  <div className="text-[10px] font-serif font-bold uppercase tracking-wider text-ink-400">Countries</div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}




