'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createBrowserClient } from '@/lib/supabase'

export default function AuthCallback() {
  const router = useRouter()
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const supabase = createBrowserClient()

    async function handleCallback() {
      try {
        const { searchParams } = new URL(window.location.href)
        const code = searchParams.get('code')
        const error = searchParams.get('error')
        const errorDescription = searchParams.get('error_description')

        if (error) {
          console.error('Supabase auth error:', error, errorDescription)
          router.replace('/login?error=' + encodeURIComponent(errorDescription || error))
          return
        }

        if (code) {
          const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)
          if (exchangeError) {
            console.error('Supabase session exchange error:', exchangeError)
            router.replace('/login?error=' + encodeURIComponent(exchangeError.message))
            return
          }
        }

        router.replace('/dashboard')
      } catch (err) {
        console.error('Auth callback error:', err)
        router.replace('/login?error=callback_failed')
      } finally {
        setLoading(false)
      }
    }

    handleCallback()
  }, [router])

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <div className="text-center">
          <p className="text-ink-900">Signing you in...</p>
        </div>
      </div>
    )
  }

  return null
}
