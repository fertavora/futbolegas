import { requireMiembroGrupo } from '@/lib/grupoServidor';
import { respuestaErrorSupabase } from '@/lib/supabaseApiError';
import { NextResponse, NextRequest } from 'next/server';

export async function GET(request: NextRequest, { params }: { params: Promise<{ jugadorId: string }> }) {
  const ctx = await requireMiembroGrupo(request);
  if (!ctx.ok) return ctx.response;
  const { jugadorId } = (await params);

  const response = await ctx.supabase
    .from('alineaciones')
    .select(`
      id,
      puntos,
      equipo:equipos!alineaciones_equipo_id_fkey(id, nombre, color, camiseta),
      partido:partidos!alineaciones_partido_id_fkey(
        id,
        fecha,
        equipo1_goles,
        equipo2_goles,
        equipo1:equipos!partidos_equipo1_id_fkey(id, nombre, color, camiseta),
        equipo2:equipos!partidos_equipo2_id_fkey(id, nombre, color, camiseta),
        temporada:temporadas!partidos_temporada_id_fkey(nombre)
      )
    `)
    .eq('jugador_id', jugadorId)
    .order('partido(fecha)', { ascending: false })

    
    
  if (response.error) {
    return respuestaErrorSupabase('alineaciones select', response.error);
  }

  return NextResponse.json(response);
}