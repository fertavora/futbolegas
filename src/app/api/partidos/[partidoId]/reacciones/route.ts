import { NextRequest, NextResponse } from 'next/server';
import { esEmojiReaccion, resumenReacciones } from '@/lib/comentariosPartido';
import {
  errorEscrituraComentario,
  fichaDeSesion,
  partidoDelGrupo,
} from '@/lib/partidoComentariosServidor';
import { respuestaErrorSupabase } from '@/lib/supabaseApiError';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest, { params }: { params: Promise<{ partidoId: string }> }) {
  const { partidoId } = await params;
  const partido = await partidoDelGrupo(request, partidoId);
  if (!partido.ok) return partido.response;
  if (!partido.jugado) {
    return NextResponse.json({ error: 'Solo se puede reaccionar a un partido ya jugado' }, { status: 409 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }
  const emoji = body && typeof body === 'object' ? (body as { emoji?: unknown }).emoji : null;
  if (!esEmojiReaccion(emoji)) {
    return NextResponse.json({ error: 'Esa reacción no está disponible' }, { status: 400 });
  }

  const jugadorId = await fichaDeSesion(partido.ctx);
  if (jugadorId === null) {
    return NextResponse.json({ error: 'Hace falta una ficha para reaccionar' }, { status: 403 });
  }

  const existente = await partido.ctx.supabase
    .from('reacciones_partido')
    .select('id')
    .eq('partido_id', partido.partidoId)
    .eq('user_id', partido.ctx.user.id)
    .eq('emoji', emoji)
    .maybeSingle();
  if (existente.error) return respuestaErrorSupabase('reacciones select', existente.error);

  if (existente.data) {
    const borrado = await partido.ctx.supabase
      .from('reacciones_partido')
      .delete()
      .eq('id', existente.data.id)
      .eq('user_id', partido.ctx.user.id);
    if (borrado.error) return respuestaErrorSupabase('reacciones delete', borrado.error);
  } else {
    const insertado = await partido.ctx.supabase
      .from('reacciones_partido')
      .insert({
        partido_id: partido.partidoId,
        jugador_id: jugadorId,
        user_id: partido.ctx.user.id,
        emoji,
      });
    if (insertado.error && insertado.error.code !== '23505') {
      return errorEscrituraComentario(insertado.error);
    }
  }

  const reacciones = await partido.ctx.supabase
    .from('reacciones_partido')
    .select('emoji, user_id')
    .eq('partido_id', partido.partidoId);
  if (reacciones.error) return respuestaErrorSupabase('reacciones select', reacciones.error);

  return NextResponse.json({
    data: {
      reacciones: resumenReacciones(reacciones.data ?? [], partido.ctx.user.id),
      totalReacciones: (reacciones.data ?? []).length,
    },
  });
}
