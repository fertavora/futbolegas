import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseServerUrl } from '@/lib/supabaseServerUrl';
import { pushInfo } from '@/lib/pushLog';

/** Cliente de servidor para las RPC de push. Nunca se importa en el cliente. */
export function clienteServiceRole(): SupabaseClient | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!key) {
    pushInfo('envío omitido: falta SUPABASE_SERVICE_ROLE_KEY');
    return null;
  }
  return createClient(getSupabaseServerUrl(), key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
