import { NextResponse, type NextRequest } from 'next/server';
import { requireMiembroGrupo, type ContextoGrupoOk } from '@/lib/grupoServidor';
import { tieneResultadoGuardado } from '@/lib/marcadorPartido';

export async function partidoDelGrupo(
  request: NextRequest,
  partidoIdRaw: string,
): Promise<
  | { ok: true; ctx: ContextoGrupoOk; partidoId: number; jugado: boolean; fecha: string }
  | { ok: false; response: NextResponse }
> {
  const ctx = await requireMiembroGrupo(request);
  if (!ctx.ok) return ctx;
  const partidoId = Number(partidoIdRaw);
  if (!Number.isInteger(partidoId)) {
    return { ok: false, response: NextResponse.json({ error: 'Partido no encontrado' }, { status: 404 }) };
  }
  const partido = await ctx.supabase
    .from('partidos')
    .select('id, fecha, grupo_id, equipo1_goles, equipo2_goles')
    .eq('id', partidoId)
    .eq('grupo_id', ctx.grupo.id)
    .maybeSingle();
  if (partido.error || !partido.data) {
    return { ok: false, response: NextResponse.json({ error: 'Partido no encontrado' }, { status: 404 }) };
  }
  return {
    ok: true,
    ctx,
    partidoId,
    jugado: tieneResultadoGuardado(partido.data.equipo1_goles, partido.data.equipo2_goles),
    fecha: String(partido.data.fecha ?? ''),
  };
}

export async function fichaDeSesion(ctx: ContextoGrupoOk): Promise<number | null> {
  const ficha = await ctx.supabase
    .from('jugadores')
    .select('id')
    .eq('user_id', ctx.user.id)
    .maybeSingle();
  return typeof ficha.data?.id === 'number' ? ficha.data.id : null;
}

export function errorEscrituraComentario(error: { message?: string; code?: string }): NextResponse {
  const mensaje = error.message ?? '';
  if (mensaje.includes('Demasiados comentarios')) {
    return NextResponse.json({ error: 'Espera un momento antes de publicar otro comentario' }, { status: 429 });
  }
  if (mensaje.includes('aún no se ha jugado')) {
    return NextResponse.json({ error: 'Solo se puede comentar un partido ya jugado' }, { status: 409 });
  }
  if (error.code === '42501' || mensaje.includes('Hace falta una ficha')) {
    return NextResponse.json({ error: 'No tienes permiso' }, { status: 403 });
  }
  return NextResponse.json({ error: 'No se han podido guardar los datos' }, { status: 500 });
}
