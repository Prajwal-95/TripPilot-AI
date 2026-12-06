'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Compass, LayoutDashboard, User, Settings, Menu, X, MessageCircle } from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { BrandWordmark } from '@/components/travel-marga/brand-wordmark';

type NavLink = { href: string; label: string; icon: React.ReactNode };

export function Navbar({ className = '' }: { className?: string }) {
  const { isAuthenticated } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Single, ordered navigation. `Home` is always first and `Contact` last.
  // The redundant Sign Out, Dark Mode toggle, and "+ Create Trip" controls now
  // live on /profile and in the Home hero respectively — not in the navbar.
  const navLinks: NavLink[] = isAuthenticated
    ? [
        { href: '/dashboard', label: 'Home', icon: <LayoutDashboard size={16} /> },
        { href: '/about', label: 'About Us', icon: null },
        { href: '/community', label: 'World Chat', icon: <MessageCircle size={16} /> },
        { href: '/profile', label: 'Profile', icon: <User size={16} /> },
        { href: '/settings', label: 'Settings', icon: <Settings size={16} /> },
        { href: '/contact', label: 'Contact', icon: null },
      ]
    : [
        { href: '/about', label: 'About Us', icon: null },
        { href: '/contact', label: 'Contact', icon: null },
      ];

  return (
    <>
      <nav
        className={`sticky top-0 z-[1000] w-full bg-white/85 dark:bg-[#0B253C]/85 backdrop-blur-md border-b border-ink-200 dark:border-ocean-400/15 shadow-sm ${className}`}
      >
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            {/* Logo */}
            <Link href={isAuthenticated ? '/dashboard' : '/'} className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-ocean-500 flex items-center justify-center text-white shadow-card">
                <Compass size={18} />
              </div>
              <BrandWordmark compact subtitle={false} />
            </Link>

            {/* Desktop nav */}
            <div className="hidden lg:flex items-center gap-2">
              {navLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium text-ink-700 dark:text-ink-200 hover:bg-ocean-500/10 hover:text-ocean-700 transition-colors"
                >
                  {link.icon}
                  {link.label}
                </Link>
              ))}
              {!isAuthenticated && (
                <>
                  <Link
                    href="/login"
                    className="px-4 py-2 rounded-xl border border-ink-200 text-ink-700 text-sm font-semibold hover:bg-sand-100 transition-colors"
                  >
                    Sign in
                  </Link>
                  <Link
                    href="/register"
                    className="px-4 py-2 rounded-xl bg-terracotta-500 text-white text-sm font-semibold hover:bg-terracotta-600 transition-colors shadow-card"
                  >
                    Get started
                  </Link>
                </>
              )}
            </div>

            {/* Mobile toggle */}
            <button
              className="lg:hidden p-2 text-ink-700 hover:bg-sand-100 rounded-xl transition-colors"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
      </nav>

      {/* Mobile drawer */}
      <div
        className={`fixed inset-0 z-[1001] lg:hidden ${mobileMenuOpen ? 'visible' : 'invisible pointer-events-none'} transition-opacity duration-300`}
        aria-hidden={!mobileMenuOpen}
      >
        <div
          className="fixed inset-0 bg-ink-900/30 backdrop-blur-sm"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
        <aside
          className="fixed inset-y-0 right-0 z-[1002] w-full max-w-xs bg-white dark:bg-[#0B253C] border-l border-ink-200 dark:border-ocean-400/15 shadow-card p-6"
          aria-label="Navigation menu"
          aria-hidden={!mobileMenuOpen}
        >
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-ocean-500 flex items-center justify-center text-white shadow-card">
                <Compass size={18} />
              </div>
              <BrandWordmark compact subtitle={false} />
            </div>
            <button
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="p-2 text-ink-500 hover:bg-sand-100 rounded-xl"
            >
              <X size={20} />
            </button>
          </div>
          <nav className="space-y-1">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-ink-700 hover:bg-terracotta-50 hover:text-terracotta-600 transition-colors"
              >
                {link.icon}
                {link.label}
              </Link>
            ))}
            {!isAuthenticated && (
              <>
                <Link
                  href="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-center px-4 py-2.5 rounded-xl border border-ink-200 text-ink-700 text-sm font-semibold hover:bg-sand-100 transition-colors"
                >
                  Sign in
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-center px-4 py-2.5 rounded-xl bg-terracotta-500 text-white text-sm font-semibold hover:bg-terracotta-600 transition-colors shadow-card"
                >
                  Get started
                </Link>
              </>
            )}
          </nav>
        </aside>
      </div>
    </>
  );
}