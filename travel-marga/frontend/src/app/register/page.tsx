'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useAuth } from '@/context/auth-context'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Plane } from 'lucide-react'

export default function RegisterPage() {
  const router = useRouter()
  const { register } = useAuth()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(false)

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (password !== confirm) {
      setError('Passwords do not match')
      return
    }
    try {
      setIsLoading(true)
      await register(email, fullName, password)
      router.replace('/dashboard')
    } catch (err: any) {
      setError(err?.message || 'Registration failed')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-white px-4 sm:px-6 lg:px-8">
      <div className="w-full max-w-md">
        <Card variant="elevated" className="p-8 sm:p-10">
          <div className="text-center mb-8">
            <div className="flex justify-center mb-4">
              <div className="w-10 h-10 rounded-xl bg-terracotta-500 flex items-center justify-center text-white shadow-card">
                <Plane className="h-5 w-5" />
              </div>
            </div>
            <h1 className="font-serif text-3xl font-bold text-ink-900 tracking-tight">Create your account</h1>
            <p className="mt-2 text-sm text-ink-500">Join Travel Marga to start planning your trips</p>
          </div>

          <form onSubmit={onSubmit} className="space-y-5">
            <div className="space-y-2">
              <label htmlFor="fullName" className="block text-sm font-medium text-ink-700">
                Full name
              </label>
              <input
                id="fullName"
                type="text"
                autoComplete="name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-xl input-fill px-3.5 py-2.5 text-sm text-ink-900 placeholder-ink-500 focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-forest-500 transition-all duration-200"
                placeholder="Ana Sharma"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="email" className="block text-sm font-medium text-ink-700">
                Email address
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl input-fill px-3.5 py-2.5 text-sm text-ink-900 placeholder-ink-500 focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-forest-500 transition-all duration-200"
                placeholder="you@example.com"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="password" className="block text-sm font-medium text-ink-700">
                Password
              </label>
              <input
                id="password"
                type="password"
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl input-fill px-3.5 py-2.5 text-sm text-ink-900 placeholder-ink-500 focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-forest-500 transition-all duration-200"
                placeholder="••••••••"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="confirm" className="block text-sm font-medium text-ink-700">
                Confirm password
              </label>
              <input
                id="confirm"
                type="password"
                autoComplete="new-password"
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="w-full rounded-xl input-fill px-3.5 py-2.5 text-sm text-ink-900 placeholder-ink-500 focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-forest-500 transition-all duration-200"
                placeholder="••••••••"
              />
            </div>

            {error && (
              <p className="rounded-xl border border-terracotta-200 bg-terracotta-50 px-3 py-2 text-xs text-terracotta-800">
                {error}
              </p>
            )}

            <Button type="submit" variant="terracotta" size="lg" className="w-full" disabled={isLoading}>
              {isLoading ? 'Creating account...' : 'Create account'}
            </Button>
          </form>

          <p className="mt-8 text-center text-sm text-ink-500">
            Already have an account?{' '}
            <Link
              href="/login"
              className="text-terracotta-500 hover:text-terracotta-600 font-medium transition-colors"
            >
              Sign in
            </Link>
          </p>
        </Card>
      </div>
    </main>
  )
}
