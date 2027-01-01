import { NextResponse, type NextRequest } from 'next/server';
import { requireMiembroGrupo } from '@/lib/grupoServidor';
import { temporadaActivaGrupo } from '@/lib/temporadasGrupo';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const ctx = await requireMiembroGrupo(request);
  if (!ctx.ok) return ctx.response;

  const grupo = await ctx.supabase
    .from('grupos')
    .select('id, puntos_victoria, puntos_empate, puntos_derrota, puntos_aviso_at')
    .eq('id', ctx.grupo.id)
    .maybeSingle();
  if (!grupo.data) {
    return NextResponse.json({ error: 'Grupo no encontrado' }, { status: 404 });
  }

  const temporada = await temporadaActivaGrupo(ctx.supabase, ctx.grupo.id);

  return NextResponse.json({
    grupo_id: ctx.grupo.id,
    puntos_victoria: Number(grupo.data.puntos_victoria),
    puntos_empate: Number(grupo.data.puntos_empate),
    puntos_derrota: Number(grupo.data.puntos_derrota),
    puntos_aviso_at: (grupo.data.puntos_aviso_at as string | null) ?? null,
    temporada_nombre: temporada?.nombre ?? null,
    adminGrupo: ctx.adminGrupo,
  });
}
