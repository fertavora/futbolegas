import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { requireUser, type SessionOk } from '@/lib/authSession';
import { COOKIE_GRUPO_ACTIVO, slugGrupoValido } from '@/lib/grupo';
import { cambioNivelPerfil } from '@/lib/objecionesNivel';
import { PERFIL_COLUMNS } from '@/lib/columnasPerfil';
import { parsePerfilUpdate, type Nivel } from '@/lib/playerOptions';

async function loadPerfil(session: SessionOk) {
  return session.supabase
    .from('jugadores')
    .select(PERFIL_COLUMNS)
    .eq('user_id', session.user.id)
    .maybeSingle();
}

export async function GET() {
  const session = await requireUser();
  if (!session.ok) return session.response;

  const perfil = await loadPerfil(session);
  if (perfil.error) {
    return NextResponse.json({ error: perfil.error.message }, { status: 500 });
  }
  if (!perfil.data) {
    return NextResponse.json({ error: 'No hay un jugador vinculado a esta cuenta' }, { status: 404 });
  }

  const jar = await cookies();
  const slug = jar.get(COOKIE_GRUPO_ACTIVO)?.value ?? null;
  let enGrupo: { slug: string; dorsal: number | null; nivel: string | null; rol: string } | null = null;
  if (slugGrupoValido(slug)) {
    const grupo = await session.supabase.from('grupos').select('id, slug').eq('slug', slug).maybeSingle();
    if (grupo.data) {
      const miembro = await session.supabase
        .from('grupo_miembros')
        .select('dorsal, nivel, rol')
        .eq('grupo_id', grupo.data.id)
        .eq('jugador_id', perfil.data.id)
        .maybeSingle();
      if (miembro.data) {
        enGrupo = {
          slug,
          dorsal: miembro.data.dorsal ?? null,
          nivel: miembro.data.nivel ?? null,
          rol: String(miembro.data.rol),
        };
      }
    }
  }

  return NextResponse.json({ data: { ...perfil.data, en_grupo: enGrupo } });
}

export async function PATCH(request: NextRequest) {
  const session = await requireUser();
  if (!session.ok) return session.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }

  const parsed = parsePerfilUpdate(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const actual = await loadPerfil(session);
  if (actual.error) {
    return NextResponse.json({ error: actual.error.message }, { status: 500 });
  }
  if (!actual.data) {
    return NextResponse.json({ error: 'No hay un jugador vinculado a esta cuenta' }, { status: 404 });
  }

  const nivelActual = (actual.data.nivel ?? null) as Nivel | null;
  const decision = cambioNivelPerfil(nivelActual, parsed.value.nivel);
  if (!decision.ok) {
    return NextResponse.json({ error: decision.error }, { status: 403 });
  }

  const cambios: typeof parsed.value = { ...parsed.value };
  if (decision.incluir) cambios.nivel = decision.nivel ?? null;
  else delete cambios.nivel;

  const updated = await session.supabase
    .from('jugadores')
    .update(cambios)
    .eq('user_id', session.user.id)
    .select(PERFIL_COLUMNS)
    .maybeSingle();

  if (updated.error) {
    return NextResponse.json({ error: updated.error.message }, { status: 400 });
  }
  if (!updated.data) {
    return NextResponse.json({ error: 'No hay un jugador vinculado a esta cuenta' }, { status: 404 });
  }

  return NextResponse.json({ data: updated.data });
}
