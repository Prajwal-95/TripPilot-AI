import { createBrowserClient as createSupabaseBrowserClient } from "@supabase/ssr"
import type { SupabaseClient } from "@supabase/supabase-js"

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

if (typeof window !== "undefined" && (!supabaseUrl || !supabaseAnonKey)) {
  throw new Error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY environment variables"
  )
}

// ---------------------------------------------------------------------------
// Browser cookie helpers (used by @supabase/ssr createBrowserClient)
// ---------------------------------------------------------------------------

function getCookie(name: string): string | undefined {
  if (typeof document === "undefined") return undefined
  const match = document.cookie.match(
    new RegExp(`(?:^|; )${name.replace(/([.*+?^${}()|[\]\\/])/g, "\\$1")}=([^;]*)`)
  )
  return match ? decodeURIComponent(match[1]) : undefined
}

function setCookie(name: string, value: string, options: Record<string, unknown>): void {
  if (typeof document === "undefined") return
  let cookie = `${name}=${encodeURIComponent(value)}`
  cookie += "; path=/"
  if (options.maxAge) cookie += `; max-age=${options.maxAge}`
  if (options.expires) cookie += `; expires=${new Date(options.expires as string).toUTCString()}`
  if (options.domain) cookie += `; domain=${options.domain}`
  if (options.secure) cookie += "; secure"
  if (options.sameSite) cookie += `; samesite=${options.sameSite}`
  document.cookie = cookie
}

function removeCookie(name: string): void {
  if (typeof document === "undefined") return
  document.cookie = `${name}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`
}

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string
          email: string
          display_name: string
          avatar_url: string | null
          bio: string | null
          preferred_currency: string
          timezone: string
          subscription_tier: string
          upi_id: string | null
          is_admin: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          email: string
          display_name?: string
          avatar_url?: string | null
          bio?: string | null
          preferred_currency?: string
          timezone?: string
          subscription_tier?: string
          upi_id?: string | null
          is_admin?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          email?: string
          display_name?: string
          avatar_url?: string | null
          bio?: string | null
          preferred_currency?: string
          timezone?: string
          subscription_tier?: string
          upi_id?: string | null
          is_admin?: boolean
          created_at?: string
          updated_at?: string
        }
      }
      trips: {
        Row: {
          id: string
          owner_id: string
          title: string
          destination: string
          start_date: string
          end_date: string
          travelers: number
          budget_minor: number
          currency: string
          estimated_budget_inr: number
          preferences: Json
          tags: string[]
          is_public: boolean
          forked_from_id: string | null
          fork_count: number
          deleted_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          owner_id: string
          title: string
          destination: string
          start_date: string
          end_date: string
          travelers?: number
          budget_minor?: number
          currency?: string
          estimated_budget_inr?: number
          preferences?: Json
          tags?: string[]
          is_public?: boolean
          forked_from_id?: string | null
          fork_count?: number
          deleted_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          owner_id?: string
          title?: string
          destination?: string
          start_date?: string
          end_date?: string
          travelers?: number
          budget_minor?: number
          currency?: string
          estimated_budget_inr?: number
          preferences?: Json
          tags?: string[]
          is_public?: boolean
          forked_from_id?: string | null
          fork_count?: number
          deleted_at?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      trip_members: {
        Row: {
          id: string
          trip_id: string
          user_id: string
          role: "owner" | "editor" | "viewer" | "member" | "host"
          calendar_token: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          trip_id: string
          user_id: string
          role?: "owner" | "editor" | "viewer" | "member" | "host"
          calendar_token?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          trip_id?: string
          user_id?: string
          role?: "owner" | "editor" | "viewer" | "member" | "host"
          calendar_token?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      itinerary_versions: {
        Row: {
          id: string
          trip_id: string
          version_number: number
          source: "ai" | "manual"
          is_current: boolean
          generation_meta: Json
          created_at: string
        }
        Insert: {
          id?: string
          trip_id: string
          version_number?: number
          source?: "ai" | "manual"
          is_current?: boolean
          generation_meta?: Json
          created_at?: string
        }
        Update: {
          id?: string
          trip_id?: string
          version_number?: number
          source?: "ai" | "manual"
          is_current?: boolean
          generation_meta?: Json
          created_at?: string
        }
      }
      days: {
        Row: {
          id: string
          itinerary_version_id: string
          date: string
          day_index: number
          theme: string
          version: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          itinerary_version_id: string
          date: string
          day_index?: number
          theme?: string
          version?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          itinerary_version_id?: string
          date?: string
          day_index?: number
          theme?: string
          version?: number
          created_at?: string
          updated_at?: string
        }
      }
      activities: {
        Row: {
          id: string
          day_id: string
          position: number
          name: string
          category: string
          start_time: string
          duration_min: number
          estimated_cost_minor: number
          location_name: string
          lat: number | null
          lng: number | null
          location_unverified: boolean
          notes: string
          version: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          day_id: string
          position?: number
          name: string
          category?: string
          start_time?: string
          duration_min?: number
          estimated_cost_minor?: number
          location_name?: string
          lat?: number | null
          lng?: number | null
          location_unverified?: boolean
          notes?: string
          version?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          day_id?: string
          position?: number
          name?: string
          category?: string
          start_time?: string
          duration_min?: number
          estimated_cost_minor?: number
          location_name?: string
          lat?: number | null
          lng?: number | null
          location_unverified?: boolean
          notes?: string
          version?: number
          created_at?: string
          updated_at?: string
        }
      }
      expenses: {
        Row: {
          id: string
          trip_id: string
          paid_by_user_id: string
          description: string
          amount_minor: number
          currency: string
          fx_rate: number
          category: string
          spent_on: string
          version: number
          deleted_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          trip_id: string
          paid_by_user_id: string
          description: string
          amount_minor?: number
          currency?: string
          fx_rate?: number
          category?: string
          spent_on: string
          version?: number
          deleted_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          trip_id?: string
          paid_by_user_id?: string
          description?: string
          amount_minor?: number
          currency?: string
          fx_rate?: number
          category?: string
          spent_on?: string
          version?: number
          deleted_at?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      messages: {
        Row: {
          id: string
          trip_id: string
          user_id: string
          parent_id: string | null
          body: string
          created_at: string
          updated_at: string
          deleted_at: string | null
        }
        Insert: {
          id?: string
          trip_id: string
          user_id: string
          parent_id?: string | null
          body: string
          created_at?: string
          updated_at?: string
          deleted_at?: string | null
        }
        Update: {
          id?: string
          trip_id?: string
          user_id?: string
          parent_id?: string | null
          body?: string
          created_at?: string
          updated_at?: string
          deleted_at?: string | null
        }
      }
      packing_items: {
        Row: {
          id: string
          trip_id: string
          name: string
          category: string
          quantity: number
          assigned_to: string | null
          is_packed: boolean
          packed_by: string | null
          packed_at: string | null
          created_by: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          trip_id: string
          name: string
          category?: string
          quantity?: number
          assigned_to?: string | null
          is_packed?: boolean
          packed_by?: string | null
          packed_at?: string | null
          created_by: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          trip_id?: string
          name?: string
          category?: string
          quantity?: number
          assigned_to?: string | null
          is_packed?: boolean
          packed_by?: string | null
          packed_at?: string | null
          created_by?: string
          created_at?: string
          updated_at?: string
        }
      }
      community_messages: {
        Row: {
          id: string
          sender_id: string
          sender_name: string
          sender_avatar: string | null
          message_type: "text" | "trip_invite"
          content: string
          trip_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          sender_id: string
          sender_name: string
          sender_avatar?: string | null
          message_type?: "text" | "trip_invite"
          content: string
          trip_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          sender_id?: string
          sender_name?: string
          sender_avatar?: string | null
          message_type?: "text" | "trip_invite"
          content?: string
          trip_id?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      trip_applications: {
        Row: {
          id: string
          trip_id: string
          applicant_id: string
          applicant_name: string
          applicant_email: string
          intro_message: string
          status: "pending" | "accepted" | "declined"
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          trip_id: string
          applicant_id: string
          applicant_name: string
          applicant_email: string
          intro_message?: string
          status?: "pending" | "accepted" | "declined"
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          trip_id?: string
          applicant_id?: string
          applicant_name?: string
          applicant_email?: string
          intro_message?: string
          status?: "pending" | "accepted" | "declined"
          created_at?: string
          updated_at?: string
        }
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
  }
}

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type SupabaseBrowserClient = SupabaseClient<Database>

let browserClient: SupabaseBrowserClient | null = null

export function createBrowserClient(): SupabaseBrowserClient {
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY environment variables"
    )
  }
  if (browserClient === null) {
    browserClient = createSupabaseBrowserClient<Database>(supabaseUrl, supabaseAnonKey, {
      cookies: {
        get(name: string) {
          return getCookie(name)
        },
        set(name: string, value: string, options: Record<string, unknown>) {
          setCookie(name, value, options)
        },
        remove(name: string) {
          removeCookie(name)
        },
      },
    })
  }
  return browserClient
}

export function getBrowserClient(): SupabaseBrowserClient {
  if (browserClient === null) {
    return createBrowserClient()
  }
  return browserClient
}

// ---------------------------------------------------------------------------
// Auth helpers
// ---------------------------------------------------------------------------

export interface AuthUser {
  id: string
  email: string
  display_name: string
  avatar_url: string | null
}

export async function signUp({
  email,
  password,
  displayName,
}: {
  email: string
  password: string
  displayName: string
}) {
  const supabase = getBrowserClient()
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        display_name: displayName,
      },
      emailRedirectTo: `${window.location.origin}/auth/callback`,
    },
  })
  if (error) throw error
  return data
}

export async function signIn({
  email,
  password,
}: {
  email: string
  password: string
}) {
  const supabase = getBrowserClient()
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  })
  if (error) throw error
  return data
}

export async function signOut() {
  const supabase = getBrowserClient()
  const { error } = await supabase.auth.signOut()
  if (error) throw error
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const supabase = getBrowserClient()
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()
  if (error || !user) return null

  // Fetch profile from public.profiles. Use maybeSingle() so a missing profile
  // (0 rows) is a valid state and does not raise a 400 PGRST116 error.
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle()

  if (profileError || !profile) {
    return {
      id: user.id,
      email: user.email ?? "",
      display_name: user.user_metadata?.display_name ?? "",
      avatar_url: user.user_metadata?.avatar_url ?? null,
    }
  }

  const p = profile as any // eslint-disable-line @typescript-eslint/no-explicit-any
  return {
    id: p.id,
    email: p.email,
    display_name: p.display_name,
    avatar_url: p.avatar_url,
  }
}

export async function updateProfile(updates: {
  display_name?: string
  avatar_url?: string | null
  bio?: string | null
  preferred_currency?: string
  timezone?: string
}) {
  const supabase = getBrowserClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error("Not authenticated")

  const sb = supabase as any // eslint-disable-line @typescript-eslint/no-explicit-any
  const { data, error } = await sb
    .from("profiles")
    .update(updates)
    .eq("id", user.id)
    .select()
    .single()
  if (error || !data) throw new Error(error?.message || "Failed to update profile")
  return data as any // eslint-disable-line @typescript-eslint/no-explicit-any
}
