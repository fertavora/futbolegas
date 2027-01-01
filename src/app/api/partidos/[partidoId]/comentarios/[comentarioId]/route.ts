import { NextRequest, NextResponse } from 'next/server';
import { textoComentarioValido } from '@/lib/comentariosPartido';
import { errorEscrituraComentario, partidoDelGrupo } from '@/lib/partidoComentariosServidor';
import { respuestaErrorSupabase, respuestaSiCeroFilas } from '@/lib/supabaseApiError';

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

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ partidoId: string; comentarioId: string }> },
) {
  const { partidoId, comentarioId } = await params;
  const partido = await partidoDelGrupo(request, partidoId);
  if (!partido.ok) return partido.response;
  const id = Number(comentarioId);
  if (!Number.isInteger(id)) {
    return NextResponse.json({ error: 'Comentario no encontrado' }, { status: 404 });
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

  const actualizado = await partido.ctx.supabase
    .from('comentarios_partido')
    .update({ texto })
    .eq('id', id)
    .eq('partido_id', partido.partidoId)
    .eq('user_id', partido.ctx.user.id)
    .select(SELECT_COMENTARIO)
    .maybeSingle();

  if (actualizado.error) return errorEscrituraComentario(actualizado.error);
  const vacio = respuestaSiCeroFilas(
    'comentarios update',
    actualizado.data ? [actualizado.data] : [],
    `no se editó el comentario ${id}`,
  );
  if (vacio) return vacio;
  return NextResponse.json({ data: actualizado.data });
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ partidoId: string; comentarioId: string }> },
) {
  const { partidoId, comentarioId } = await params;
  const partido = await partidoDelGrupo(request, partidoId);
  if (!partido.ok) return partido.response;
  const id = Number(comentarioId);
  if (!Number.isInteger(id)) {
    return NextResponse.json({ error: 'Comentario no encontrado' }, { status: 404 });
  }

  const borrado = await partido.ctx.supabase
    .from('comentarios_partido')
    .delete()
    .eq('id', id)
    .eq('partido_id', partido.partidoId)
    .select('id');

  if (borrado.error) return respuestaErrorSupabase('comentarios delete', borrado.error);
  const vacio = respuestaSiCeroFilas(
    'comentarios delete',
    borrado.data,
    `no se borró el comentario ${id}`,
  );
  if (vacio) return vacio;
  return new NextResponse(null, { status: 204 });
}
