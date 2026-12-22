import { NextResponse } from 'next/server';
import type { User } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabaseAuthServer';
import { respuestaErrorSupabase } from '@/lib/supabaseApiError';
import { isSupabaseConnectionError } from '@/lib/supabaseLog';
import { esAdmin, isAdminUser } from '@/lib/roles';

type SessionClient = Awaited<ReturnType<typeof createClient>>;

export type SessionOk = { ok: true; user: User; supabase: SessionClient };
export type SessionNo = { ok: false; response: NextResponse };

export async function requireUser(): Promise<SessionOk | SessionNo> {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error && isSupabaseConnectionError(error)) {
    return {
      ok: false,
      response: respuestaErrorSupabase('auth getUser', error),
    };
  }

  if (error || !user) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }

  return { ok: true, user, supabase };
}

/** Cuenta independiente: `app_metadata.role = admin` en el usuario o en el JWT. */
export async function usuarioEsSuperAdmin(supabase: SessionClient, user: User): Promise<boolean> {
  if (isAdminUser(user)) return true;
  const { data } = await supabase.auth.getSession();
  return esAdmin(user, data.session?.access_token);
}

/**
 * Admin efectivo: superadmin o jugador con `es_admin`. La ficha se lee en cada
 * petición, así que conceder o quitar el permiso no espera a que caduque el JWT.
 */
export async function usuarioEsAdmin(supabase: SessionClient, user: User): Promise<boolean> {
  if (await usuarioEsSuperAdmin(supabase, user)) return true;
  const ficha = await supabase
    .from('jugadores')
    .select('es_admin')
    .eq('user_id', user.id)
    .maybeSingle();
  if (ficha.error) {
    console.error(ficha.error.message);
    return false;
  }
  return ficha.data?.es_admin === true;
}

export async function requireAdmin(): Promise<SessionOk | SessionNo> {
  const session = await requireUser();
  if (!session.ok) return session;

  if (!(await usuarioEsAdmin(session.supabase, session.user))) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    };
  }

  return session;
}
