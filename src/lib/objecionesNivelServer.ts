import 'server-only';
import { NextResponse } from 'next/server';
import supabase from '@/lib/supabaseDBClient';
import { usuarioEsAdmin, type SessionOk } from '@/lib/authSession';
import { esNivel, rechazoEnCooldown, type EstadoObjecion, type Nivel } from '@/lib/objecionesNivel';
import { respuestaErrorSupabase } from '@/lib/supabaseApiError';

export type ContextoObjecion = {
  esAdmin: boolean;
  miId: number | null;
  tieneFicha: boolean;
  esPropio: boolean;
  nivelObjetado: Nivel | null;
  nombreObjetado: string;
  yaPendiente: boolean;
  enCooldown: boolean;
};

export async function cargarContextoObjecion(
  session: SessionOk,
  jugadorId: number,
): Promise<{ ok: true; contexto: ContextoObjecion } | { ok: false; response: NextResponse }> {
  const esAdmin = await usuarioEsAdmin(session.supabase, session.user);

  const [yo, objetivo, nivel] = await Promise.all([
    session.supabase.from('jugadores').select('id').eq('user_id', session.user.id).maybeSingle(),
    supabase.from('jugadores').select('id, nombre').eq('id', jugadorId).maybeSingle(),
    session.supabase.rpc('nivel_ficha_jugador', { p_id: jugadorId }),
  ]);

  if (yo.error) return { ok: false, response: respuestaErrorSupabase('objecion jugador propio', yo.error) };
  if (objetivo.error) return { ok: false, response: respuestaErrorSupabase('objecion jugador objetado', objetivo.error) };
  if (nivel.error) return { ok: false, response: respuestaErrorSupabase('objecion nivel', nivel.error) };
  if (!objetivo.data) {
    return { ok: false, response: NextResponse.json({ error: 'Jugador no encontrado' }, { status: 404 }) };
  }

  const nivelObjetado = esNivel(nivel.data) ? nivel.data : null;
  const miId = typeof yo.data?.id === 'number' ? yo.data.id : null;
  let yaPendiente = false;
  let enCooldown = false;

  if (miId != null && !esAdmin) {
    const previas = await session.supabase
      .from('objeciones_nivel')
      .select('estado, omite_cooldown, resolved_at, nivel_actual')
      .eq('jugador_objetor_id', miId)
      .eq('jugador_objetado_id', jugadorId);

    if (previas.error) {
      return { ok: false, response: respuestaErrorSupabase('objecion estado', previas.error) };
    }

    for (const fila of previas.data ?? []) {
      const estado = fila.estado as EstadoObjecion;
      if (estado === 'pendiente') yaPendiente = true;
      if (!esNivel(fila.nivel_actual)) continue;
      if (rechazoEnCooldown({
        estado,
        omiteCooldown: Boolean(fila.omite_cooldown),
        resolvedAt: fila.resolved_at,
        nivelActual: fila.nivel_actual,
        nivelJugador: nivelObjetado,
      })) {
        enCooldown = true;
      }
    }
  }

  return {
    ok: true,
    contexto: {
      esAdmin,
      miId,
      tieneFicha: miId != null,
      esPropio: miId != null && miId === jugadorId,
      nivelObjetado,
      nombreObjetado: String(objetivo.data.nombre ?? ''),
      yaPendiente,
      enCooldown,
    },
  };
}
