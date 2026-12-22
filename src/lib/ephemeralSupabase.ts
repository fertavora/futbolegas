import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { getSupabaseServerUrl } from '@/lib/supabaseServerUrl';

/** Cliente anónimo de un solo uso. No guarda sesión en el proceso del servidor. */
export function createEphemeralClient() {
  return createClient(
    getSupabaseServerUrl(),
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    }
  );
}
