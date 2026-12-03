'use client';

import { Navbar } from '@/components/layout/navbar';
import { Toast } from './Toast';

type Tab = 'trips' | 'expenses' | 'travel-buddy' | 'vault' | 'subscriptions';

interface DashboardLayoutProps {
  activeTab: Tab;
  setActiveTab: (tab: Tab) => void;
  name: string;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  toast: string;
  children: React.ReactNode;
}

export function DashboardLayout({ toast, children }: DashboardLayoutProps) {
  return (
    <div className="min-h-screen bg-white flex flex-col">
      <Navbar />
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">{children}</main>
      <Toast toast={toast} />
    </div>
  );
}