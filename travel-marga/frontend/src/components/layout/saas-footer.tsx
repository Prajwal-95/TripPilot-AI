'use client';

import Link from 'next/link';
import { Mail, MapPin } from 'lucide-react';
import { BrandWordmark } from '@/components/travel-marga/brand-wordmark';

/**
 * Shared editorial SaaS footer used across /dashboard, /about and /contact.
 *
 * Crisp pure-white surface, bold jet-black brand, orange + forest-green accents,
 * quick links and Team Travel Marga contact details.
 */
export function SaasFooter({ className = '' }: { className?: string }) {
  const year = new Date().getFullYear();
  return (
    <footer className={`border-t border-neutral-200 bg-white ${className}`}>
      <div className="mx-auto w-full max-w-7xl px-6 py-10 lg:px-10">
        <div className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
          <div className="max-w-sm">
            <Link href="/dashboard" className="inline-flex items-center gap-2">
              <BrandWordmark compact subtitle={false} />
            </Link>
            <p className="mt-3 text-sm font-medium leading-relaxed text-neutral-600">
              Team Travel Marga — making collaborative, safe, AI-powered travel effortless.
            </p>
            <div className="mt-4 space-y-1.5 text-sm text-neutral-700">
              <a
                href="mailto:travelmarga1@gmail.com"
                className="inline-flex items-center gap-2 font-semibold text-neutral-900 hover:text-orange-600 transition-colors"
              >
                <Mail size={15} className="text-orange-600" /> travelmarga1@gmail.com
              </a>
              <p className="inline-flex items-center gap-2">
                <MapPin size={15} className="text-emerald-600" /> Belagavi, Karnataka, India
              </p>
            </div>
          </div>

          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-10 gap-y-2 text-sm sm:grid-cols-3">
            <Link href="/dashboard" className="text-neutral-600 hover:text-orange-600 transition-colors">Dashboard</Link>
            <Link href="/about" className="text-neutral-600 hover:text-orange-600 transition-colors">About Us</Link>
            <Link href="/contact" className="text-neutral-600 hover:text-orange-600 transition-colors">Contact</Link>
            <Link href="/community" className="text-neutral-600 hover:text-orange-600 transition-colors">Community Hub</Link>
            <Link href="/trips/new" className="text-neutral-600 hover:text-orange-600 transition-colors">Create Trip</Link>
            <Link href="/offline" className="text-neutral-600 hover:text-orange-600 transition-colors">Offline Survival Guide</Link>
          </nav>
        </div>

        <div className="mt-8 flex flex-col gap-2 border-t border-neutral-100 pt-6 text-xs text-neutral-500 sm:flex-row sm:items-center sm:justify-between">
          <p>© {year} Team Travel Marga. All rights reserved.</p>
          <p className="font-medium text-neutral-600">Built with care in Belagavi, India.</p>
        </div>
      </div>
    </footer>
  );
}