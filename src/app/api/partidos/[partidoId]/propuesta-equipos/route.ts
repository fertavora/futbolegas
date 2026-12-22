import { requireAdmin, type SessionOk } from '@/lib/authSession';
import { colorEquipo, ordenarEquiposPorId, rutaCamiseta } from '@/lib/colorEquipo';
import {
  PARTIDOS_HISTORIAL,
  equilibrarEquipos,
  historialDeAlineaciones,
  puedeGenerarAutomaticamente,
  type CuerpoPropuesta,
  type FilaAlineacionHistorial,
  type JugadorEquilibrio,
  type LadoPropuesta,
  type PartidoHistorial,
} from '@/lib/equilibrarEquipos';
import { esNivel } from '@/lib/objecionesNivel';
import { esPosicion, type Nivel, type Posicion } from '@/lib/playerOptions';
import { respuestaErrorSupabase } from '@/lib/supabaseApiError';
import { logSupabaseQueryError } from '@/lib/supabaseLog';
import { NextRequest, NextResponse } from 'next/server';

const AVISO_CUPO = 'Necesitas 14 o 16 titulares para generarlos';

export async function GET(request: NextRequest, { params }: { params: Promise<{ partidoId: string }> }) {
  const session = await requireAdmin();
  if (!session.ok) return session.response;

  const { partidoId } = await params;
  const partidoNumero = Number(partidoId);
  if (!Number.isInteger(partidoNumero)) {
    return NextResponse.json({ error: 'Partido no válido' }, { status: 400 });
  }

  const semilla = leerSemilla(request.nextUrl.searchParams.get('semilla'));
  if (semilla == null) {
    return NextResponse.json({ error: 'Semilla no válida' }, { status: 400 });
  }

  const alineaciones = await session.supabase
    .from('alineaciones')
    .select(`
      estado,
      jugador:jugadores!alineaciones_jugador_id_fkey (
        id,
        nombre,
        posicion_principal,
        nivel
      )
    `)
    .eq('partido_id', partidoNumero);

  if (alineaciones.error) {
    return respuestaErrorSupabase('propuesta alineaciones', alineaciones.error);
  }

  const titulares = titularesDe(alineaciones.data ?? []);
  if (!puedeGenerarAutomaticamente(titulares.length)) {
    return NextResponse.json({ error: AVISO_CUPO }, { status: 422 });
  }

  const historial = await cargarHistorial(session.supabase, partidoNumero);
  const resultado = equilibrarEquipos(titulares, historial, semilla);
  if (!resultado.ok) {
    if (resultado.motivo === 'semilla') {
      return NextResponse.json({ error: 'No hay más propuestas', total: resultado.total }, { status: 400 });
    }
    return NextResponse.json({ error: AVISO_CUPO }, { status: 422 });
  }

  const equipos = await equiposDelPartido(session.supabase, partidoNumero);
  if (!equipos) {
    return NextResponse.json({ error: 'Partido no válido' }, { status: 404 });
  }
  const [primero, segundo] = ordenarEquiposPorId(equipos);
  const lados: LadoPropuesta[] = [
    { ...primero, jugadores: resultado.primero },
    { ...segundo, jugadores: resultado.segundo },
  ];

  const cuerpo: CuerpoPropuesta = {
    semilla,
    indice: resultado.indice,
    total: resultado.total,
    historialDisponible: historial != null,
    equipos: lados,
    notas: resultado.notas,
    avisos: resultado.avisos,
    companeros: historial != null ? resultado.companeros : null,
  };
  return NextResponse.json({ data: cuerpo });
}

function leerSemilla(valor: string | null): number | null {
  if (valor == null || valor === '') return 0;
  if (!/^\d+$/.test(valor)) return null;
  const numero = Number(valor);
  if (!Number.isSafeInteger(numero) || numero > 10000) return null;
  return numero;
}

function titularesDe(filas: unknown[]): JugadorEquilibrio[] {
  const vistos = new Set<number>();
  const titulares: JugadorEquilibrio[] = [];
  for (const fila of filas) {
    if (!fila || typeof fila !== 'object') continue;
    const registro = fila as { estado?: unknown; jugador?: unknown };
    if (registro.estado != null && registro.estado !== 'titular') continue;
    const jugador = jugadorDe(registro.jugador);
    if (!jugador || vistos.has(jugador.id)) continue;
    vistos.add(jugador.id);
    titulares.push(jugador);
  }
  return titulares;
}

function jugadorDe(valor: unknown): JugadorEquilibrio | null {
  const fila = Array.isArray(valor) ? valor[0] : valor;
  if (!fila || typeof fila !== 'object') return null;
  const registro = fila as Record<string, unknown>;
  if (typeof registro.id !== 'number' || typeof registro.nombre !== 'string') return null;
  const posicion: Posicion | null = esPosicion(registro.posicion_principal) ? registro.posicion_principal : null;
  const nivel: Nivel | null = esNivel(registro.nivel) ? registro.nivel : null;
  return { id: registro.id, nombre: registro.nombre, posicion, nivel };
}

async function equiposDelPartido(
  supabase: SessionOk['supabase'],
  partidoId: number,
): Promise<{ id: number; nombre: string; color: string; camiseta: string | null }[] | null> {
  const partido = await supabase
    .from('partidos')
    .select(`
      equipo1:equipos!partidos_equipo1_id_fkey(id, nombre, color, camiseta),
      equipo2:equipos!partidos_equipo2_id_fkey(id, nombre, color, camiseta)
    `)
    .eq('id', partidoId)
    .maybeSingle();
  if (partido.error || !partido.data) {
    if (partido.error) logSupabaseQueryError('propuesta equipos', partido.error);
    return null;
  }
  const lados = [equipoDe(partido.data.equipo1), equipoDe(partido.data.equipo2)];
  if (lados.some((lado) => lado == null)) return null;
  return lados as { id: number; nombre: string; color: string; camiseta: string | null }[];
}

function equipoDe(valor: unknown): { id: number; nombre: string; color: string; camiseta: string | null } | null {
  const fila = Array.isArray(valor) ? valor[0] : valor;
  if (!fila || typeof fila !== 'object') return null;
  const registro = fila as { id?: unknown; nombre?: unknown; color?: unknown; camiseta?: unknown };
  if (typeof registro.id !== 'number' || typeof registro.nombre !== 'string') return null;
  return {
    id: registro.id,
    nombre: registro.nombre,
    color: colorEquipo(registro.color),
    camiseta: rutaCamiseta(registro.camiseta),
  };
}

async function cargarHistorial(
  supabase: SessionOk['supabase'],
  partidoId: number,
): Promise<PartidoHistorial[] | null> {
  try {
    const partidos = await supabase
      .from('partidos')
      .select('id')
      .neq('id', partidoId)
      .order('fecha', { ascending: false })
      .limit(PARTIDOS_HISTORIAL);
    if (partidos.error || !partidos.data) {
      logSupabaseQueryError('propuesta historial partidos', partidos.error);
      return null;
    }
    const ids = partidos.data
      .map((partido) => partido.id)
      .filter((id): id is number => typeof id === 'number');
    if (ids.length === 0) return [];

    const alineaciones = await supabase
      .from('alineaciones')
      .select('partido_id, jugador_id, equipo_id')
      .in('partido_id', ids)
      .not('equipo_id', 'is', null);
    if (alineaciones.error || !alineaciones.data) {
      logSupabaseQueryError('propuesta historial alineaciones', alineaciones.error);
      return null;
    }

    const filas: FilaAlineacionHistorial[] = [];
    for (const fila of alineaciones.data) {
      if (
        typeof fila.partido_id !== 'number'
        || typeof fila.jugador_id !== 'number'
        || typeof fila.equipo_id !== 'number'
      ) continue;
      filas.push({
        partidoId: fila.partido_id,
        jugadorId: fila.jugador_id,
        equipoId: fila.equipo_id,
      });
    }
    return historialDeAlineaciones(ids, filas);
  } catch (error) {
    logSupabaseQueryError('propuesta historial', error);
    return null;
  }
}
