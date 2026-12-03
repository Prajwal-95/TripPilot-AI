'use client';

import { useState, useCallback, useEffect } from 'react';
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
  const { login, isAuthenticated, isReady } = useAuth();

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

  useEffect(
    () => {
      if (isReady && isAuthenticated) {
        router.replace(redirectTo);
      }
    },
    [isReady, isAuthenticated, redirectTo, router]
  );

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

      <div className="my-4 border-t border-#ECE5D8" />

      <div>
        <button
          type="button"
          className="flex w-full items-center justify-center gap-2 rounded-xl border-1.5 border-#D6CFC2 bg-white px-3 py-2.5 text-sm font-medium text-ink-900 transition-colors hover:bg-sand-100"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
          </svg>
          <span>Continue with Google</span>
        </button>
        <p className="mt-1.5 text-center text-xs font-medium text-ink-500">Coming soon</p>
      </div>

      <p className="mt-3 text-center text-xs text-ink-500">
        Don&apos;t have an account?{' '}
        <Link href="/register" className="font-medium text-terracotta-500 hover:underline underline-offset-2">
          Sign up
        </Link>
      </p>
    </div>
  );
}

