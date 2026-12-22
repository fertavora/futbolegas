import { NextResponse, type NextRequest } from 'next/server';
import { requireAdmin, type SessionOk } from '@/lib/authSession';
import { esNivel, type Nivel } from '@/lib/objecionesNivel';
import { respuestaErrorSupabase } from '@/lib/supabaseApiError';
import { logSupabaseCeroFilas } from '@/lib/supabaseLog';

/** Cierra pendientes según el nivel ya vigente. No aplica cooldown. */
async function cerrarPendientes(
  session: SessionOk,
  jugadorId: number,
  nivelNuevo: Nivel,
) {
  const resolvedAt = new Date().toISOString();
  const base = {
    resolved_at: resolvedAt,
    resolved_by: session.user.id,
    omite_cooldown: true,
  };

  const aceptadas = await session.supabase
    .from('objeciones_nivel')
    .update({ ...base, estado: 'aceptada' })
    .eq('jugador_objetado_id', jugadorId)
    .eq('estado', 'pendiente')
    .eq('nivel_sugerido', nivelNuevo);
  if (aceptadas.error) return aceptadas.error;

  const rechazadas = await session.supabase
    .from('objeciones_nivel')
    .update({ ...base, estado: 'rechazada' })
    .eq('jugador_objetado_id', jugadorId)
    .eq('estado', 'pendiente');
  return rechazadas.error;
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdmin();
  if (!session.ok) return session.response;

  const { id: idParam } = await params;
  const id = Number(idParam);
  if (!Number.isInteger(id) || id < 1) {
    return NextResponse.json({ error: 'Objeción no válida' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }

  const accion = body && typeof body === 'object' ? (body as Record<string, unknown>).accion : null;
  if (accion !== 'aceptar' && accion !== 'rechazar') {
    return NextResponse.json({ error: 'Acción no válida' }, { status: 400 });
  }

  const actual = await session.supabase
    .from('objeciones_nivel')
    .select('id, estado, nivel_sugerido, jugador_objetado_id')
    .eq('id', id)
    .maybeSingle();

  if (actual.error) return respuestaErrorSupabase('objecion admin leer', actual.error);
  if (!actual.data || actual.data.estado !== 'pendiente' || !esNivel(actual.data.nivel_sugerido)) {
    return NextResponse.json({ error: 'Objeción no encontrada' }, { status: 404 });
  }

  const jugadorId = actual.data.jugador_objetado_id as number;
  const nivelSugerido = actual.data.nivel_sugerido;

  if (accion === 'rechazar') {
    const rechazada = await session.supabase
      .from('objeciones_nivel')
      .update({
        estado: 'rechazada',
        resolved_at: new Date().toISOString(),
        resolved_by: session.user.id,
        omite_cooldown: false,
      })
      .eq('id', id)
      .eq('estado', 'pendiente')
      .select('id')
      .maybeSingle();

    if (rechazada.error) return respuestaErrorSupabase('objecion rechazar', rechazada.error);
    if (!rechazada.data) {
      logSupabaseCeroFilas('objecion rechazar', `no se rechazó la objeción ${id}`);
      return NextResponse.json({ error: 'Objeción no encontrada' }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  }

  const jugador = await session.supabase
    .from('jugadores')
    .select('id, nivel')
    .eq('id', jugadorId)
    .maybeSingle();

  if (jugador.error) return respuestaErrorSupabase('objecion jugador', jugador.error);
  if (!jugador.data) {
    return NextResponse.json({ error: 'Jugador no encontrado' }, { status: 404 });
  }

  const nivelJugador = esNivel(jugador.data.nivel) ? jugador.data.nivel : null;
  if (nivelJugador !== nivelSugerido) {
    const actualizado = await session.supabase
      .from('jugadores')
      .update({ nivel: nivelSugerido })
      .eq('id', jugadorId)
      .select('id')
      .maybeSingle();

    if (actualizado.error) return respuestaErrorSupabase('objecion cambiar nivel', actualizado.error);
    if (!actualizado.data) {
      logSupabaseCeroFilas('objecion cambiar nivel', `no se actualizó el jugador ${jugadorId}`);
      return NextResponse.json({ error: 'No se pudo cambiar el nivel' }, { status: 400 });
    }
  }

  // El trigger ya cerró las pendientes si el nivel cambió. Esto cubre el
  // caso en que el nivel ya era el sugerido (el trigger no dispara) y deja
  // la misma marca omite_cooldown si alguna fila siguiera pendiente.
  const errorCierre = await cerrarPendientes(session, jugadorId, nivelSugerido);
  if (errorCierre) return respuestaErrorSupabase('objecion cerrar pendientes', errorCierre);

  return NextResponse.json({ ok: true, nivel: nivelSugerido });
}
