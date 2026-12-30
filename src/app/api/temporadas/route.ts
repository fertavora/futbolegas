import { NextResponse, type NextRequest } from "next/server";
import { requireMiembroGrupo, getTemporadaActualIdGrupo } from '@/lib/grupoServidor';
import { listarTemporadasGrupo, temporadaActivaGrupo } from '@/lib/temporadasGrupo';
import { respuestaErrorSupabase, respuestaExcepcionSupabase } from '@/lib/supabaseApiError';

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireMiembroGrupo(request);
    if (!ctx.ok) return ctx.response;

    if (request.nextUrl.searchParams.get('todas') === '1') {
      const [temporadas, activa] = await Promise.all([
        listarTemporadasGrupo(ctx.supabase, ctx.grupo.id),
        temporadaActivaGrupo(ctx.supabase, ctx.grupo.id),
      ]);
      return NextResponse.json(
        { data: temporadas, activaId: activa?.id ?? null, currentTemporadaId: activa?.id ?? null },
        { headers: { 'Cache-Control': 'private, max-age=0' } },
      );
    }

    const [{ data: raw, error }, currentTemporadaId] = await Promise.all([
      ctx.supabase
        .from('temporadas')
        .select('id, nombre, fecha_inicio, fecha_fin, partidos!inner(id)')
        .eq('grupo_id', ctx.grupo.id)
        .order('fecha_inicio', { ascending: false }),
      getTemporadaActualIdGrupo(ctx.supabase, ctx.grupo.id),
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
      { headers: { 'Cache-Control': 'private, max-age=0' } }
    );
  } catch (error) {
    return respuestaExcepcionSupabase(error);
  }
}
