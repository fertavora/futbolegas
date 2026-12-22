import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from '@/lib/authSession';
import { requireMiembroGrupo } from '@/lib/grupoServidor';
import { parseJugadorAdmin } from '@/lib/playerOptions';
import { respuestaErrorSupabase } from '@/lib/supabaseApiError';
import { isSupabaseConnectionError, logSupabaseQueryError } from '@/lib/supabaseLog';

export async function GET(request: NextRequest) {
  const ctx = await requireMiembroGrupo(request);
  if (!ctx.ok) return ctx.response;

  const miembros = await ctx.supabase
    .from('grupo_miembros')
    .select('jugador_id, dorsal, jugadores!inner(id, nombre, avatar_image)')
    .eq('grupo_id', ctx.grupo.id)
    .eq('activo', true);

  if (miembros.error) {
    return respuestaErrorSupabase('grupo_miembros select', miembros.error);
  }

  const ids = (miembros.data ?? []).map((fila) => fila.jugador_id);
  const { data, error } = ids.length === 0
    ? { data: [], error: null }
    : await ctx.supabase
    .from("jugadores")
    .select(`
      id,
      nombre,
      dorsal,
      avatar_image,
      alineaciones (
        partido_id,
        equipo_id,
        partidos ( temporada_id, grupo_id )
      )
    `)
    .in('id', ids);

  if (error) {
    return respuestaErrorSupabase('jugadores select', error);
  }

  const dorsalPorId = new Map(
    (miembros.data ?? []).map((fila) => [Number(fila.jugador_id), fila.dorsal as number | null]),
  );

  const jugadores = (data ?? []).map((jugador) => {
    const partidoIds = new Set<number>();
    const temporadaIds = new Set<number>();

    for (const alineacion of jugador.alineaciones ?? []) {
      // Apuntarse (sin lado) no cuenta como partido jugado.
      if (alineacion.equipo_id == null) continue;

      const partidos = alineacion.partidos as
        | { temporada_id: number; grupo_id?: number }
        | { temporada_id: number; grupo_id?: number }[]
        | null;
      const partido = Array.isArray(partidos) ? partidos[0] : partidos;
      if (partido?.grupo_id != null && Number(partido.grupo_id) !== ctx.grupo.id) continue;

      if (alineacion.partido_id != null) {
        partidoIds.add(alineacion.partido_id);
      }

      if (partido?.temporada_id != null) {
        temporadaIds.add(partido.temporada_id);
      }
    }

    return {
      id: jugador.id,
      nombre: jugador.nombre,
      dorsal: dorsalPorId.get(Number(jugador.id)) ?? jugador.dorsal,
      avatar_image: jugador.avatar_image,
      temporadas: temporadaIds.size,
      total_jugados: partidoIds.size,
    };
  }).sort((a, b) =>
    b.total_jugados - a.total_jugados || a.nombre.localeCompare(b.nombre, 'es')
  );

  return NextResponse.json({ data: jugadores });
}

export async function POST(request: NextRequest) {
  const session = await requireAdmin();
  if (!session.ok) return session.response;

  let requestBody: unknown;
  try {
    requestBody = await request.json();
  } catch {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }

  const parsed = parseJugadorAdmin(requestBody);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error, field: parsed.field }, { status: 400 });
  }

  const {data, error} = await session.supabase
    .from("jugadores")
    .insert([
      // avatar_image se omite a propósito: el DEFAULT de la columna
      // (futbolegas-logo.png) cubre el alta sin foto.
      parsed.value,
    ])
    .select('id');

  if (error) {
    if (isSupabaseConnectionError(error)) {
      return respuestaErrorSupabase('jugadores insert', error);
    }
    logSupabaseQueryError('jugadores insert', error);
    if (error.code === '23505') {
      return NextResponse.json({ error: 'No se pudo crear el jugador' }, { status: 409 });
    }
    return NextResponse.json({ error: 'No se pudo crear el jugador' }, { status: 500 });
  }

  if (!data || data.length === 0) {
    logSupabaseQueryError('jugadores insert', { message: 'la inserción no devolvió datos', code: '', details: '', hint: '' });
    return NextResponse.json({ error: 'No se pudo crear el jugador' }, { status: 500 });
  }

  const ctx = await requireMiembroGrupo(request);
  if (ctx.ok) {
    await session.supabase.from('grupo_miembros').insert({
      grupo_id: ctx.grupo.id,
      jugador_id: data[0].id,
      rol: 'jugador',
      dorsal: parsed.value.dorsal ?? null,
      nivel: parsed.value.nivel ?? null,
      activo: true,
    });
  }

  return NextResponse.json({ message: "Created OK"}, { status: 200 });
}
