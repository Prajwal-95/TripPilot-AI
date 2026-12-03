'use client'

import { createContext, useContext, useEffect, useState, useCallback } from 'react'
import type { User } from '@/types/api'
import {
  signUp,
  signIn,
  signOut,
  getCurrentUser,
  updateProfile,
  type AuthUser,
} from '@/lib/supabase'
import { useAuthStore } from '@/lib/store'

interface AuthContextType {
  user: User | null
  isAuthenticated: boolean
  isReady: boolean
  isLoading: boolean
  login: (email: string, password: string) => Promise<void>
  register: (email: string, displayName: string, password: string) => Promise<void>
  logout: () => Promise<void>
  updateUserProfile: (updates: {
    display_name?: string
    avatar_url?: string | null
    bio?: string | null
    preferred_currency?: string
    timezone?: string
  }) => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUserState] = useState<User | null>(null)
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [isReady, setIsReady] = useState(false)
  const [isLoading, setIsLoading] = useState(true)

  const setUser = useAuthStore((s) => s.setUser)

  const clearSession = useCallback(() => {
    setUserState(null)
    setIsAuthenticated(false)
    setUser(null)
  }, [setUser])

  useEffect(() => {
    let mounted = true

    async function initAuth() {
      try {
        const authUser = await getCurrentUser()
        if (mounted && authUser) {
          setUserState({
            id: authUser.id,
            email: authUser.email,
            display_name: authUser.display_name,
            avatar_url: authUser.avatar_url ?? undefined,
            preferred_currency: 'USD',
            timezone: 'UTC',
          })
          setUser({
            id: authUser.id,
            email: authUser.email,
            display_name: authUser.display_name,
            avatar_url: authUser.avatar_url ?? undefined,
          })
          setIsAuthenticated(true)
        }
      } catch {
        // No valid session
      } finally {
        if (mounted) {
          setIsLoading(false)
          setIsReady(true)
        }
      }
    }

    initAuth()

    return () => {
      mounted = false
    }
  }, [setUser])

  const handleLogin = useCallback(
    async (email: string, password: string) => {
      setIsLoading(true)
      try {
        const signInResult = await signIn({ email, password })
        if (signInResult?.user) {
          const authUser = await getCurrentUser()
          if (authUser) {
            const userObj: User = {
              id: authUser.id,
              email: authUser.email,
              display_name: authUser.display_name,
              avatar_url: authUser.avatar_url ?? undefined,
              preferred_currency: 'USD',
              timezone: 'UTC',
            }
            setUserState(userObj)
            setUser(userObj)
            setIsAuthenticated(true)
          }
        }
      } finally {
        setIsLoading(false)
      }
    },
    [setUser]
  )

  const handleRegister = useCallback(
    async (email: string, displayName: string, password: string) => {
      setIsLoading(true)
      try {
        const signUpResult = await signUp({ email, password, displayName })
        if (signUpResult?.user) {
          const authUser = await getCurrentUser()
          if (authUser) {
            const userObj: User = {
              id: authUser.id,
              email: authUser.email,
              display_name: authUser.display_name,
              avatar_url: authUser.avatar_url ?? undefined,
              preferred_currency: 'USD',
              timezone: 'UTC',
            }
            setUserState(userObj)
            setUser(userObj)
            setIsAuthenticated(true)
          }
        }
      } finally {
        setIsLoading(false)
      }
    },
    [setUser]
  )

  const handleLogout = useCallback(async () => {
    try {
      await signOut()
    } finally {
      clearSession()
    }
  }, [clearSession])

  const handleUpdateProfile = useCallback(
    async (updates: {
      display_name?: string
      avatar_url?: string | null
      bio?: string | null
      preferred_currency?: string
      timezone?: string
    }) => {
      const updated = await updateProfile(updates)
      const userObj: User = {
        id: updated.id,
        email: updated.email,
        display_name: updated.display_name,
        avatar_url: updated.avatar_url,
        preferred_currency: updated.preferred_currency,
        timezone: updated.timezone,
      }
      setUserState(userObj)
      setUser(userObj)
    },
    [setUser]
  )

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated,
        isReady,
        isLoading,
        login: handleLogin,
        register: handleRegister,
        logout: handleLogout,
        updateUserProfile: handleUpdateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider')
  return ctx
}
