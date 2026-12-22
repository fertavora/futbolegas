import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { getSupabaseAuthCookieOptions } from '@/lib/supabaseAuthCookie'
import { supabaseServerFetch } from '@/lib/supabaseLog'
import { getSupabaseAnonKey, getSupabaseServerUrl } from '@/lib/supabaseServerUrl'

export async function createClient() {
  const cookieStore = await cookies()
  const cookieOptions = getSupabaseAuthCookieOptions()

  return createServerClient(
    getSupabaseServerUrl(),
    getSupabaseAnonKey(),
    {
      global: { fetch: supabaseServerFetch },
      ...(cookieOptions ? { cookieOptions } : {}),
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing
            // user sessions.
          }
        },
      },
    }
  )
}