import { rememberSupabaseServerTarget, requireEnv, resolveSupabaseServerUrl } from '@/lib/supabaseLog';

/**
 * URL de Supabase para llamadas hechas desde el servidor (Route Handlers,
 * Server Components, middleware). En QA, SUPABASE_INTERNAL_URL apunta a Kong
 * en la red Docker litoral-qa
 * (http://supabase_kong_litoral-beach-web-qa:8000). Desde el contenedor no
 * vale 127.0.0.1 ni host.docker.internal: Kong está en el loopback del host.
 * Así no se sale por el hostname público, donde Caddy exige basic auth y el
 * NAT no es el camino correcto.
 *
 * El cliente de navegador no usa esta función: sigue con
 * NEXT_PUBLIC_SUPABASE_URL. Si la variable interna no está definida (dev y
 * CI), el servidor también usa la URL pública.
 *
 * La cookie de auth no sale de esta URL. El nombre se fija en
 * supabaseAuthCookie.ts a partir de la URL pública, para que navegador y
 * servidor compartan la sesión.
 */
export function getSupabaseServerUrl(): string {
  const { url, source } = resolveSupabaseServerUrl(process.env);
  rememberSupabaseServerTarget(url, source);
  return url;
}

export function getSupabaseAnonKey(): string {
  return requireEnv(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, 'NEXT_PUBLIC_SUPABASE_ANON_KEY');
}
