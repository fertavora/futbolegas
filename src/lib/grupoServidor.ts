import 'server-only';
import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import dayjs from '@/lib/dayjsConfig';
import { LEAGUE_TIMEZONE } from '@/lib/dateUtils';
import { createClient } from '@/lib/supabaseAuthServer';
import { requireUser, usuarioEsSuperAdmin, type SessionOk, type SessionNo } from '@/lib/authSession';
import {
  COOKIE_GRUPO_ACTIVO,
  slugGrupoValido,
  type GrupoResumen,
  type RolGrupo,
} from '@/lib/grupo';

type Cliente = SessionOk['supabase'];

export type GrupoActivo = {
  id: number;
  slug: string;
  nombre: string;
  escudo_url: string | null;
  cupo_titulares: number;
  dia_semana: string | null;
  hora_habitual: string | null;
  puntos_victoria: number;
  puntos_empate: number;
  puntos_derrota: number;
  archivado_at: string | null;
};

export type ContextoGrupoOk = SessionOk & {
  grupo: GrupoActivo;
  rol: RolGrupo | null;
  superadmin: boolean;
  adminGrupo: boolean;
};

export async function usuarioEsSuperAdminDb(supabase: Cliente, user: SessionOk['user']): Promise<boolean> {
  if (await usuarioEsSuperAdmin(supabase, user)) return true;
  const fila = await supabase.from('superadmins').select('user_id').eq('user_id', user.id).maybeSingle();
  if (fila.error) return false;
  return Boolean(fila.data?.user_id);
}

export async function listarGruposDeUsuario(supabase: Cliente, userId: string, superadmin: boolean): Promise<GrupoResumen[]> {
  if (superadmin) {
    const { data, error } = await supabase
      .from('grupos')
      .select('id, slug, nombre, escudo_url, archivado_at, cupo_titulares, dia_semana, hora_habitual')
      .order('nombre');
    if (error || !data) return [];
    return data.map((fila) => ({
      id: Number(fila.id),
      slug: String(fila.slug),
      nombre: String(fila.nombre),
      escudo_url: (fila.escudo_url as string | null) ?? null,
      rol: 'admin',
      archivado_at: (fila.archivado_at as string | null) ?? null,
      cupo_titulares: Number(fila.cupo_titulares ?? 16),
      dia_semana: (fila.dia_semana as string | null) ?? null,
      hora_habitual: fila.hora_habitual ? String(fila.hora_habitual).slice(0, 5) : null,
    }));
  }

  const ficha = await supabase.from('jugadores').select('id').eq('user_id', userId).maybeSingle();
  if (ficha.error || !ficha.data) return [];

  const { data, error } = await supabase
    .from('grupo_miembros')
    .select('rol, activo, grupos!inner(id, slug, nombre, escudo_url, archivado_at, cupo_titulares, dia_semana, hora_habitual)')
    .eq('jugador_id', ficha.data.id)
    .eq('activo', true);
  if (error || !data) return [];

  return data.flatMap((fila) => {
    const grupo = Array.isArray(fila.grupos) ? fila.grupos[0] : fila.grupos;
    if (!grupo || typeof grupo !== 'object') return [];
    if ((grupo as { archivado_at?: string | null }).archivado_at) return [];
    const g = grupo as {
      id: number;
      slug: string;
      nombre: string;
      escudo_url: string | null;
      archivado_at: string | null;
      cupo_titulares: number | null;
      dia_semana: string | null;
      hora_habitual: string | null;
    };
    const rol = fila.rol === 'admin' ? 'admin' : 'jugador';
    return [{
      id: Number(g.id),
      slug: String(g.slug),
      nombre: String(g.nombre),
      escudo_url: g.escudo_url ?? null,
      rol,
      archivado_at: g.archivado_at ?? null,
      cupo_titulares: Number(g.cupo_titulares ?? 16),
      dia_semana: g.dia_semana ?? null,
      hora_habitual: g.hora_habitual ? String(g.hora_habitual).slice(0, 5) : null,
    }];
  });
}

async function slugPedido(request?: NextRequest | Request | null): Promise<string | null> {
  if (request) {
    const url = new URL(request.url);
    const query = url.searchParams.get('grupo');
    if (slugGrupoValido(query)) return query;
    const header = request.headers.get('x-grupo-slug');
    if (slugGrupoValido(header)) return header;
    const referer = request.headers.get('referer');
    if (referer) {
      try {
        const slugRef = new URL(referer).pathname.split('/').filter(Boolean);
        if (slugRef[0] === 'g' && slugGrupoValido(slugRef[1])) return slugRef[1];
      } catch {
        // Referer ilegible: se sigue con la cookie.
      }
    }
  }
  const jar = await cookies();
  const cookie = jar.get(COOKIE_GRUPO_ACTIVO)?.value ?? null;
  return slugGrupoValido(cookie) ? cookie : null;
}

export async function cargarGrupoPorSlug(supabase: Cliente, slug: string): Promise<GrupoActivo | null> {
  const { data, error } = await supabase
    .from('grupos')
    .select('id, slug, nombre, escudo_url, cupo_titulares, dia_semana, hora_habitual, puntos_victoria, puntos_empate, puntos_derrota, archivado_at')
    .eq('slug', slug)
    .maybeSingle();
  if (error || !data) return null;
  return {
    id: Number(data.id),
    slug: String(data.slug),
    nombre: String(data.nombre),
    escudo_url: (data.escudo_url as string | null) ?? null,
    cupo_titulares: Number(data.cupo_titulares ?? 16),
    dia_semana: (data.dia_semana as string | null) ?? null,
    hora_habitual: data.hora_habitual ? String(data.hora_habitual).slice(0, 5) : null,
    puntos_victoria: Number(data.puntos_victoria ?? 3),
    puntos_empate: Number(data.puntos_empate ?? 1),
    puntos_derrota: Number(data.puntos_derrota ?? 0),
    archivado_at: (data.archivado_at as string | null) ?? null,
  };
}

export async function rolEnGrupo(supabase: Cliente, userId: string, grupoId: number): Promise<RolGrupo | null> {
  const ficha = await supabase.from('jugadores').select('id').eq('user_id', userId).maybeSingle();
  if (!ficha.data) return null;
  const miembro = await supabase
    .from('grupo_miembros')
    .select('rol, activo')
    .eq('grupo_id', grupoId)
    .eq('jugador_id', ficha.data.id)
    .maybeSingle();
  if (!miembro.data || miembro.data.activo !== true) return null;
  return miembro.data.rol === 'admin' ? 'admin' : 'jugador';
}

export async function requireMiembroGrupo(
  request?: NextRequest | Request | null,
): Promise<ContextoGrupoOk | SessionNo> {
  const session = await requireUser();
  if (!session.ok) return session;

  const superadmin = await usuarioEsSuperAdminDb(session.supabase, session.user);
  const slug = await slugPedido(request);
  if (!slug) {
    return { ok: false, response: NextResponse.json({ error: 'Falta el grupo' }, { status: 400 }) };
  }
  const grupo = await cargarGrupoPorSlug(session.supabase, slug);
  if (!grupo) {
    return { ok: false, response: NextResponse.json({ error: 'Grupo no encontrado' }, { status: 404 }) };
  }
  const rol = await rolEnGrupo(session.supabase, session.user.id, grupo.id);
  if (!superadmin && !rol) {
    return { ok: false, response: NextResponse.json({ error: 'No tienes permiso' }, { status: 403 }) };
  }
  return {
    ...session,
    grupo,
    rol: superadmin ? (rol ?? 'admin') : rol,
    superadmin,
    adminGrupo: superadmin || rol === 'admin',
  };
}

export async function requireAdminGrupo(
  request?: NextRequest | Request | null,
): Promise<ContextoGrupoOk | SessionNo> {
  const ctx = await requireMiembroGrupo(request);
  if (!ctx.ok) return ctx;
  if (!ctx.adminGrupo) {
    return { ok: false, response: NextResponse.json({ error: 'No tienes permiso' }, { status: 403 }) };
  }
  return ctx;
}

export async function requireSuperadmin(): Promise<(SessionOk & { superadmin: true }) | SessionNo> {
  const session = await requireUser();
  if (!session.ok) return session;
  if (!(await usuarioEsSuperAdminDb(session.supabase, session.user))) {
    return { ok: false, response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }
  return { ...session, superadmin: true };
}

export async function clienteSesion() {
  return createClient();
}

export async function getTemporadaActualIdGrupo(
  supabase: Cliente,
  grupoId: number,
): Promise<number | null> {
  const todayISO = dayjs().tz(LEAGUE_TIMEZONE).format('YYYY-MM-DD');
  const { data, error } = await supabase
    .from('temporadas')
    .select('id')
    .eq('grupo_id', grupoId)
    .lte('fecha_inicio', todayISO)
    .gte('fecha_fin', todayISO);
  if (error || !data || data.length === 0) return null;
  return Number(data[0].id);
}
