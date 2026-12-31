import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import type { User } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabaseAuthServer';
import { respuestaErrorSupabase } from '@/lib/supabaseApiError';
import { isSupabaseConnectionError } from '@/lib/supabaseLog';
import { COOKIE_GRUPO_ACTIVO, slugGrupoValido } from '@/lib/grupo';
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
  if (esAdmin(user, data.session?.access_token)) return true;
  // authenticated no tiene GRANT SELECT sobre superadmins; es_superadmin() sí.
  const rpc = await supabase.rpc('es_superadmin');
  return rpc.data === true;
}

async function grupoIdActivo(supabase: SessionClient): Promise<number | null> {
  const jar = await cookies();
  const slug = jar.get(COOKIE_GRUPO_ACTIVO)?.value ?? null;
  if (!slugGrupoValido(slug)) return null;
  const grupo = await supabase.from('grupos').select('id').eq('slug', slug).maybeSingle();
  if (grupo.error || !grupo.data) return null;
  return Number(grupo.data.id);
}

async function esAdminDelGrupo(supabase: SessionClient, user: User, grupoId: number): Promise<boolean> {
  const rpc = await supabase.rpc('es_admin_grupo', { p_grupo_id: grupoId });
  if (!rpc.error && rpc.data === true) return true;
  const ficha = await supabase.from('jugadores').select('id').eq('user_id', user.id).maybeSingle();
  if (!ficha.data) return false;
  const miembro = await supabase
    .from('grupo_miembros')
    .select('rol, activo')
    .eq('grupo_id', grupoId)
    .eq('jugador_id', ficha.data.id)
    .maybeSingle();
  return miembro.data?.activo === true && miembro.data?.rol === 'admin';
}

/**
 * Admin efectivo: superadmin o admin del grupo activo (cookie).
 * Sin cookie, vale ser admin de algún grupo para no romper el primer acceso.
 */
export async function usuarioEsAdmin(supabase: SessionClient, user: User): Promise<boolean> {
  if (await usuarioEsSuperAdmin(supabase, user)) return true;
  const grupoId = await grupoIdActivo(supabase);
  if (grupoId != null) return esAdminDelGrupo(supabase, user, grupoId);
  const ficha = await supabase
    .from('jugadores')
    .select('id, es_admin')
    .eq('user_id', user.id)
    .maybeSingle();
  if (ficha.error) {
    console.error(ficha.error.message);
    return false;
  }
  if (ficha.data?.es_admin === true) return true;
  if (!ficha.data) return false;
  const admin = await supabase
    .from('grupo_miembros')
    .select('id')
    .eq('jugador_id', ficha.data.id)
    .eq('rol', 'admin')
    .eq('activo', true)
    .limit(1);
  return Boolean(admin.data && admin.data.length > 0);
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
