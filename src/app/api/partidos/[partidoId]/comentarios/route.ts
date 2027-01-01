import { NextRequest, NextResponse } from 'next/server';
import { resumenReacciones, textoComentarioValido } from '@/lib/comentariosPartido';
import { enviarPushComentariosPartido, programarPush } from '@/lib/pushEnvio';
import {
  errorEscrituraComentario,
  fichaDeSesion,
  partidoDelGrupo,
} from '@/lib/partidoComentariosServidor';
import { respuestaErrorSupabase } from '@/lib/supabaseApiError';

export const dynamic = 'force-dynamic';

const SELECT_COMENTARIO = `
  id,
  texto,
  created_at,
  updated_at,
  user_id,
  jugador_id,
  jugador:jugadores!comentarios_partido_jugador_id_fkey(id, nombre, avatar_image)
`;

export async function GET(request: NextRequest, { params }: { params: Promise<{ partidoId: string }> }) {
  const { partidoId } = await params;
  const partido = await partidoDelGrupo(request, partidoId);
  if (!partido.ok) return partido.response;
  if (!partido.jugado) {
    return NextResponse.json({
      data: { comentarios: [], reacciones: resumenReacciones([], partido.ctx.user.id), totalComentarios: 0, totalReacciones: 0, jugado: false },
    });
  }

  const [comentarios, reacciones] = await Promise.all([
    partido.ctx.supabase
      .from('comentarios_partido')
      .select(SELECT_COMENTARIO)
      .eq('partido_id', partido.partidoId)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true }),
    partido.ctx.supabase
      .from('reacciones_partido')
      .select('emoji, user_id')
      .eq('partido_id', partido.partidoId),
  ]);

  if (comentarios.error) return respuestaErrorSupabase('comentarios select', comentarios.error);
  if (reacciones.error) return respuestaErrorSupabase('reacciones select', reacciones.error);

  const lista = comentarios.data ?? [];
  const filasReaccion = reacciones.data ?? [];
  return NextResponse.json({
    data: {
      comentarios: lista,
      reacciones: resumenReacciones(filasReaccion, partido.ctx.user.id),
      totalComentarios: lista.length,
      totalReacciones: filasReaccion.length,
      jugado: true,
      puedeComentar: (await fichaDeSesion(partido.ctx)) !== null,
      esAdmin: partido.ctx.adminGrupo,
      userId: partido.ctx.user.id,
    },
  });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ partidoId: string }> }) {
  const { partidoId } = await params;
  const partido = await partidoDelGrupo(request, partidoId);
  if (!partido.ok) return partido.response;
  if (!partido.jugado) {
    return NextResponse.json({ error: 'Solo se puede comentar un partido ya jugado' }, { status: 409 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }
  const texto = textoComentarioValido(
    body && typeof body === 'object' ? (body as { texto?: unknown }).texto : null,
  );
  if (!texto) {
    return NextResponse.json({ error: 'El comentario tiene que tener entre 1 y 500 caracteres' }, { status: 400 });
  }

  const jugadorId = await fichaDeSesion(partido.ctx);
  if (jugadorId === null) {
    return NextResponse.json({ error: 'Hace falta una ficha para comentar' }, { status: 403 });
  }

  const insertado = await partido.ctx.supabase
    .from('comentarios_partido')
    .insert({
      partido_id: partido.partidoId,
      jugador_id: jugadorId,
      user_id: partido.ctx.user.id,
      texto,
    })
    .select(SELECT_COMENTARIO)
    .maybeSingle();

  if (insertado.error) return errorEscrituraComentario(insertado.error);
  if (!insertado.data) {
    return NextResponse.json({ error: 'No se han podido guardar los datos' }, { status: 500 });
  }

  await programarPush(partido.ctx.supabase, (cliente) =>
    enviarPushComentariosPartido(cliente, partido.partidoId, partido.ctx.user.id, partido.ctx.grupo.slug),
  );

  return NextResponse.json({ data: insertado.data }, { status: 201 });
}
