import { createServerClient as createSupabaseServerClient } from "@supabase/ssr"

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

export async function createServerClient(cookies: { get(name: string): string | undefined }) {
  return createSupabaseServerClient(supabaseUrl as string, supabaseAnonKey as string, {
    cookies: {
      get(name: string) {
        return cookies.get(name)
      },
      set() {},
      remove() {},
    },
  })
}
