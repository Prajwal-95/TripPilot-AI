'use client';

import { useState, useCallback } from 'react';
import Link from 'next/link';
import { Eye, EyeOff, Mail, Lock, Plane, ArrowRight } from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { useRouter, useSearchParams } from 'next/navigation';
import { BrandWordmark } from '@/components/travel-marga/brand-wordmark';

interface LoginFormProps {
  className?: string;
  onPasswordFocus?: () => void;
  onPasswordBlur?: () => void;
}

export function LoginForm({
  className,
  onPasswordFocus,
  onPasswordBlur,
}: LoginFormProps) {
  const router = useRouter();
  const { login } = useAuth();

  const searchParams = useSearchParams();
  const redirectParam = searchParams.get('redirect');
  const redirectTo =
    redirectParam && redirectParam.startsWith('/') ? redirectParam : '/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setError('');

      if (!email.trim()) {
        setError('Please enter your email address.');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        setError('Please enter a valid email address.');
        return;
      }
      if (!password) {
        setError('Please enter your password.');
        return;
      }
      if (!agreed) {
        setError('You must agree to the Terms & Conditions to continue.');
        return;
      }

      setIsLoading(true);
      try {
        await login(email, password);
        router.replace(redirectTo);
      } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
        setError(err?.message || 'Login failed. Please try again.');
      } finally {
        setIsLoading(false);
      }
    },
    [email, password, agreed, login, router, redirectTo]
  );

  return (
    <div className={`relative w-full ${className ?? ''}`}>
      <div className="mb-5">
        <div className="mb-3 flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-terracotta-500 flex items-center justify-center text-white shadow-card">
            <Plane className="h-5 w-5" aria-hidden="true" />
          </div>
          <BrandWordmark subtitle={false} />
        </div>
        <h1 className="font-serif text-xl font-bold leading-snug text-ink-900">
          Sign in to plan your next trip
        </h1>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div className="space-y-1">
          <label htmlFor="email" className="block text-xs font-medium text-ink-700">
            <Mail className="mr-1 inline h-3.5 w-3.5 text-ink-500" /> Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-xl input-fill px-3 py-2.5 text-sm text-ink-900 placeholder-ink-500 focus:border-forest-500 focus:outline-none focus:ring-2 focus:ring-forest-500/20 transition-all"
            placeholder="Email address"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label htmlFor="password" className="block text-xs font-medium text-ink-700">
              <Lock className="mr-1 inline h-3.5 w-3.5 text-ink-500" /> Password
            </label>
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-terracotta-500 hover:underline underline-offset-2"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onFocus={onPasswordFocus}
              onBlur={onPasswordBlur}
              className="w-full rounded-xl input-fill px-3 py-2.5 pr-20 text-sm text-ink-900 placeholder-ink-500 focus:border-forest-500 focus:outline-none focus:ring-2 focus:ring-forest-500/20 transition-all"
              placeholder="Password"
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-ink-500 hover:text-ink-900 focus:outline-none focus:ring-2 focus:ring-forest-500/30 transition-colors"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="flex cursor-pointer items-start gap-2.5">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-#E2D9C8 bg-[#F7F3EB] text-forest-500 focus:ring-forest-500/40 accent-forest-500"
            />
            <span className="text-xs leading-snug text-ink-500">
              I agree to the{' '}
              <Link href="/terms" className="font-medium text-forest-500 underline-offset-2 hover:underline">
                Terms &amp; Conditions
              </Link>
            </span>
          </label>
          <p className="text-xs text-ink-500">
            Request to{' '}
            <Link href="/delete-data" className="font-medium text-terracotta-600 hover:text-terracotta-700 underline-offset-2 hover:underline">
              Delete
            </Link>{' '}
            the data
          </p>
        </div>

        {error && (
          <p className="rounded-xl border border-terracotta-200 bg-terracotta-50 px-3 py-2 text-xs text-terracotta-800">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={isLoading}
          className="w-full rounded-xl bg-forest-500 hover:bg-forest-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors focus:outline-none focus:ring-2 focus:ring-forest-500/40 disabled:cursor-not-allowed disabled:opacity-70"
        >
          {isLoading ? (
            <span className="inline-flex items-center justify-center gap-2">
              Signing in <ArrowRight className="h-4 w-4 animate-spin" />
            </span>
          ) : (
            'Sign In'
          )}
        </button>
      </form>

      <p className="mt-4 text-center text-xs text-ink-500">
        Don&apos;t have an account?{' '}
        <Link href="/register" className="font-medium text-terracotta-500 hover:underline underline-offset-2">
          Sign up
        </Link>
      </p>
    </div>
  );
}

