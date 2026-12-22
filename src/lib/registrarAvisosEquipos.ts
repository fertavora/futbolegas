import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { avisosPorEquipo, titularesParaAvisar } from '@/lib/avisosEquiposArmados';
import { colorEquipo } from '@/lib/colorEquipo';
import { detalleSeguro, pushError } from '@/lib/pushLog';
import { enviarPushDeEvento, programarPush } from '@/lib/pushEnvio';
import { fechaTexto, mensajeEquiposArmados } from '@/lib/pushMensajes';

type PedidoEquipo = { jugadorId: number; equipoId: number };

function entero(valor: unknown): number | null {
  return typeof valor === 'number' && Number.isInteger(valor) ? valor : null;
}

export async function registrarAvisosEquiposArmados(
  session: SupabaseClient,
  partidoId: number,
  pedidos: readonly PedidoEquipo[],
): Promise<void> {
  if (!Number.isInteger(partidoId) || pedidos.length === 0) return;
  const ids = pedidos.map((pedido) => pedido.jugadorId);

  const [partidoRes, alineacionesRes, avisosRes] = await Promise.all([
    session.from('partidos').select('fecha, equipo1_id, equipo2_id').eq('id', partidoId).maybeSingle(),
    session.from('alineaciones').select('jugador_id, equipo_id, estado').eq('partido_id', partidoId).in('jugador_id', ids),
    session.from('avisos_equipos_armados').select('jugador_id').eq('partido_id', partidoId),
  ]);

  if (partidoRes.error || alineacionesRes.error || avisosRes.error || !partidoRes.data) {
    pushError(`equipos armados: no se pudo preparar el aviso del partido ${partidoId} (${detalleSeguro(partidoRes.error ?? alineacionesRes.error ?? avisosRes.error)})`);
    return;
  }

  const fecha = fechaTexto(partidoRes.data.fecha);
  const equipo1Id = entero(partidoRes.data.equipo1_id);
  const equipo2Id = entero(partidoRes.data.equipo2_id);
  if (!fecha || equipo1Id == null || equipo2Id == null) return;

  const catalogo = await session
    .from('equipos')
    .select('id, nombre, color')
    .in('id', [equipo1Id, equipo2Id]);
  if (catalogo.error || !catalogo.data) {
    pushError(`equipos armados: no se leyeron los equipos del partido ${partidoId} (${detalleSeguro(catalogo.error)})`);
    return;
  }
  const equipos = catalogo.data.flatMap((fila: { id?: unknown; nombre?: unknown; color?: unknown }) => {
    const id = entero(fila.id);
    const nombre = typeof fila.nombre === 'string' ? fila.nombre : '';
    if (id == null || !nombre.trim()) return [];
    return [{ id, nombre: nombre.trim(), color: colorEquipo(fila.color) }];
  });

  const nuevos = titularesParaAvisar(
    (alineacionesRes.data ?? []).map((fila: { jugador_id: unknown; equipo_id: unknown; estado: unknown }) => ({
      jugadorId: entero(fila.jugador_id) ?? Number.NaN,
      equipoId: entero(fila.equipo_id),
      estado: fila.estado,
    })),
    (avisosRes.data ?? []).map((fila: { jugador_id: unknown }) => entero(fila.jugador_id) ?? Number.NaN),
  );
  if (nuevos.length === 0) return;

  const insertados = await session
    .from('avisos_equipos_armados')
    .insert(nuevos.map((fila) => ({
      partido_id: partidoId,
      jugador_id: fila.jugadorId,
      equipo_id: fila.equipoId,
    })))
    .select('jugador_id, equipo_id');

  if (insertados.error || !insertados.data?.length) {
    pushError(`equipos armados: no se registró el aviso del partido ${partidoId} (${detalleSeguro(insertados.error)})`);
    return;
  }

  const lados = avisosPorEquipo(
    insertados.data.map((fila: { jugador_id: unknown; equipo_id: unknown }) => ({
      jugadorId: entero(fila.jugador_id) ?? Number.NaN,
      equipoId: entero(fila.equipo_id) ?? Number.NaN,
    })).filter((fila: { jugadorId: number; equipoId: number }) => Number.isInteger(fila.jugadorId) && Number.isInteger(fila.equipoId)),
    equipos,
  );

  await programarPush(session, async (cliente) => {
    for (const lado of lados) {
      if (lado.jugadores.length === 0) continue;
      await enviarPushDeEvento(
        cliente,
        mensajeEquiposArmados(lado.nombre, fecha),
        { tipo: 'equipos_armados', titulares: lado.jugadores },
        partidoId,
      );
    }
  });
}
