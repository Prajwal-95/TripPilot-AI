'use client';

import { useRouter } from 'next/navigation';
import { Upload, Moon, Bell, Lock, HelpCircle, LogOut, User, MapPin, Globe, CreditCard } from 'lucide-react';

interface UserProfileProps {
  name: string;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  onLogout: () => void;
  onOpenNotificationSettings?: () => void;
}

export function UserProfile({
  name,
  settingsOpen,
  setSettingsOpen,
  onLogout,
  onOpenNotificationSettings,
}: UserProfileProps) {
  const router = useRouter();
  const initial = name.charAt(0).toUpperCase();

  return (
    <div className="mt-auto relative">
      <button
        onClick={() => setSettingsOpen(!settingsOpen)}
        className="bg-white border border-ink-200 rounded-xl p-3 flex items-center gap-2 w-full text-left hover:bg-sand-100 transition-colors"
      >
        <span className="rounded-full p-[3px] bg-terracotta-500 shadow-card">
          <span className="w-8 h-8 rounded-full bg-terracotta-500 flex items-center justify-center text-white font-bold text-sm shadow-card">
            {initial}
          </span>
        </span>
        <div className="text-sm min-w-0">
          <div className="font-serif font-bold text-base text-ink-900 tracking-tight truncate">{name}</div>
          <span className="bg-terracotta-50 text-terracotta-600 text-[10px] font-bold uppercase px-2 py-0.5 rounded-xl shadow-subtle inline-block mt-1 tracking-wider">
            Premium
          </span>
        </div>
      </button>

      {settingsOpen && (
        <div className="absolute bottom-20 left-4 w-64 z-50 bg-white border border-ink-200 rounded-xl shadow-card p-3">
          <ul className="space-y-1 text-sm">
            <li className="flex items-center gap-2 px-3 py-2 rounded-xl text-ink-700 hover:bg-terracotta-50 hover:text-terracotta-600 cursor-pointer transition-colors">
              <Upload size={16} className="text-terracotta-500" /> Upload Profile Picture
            </li>
            <li className="flex items-center gap-2 px-3 py-2 rounded-xl text-ink-700 hover:bg-terracotta-50 hover:text-terracotta-600 cursor-pointer transition-colors">
              <Moon size={16} className="text-ink-500" /> Appearance Settings
            </li>
            <li
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-ink-700 hover:bg-terracotta-50 hover:text-terracotta-600 cursor-pointer transition-colors"
              onClick={() => {
                setSettingsOpen(false);
                onOpenNotificationSettings?.();
              }}
            >
              <Bell size={16} className="text-terracotta-500" /> Notification Preferences
            </li>
            <li className="flex items-center gap-2 px-3 py-2 rounded-xl text-ink-700 hover:bg-terracotta-50 hover:text-terracotta-600 cursor-pointer transition-colors">
              <Lock size={16} className="text-ink-500" /> Password & Security
            </li>
            <li className="flex items-center gap-2 px-3 py-2 rounded-xl text-ink-700 hover:bg-terracotta-50 hover:text-terracotta-600 cursor-pointer transition-colors">
              <HelpCircle size={16} className="text-ink-500" /> Help & Documentation
            </li>
            <li className="flex items-center gap-2 px-3 py-2 rounded-xl text-ink-700 hover:bg-terracotta-50 hover:text-terracotta-600 cursor-pointer transition-colors" onClick={() => router.push('/profile/edit')}>
              <User className="text-terracotta-500" size={16} /> <span className="text-terracotta-600 font-medium">Edit Profile</span>
            </li>
            <li
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-terracotta-600 hover:bg-terracotta-50 hover:text-terracotta-700 cursor-pointer transition-colors"
              onClick={onLogout}
            >
              <LogOut size={16} className="text-terracotta-500" /> <span className="font-medium">Log Out</span>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}


