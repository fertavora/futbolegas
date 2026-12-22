import { NextResponse, NextRequest } from "next/server";
import supabase from '@/lib/supabaseDBClient';
import { getTemporadaActualId } from '@/lib/supabaseDBClient';
import { respuestaErrorSupabase, respuestaExcepcionSupabase } from '@/lib/supabaseApiError';

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const temporadaIdParam = searchParams.get('temporadaId');
  const parsed = temporadaIdParam ? parseInt(temporadaIdParam, 10) : NaN;
  let temporadaId: number | null;
  try {
    temporadaId = !isNaN(parsed) ? parsed : await getTemporadaActualId();
  } catch (error) {
    return respuestaExcepcionSupabase(error);
  }

  if (temporadaId === null) {
    return NextResponse.json(
      { error: 'No current temporada found' },
      { status: 404 }
    );
  }

  const clasificacionResponse = await supabase
    .rpc('clasificacion', {
      temp_id: temporadaId
    });

  if (clasificacionResponse.error) {
    return respuestaErrorSupabase('rpc clasificacion', clasificacionResponse.error);
  }
  return NextResponse.json(clasificacionResponse);
}
