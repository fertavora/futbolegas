import { NextResponse, NextRequest } from "next/server";
import { requireMiembroGrupo, getTemporadaActualIdGrupo } from '@/lib/grupoServidor';
import { respuestaErrorSupabase, respuestaExcepcionSupabase } from '@/lib/supabaseApiError';

export async function GET(request: NextRequest) {
  const ctx = await requireMiembroGrupo(request);
  if (!ctx.ok) return ctx.response;

  const { searchParams } = request.nextUrl;
  const temporadaIdParam = searchParams.get('temporadaId');
  const parsed = temporadaIdParam ? parseInt(temporadaIdParam, 10) : NaN;
  let temporadaId: number | null;
  try {
    temporadaId = !isNaN(parsed) ? parsed : await getTemporadaActualIdGrupo(ctx.supabase, ctx.grupo.id);
  } catch (error) {
    return respuestaExcepcionSupabase(error);
  }

  if (temporadaId === null) {
    return NextResponse.json(
      { error: 'No current temporada found' },
      { status: 404 }
    );
  }

  const temporada = await ctx.supabase
    .from('temporadas')
    .select('id')
    .eq('id', temporadaId)
    .eq('grupo_id', ctx.grupo.id)
    .maybeSingle();
  if (!temporada.data) {
    return NextResponse.json({ error: 'No current temporada found' }, { status: 404 });
  }

  const clasificacionResponse = await ctx.supabase
    .rpc('clasificacion', {
      temp_id: temporadaId
    });

  if (clasificacionResponse.error) {
    return respuestaErrorSupabase('rpc clasificacion', clasificacionResponse.error);
  }
  return NextResponse.json(clasificacionResponse);
}
