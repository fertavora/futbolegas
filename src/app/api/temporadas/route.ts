import { NextResponse } from "next/server";
import supabase, { getTemporadaActualId } from '@/lib/supabaseDBClient';
import { respuestaErrorSupabase, respuestaExcepcionSupabase } from '@/lib/supabaseApiError';

export async function GET() {
  try {
  const [{ data: raw, error }, currentTemporadaId] = await Promise.all([
    supabase
      .from('temporadas')
      .select('id, nombre, fecha_inicio, fecha_fin, partidos!inner(id)')
      .order('fecha_inicio', { ascending: false }),
    getTemporadaActualId(),
  ]);

  if (error) {
    return respuestaErrorSupabase('temporadas select', error);
  }

  // partidos!inner deja fuera temporadas sin partidos (la 23/24 histórica).
  // useTemporadas solo alimenta el selector de Clasificación y Partidos.
  // Strip the nested partidos field — it was only used to filter non-empty seasons
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const data = raw?.map(({ partidos: _p, ...t }) => t) ?? [];

  return NextResponse.json(
    { data, currentTemporadaId },
    { headers: { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600' } }
  );
  } catch (error) {
    return respuestaExcepcionSupabase(error);
  }
}
