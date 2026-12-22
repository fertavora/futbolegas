import { NextRequest, NextResponse } from "next/server";
import supabase from '@/lib/supabaseDBClient';
import { requireAdmin } from '@/lib/authSession';
import { parseJugadorAdmin } from '@/lib/playerOptions';
import { respuestaErrorSupabase } from '@/lib/supabaseApiError';
import { isSupabaseConnectionError, logSupabaseQueryError } from '@/lib/supabaseLog';

export async function GET() {
  const { data, error } = await supabase
    .from("jugadores")
    .select(`
      id,
      nombre,
      dorsal,
      avatar_image,
      alineaciones (
        partido_id,
        equipo_id,
        partidos ( temporada_id )
      )
    `);

  if (error) {
    return respuestaErrorSupabase('jugadores select', error);
  }

  const jugadores = (data ?? []).map((jugador) => {
    const partidoIds = new Set<number>();
    const temporadaIds = new Set<number>();

    for (const alineacion of jugador.alineaciones ?? []) {
      // Apuntarse (sin lado) no cuenta como partido jugado.
      if (alineacion.equipo_id == null) continue;
      if (alineacion.partido_id != null) {
        partidoIds.add(alineacion.partido_id);
      }

      const partidos = alineacion.partidos as
        | { temporada_id: number }
        | { temporada_id: number }[]
        | null;
      const temporadaId = Array.isArray(partidos)
        ? partidos[0]?.temporada_id
        : partidos?.temporada_id;

      if (temporadaId != null) {
        temporadaIds.add(temporadaId);
      }
    }

    return {
      id: jugador.id,
      nombre: jugador.nombre,
      dorsal: jugador.dorsal,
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
      // (litoral-beach-logo.png) cubre el alta sin foto.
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

  return NextResponse.json({ message: "Created OK"}, { status: 200 });
}
