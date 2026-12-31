import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const TOKEN_DESARROLLO = 'futbolegas-encuesta-rpc-dev';
let avisoToken = false;

/** Cliente anon del route handler. La encuesta no usa la service role. */
export function clienteSupabaseAnon(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Token de servidor del RPC. En Vercel es obligatorio; en local hay uno de desarrollo. */
export function tokenRpcEncuesta(): string | null {
  const token = process.env.ENCUESTA_RPC_TOKEN?.trim();
  if (token) return token;
  if (process.env.VERCEL) return null;
  if (!avisoToken) {
    avisoToken = true;
    console.warn('ENCUESTA_RPC_TOKEN no está definida; se usa el token de desarrollo');
  }
  return TOKEN_DESARROLLO;
}
