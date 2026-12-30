import { requireAdmin } from '@/lib/authSession';
import { requireMiembroGrupo } from '@/lib/grupoServidor';
import { nowInLeagueTimezone } from '@/lib/dateUtils';
import { enviarPushDeEvento, programarPush } from '@/lib/pushEnvio';
import {
  debeNotificarResultado,
  fechaTexto,
  idsApuntados,
  mensajePartidoCancelado,
  mensajeResultadoPartido,
  nombreDeEquipo,
} from '@/lib/pushMensajes';
import { respuestaErrorSupabase, respuestaSiCeroFilas } from '@/lib/supabaseApiError';
import { logSupabaseQueryError } from '@/lib/supabaseLog';
import { Partido } from '@/types/Partido';
import { NextResponse, NextRequest } from 'next/server';

export async function GET(request: NextRequest, { params }: { params: Promise<{ partidoId: string }> }) {
  const ctx = await requireMiembroGrupo(request);
  if (!ctx.ok) return ctx.response;
  const { partidoId } = (await params);

  const partidosData = await ctx.supabase
    .from('partidos')
    .select(`
      id,
      fecha,
      equipo1_goles,
      equipo2_goles,
      campo_id,
      campo:campos!partidos_campo_id_fkey(id, grupo_id, nombre, direccion, lat, lng, google_maps_url),
      equipo1:equipos!partidos_equipo1_id_fkey(id, nombre, color, camiseta),
      equipo2:equipos!partidos_equipo2_id_fkey(id, nombre, color, camiseta),
      temporada:temporadas!partidos_temporada_id_fkey (nombre)
    `)
    .eq('id', partidoId)
    .eq('grupo_id', ctx.grupo.id);

  if (partidosData.error) {
    return respuestaErrorSupabase('partidos select', partidosData.error);
  }

  return NextResponse.json(partidosData);
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ partidoId: string }> }) {
  const session = await requireAdmin();
  if (!session.ok) return session.response;

  const { partidoId } = (await params);
  const body: Partido = await request.json();
  const partidoNumero = Number(partidoId);
  const previo = Number.isInteger(partidoNumero)
    ? await session.supabase
      .from('partidos')
      .select(`
        fecha,
        equipo1_goles,
        equipo2_goles,
        equipo1:equipos!partidos_equipo1_id_fkey(id, nombre, color, camiseta),
        equipo2:equipos!partidos_equipo2_id_fkey(id, nombre, color, camiseta)
      `)
      .eq('id', partidoNumero)
      .maybeSingle()
    : null;
  if (previo?.error) {
    // Sin el marcador anterior no se puede saber si es el primer guardado.
    // El resultado se guarda igual; el aviso, no.
    logSupabaseQueryError('partidos select resultado', previo.error);
  }

  const ctxGrupo = await requireMiembroGrupo(request);
  const sistema = ctxGrupo.ok
    ? {
      puntos_victoria: ctxGrupo.grupo.puntos_victoria,
      puntos_empate: ctxGrupo.grupo.puntos_empate,
      puntos_derrota: ctxGrupo.grupo.puntos_derrota,
    }
    : { puntos_victoria: 5, puntos_empate: 2, puntos_derrota: 1 };

  // puntaje
  const dif = body.equipo1_goles - body.equipo2_goles;
  const puntosGanador = sistema.puntos_victoria;
  const puntosPerdedor = sistema.puntos_derrota;
  const puntosEmpate = sistema.puntos_empate;

  if(dif === 0){
    //empate
    const empateResponse = await session.supabase
      .from('alineaciones')
      .update({puntos: puntosEmpate})
      .eq('partido_id', partidoId)
      .select('id');

    if (empateResponse.error) {
      return respuestaErrorSupabase('alineaciones update', empateResponse.error);
    }
    const empateVacio = respuestaSiCeroFilas(
      'alineaciones update',
      empateResponse.data,
      `no se actualizaron puntos del partido ${partidoId}`,
    );
    if (empateVacio) return empateVacio;

  } else if (dif > 0) {
    // gano equipo1
    const ganadorResponse = await session.supabase
      .from('alineaciones')
      .update({puntos: puntosGanador})
      .eq('partido_id', partidoId)
      .eq('equipo_id', body.equipo1.id)
      .select('id');

    if (ganadorResponse.error) {
      return respuestaErrorSupabase('alineaciones update', ganadorResponse.error);
    }
    const ganadorVacio = respuestaSiCeroFilas(
      'alineaciones update',
      ganadorResponse.data,
      `no se actualizaron puntos del partido ${partidoId} (equipo ${body.equipo1.id})`,
    );
    if (ganadorVacio) return ganadorVacio;

    // guarda 1 a quien perdio
    const perdedorResponse = await session.supabase
      .from('alineaciones')
      .update({puntos: puntosPerdedor})
      .eq('partido_id', partidoId)
      .eq('equipo_id', body.equipo2.id)
      .select('id');

    if (perdedorResponse.error) {
      return respuestaErrorSupabase('alineaciones update', perdedorResponse.error);
    }
    const perdedorVacio = respuestaSiCeroFilas(
      'alineaciones update',
      perdedorResponse.data,
      `no se actualizaron puntos del partido ${partidoId} (equipo ${body.equipo2.id})`,
    );
    if (perdedorVacio) return perdedorVacio;
  } else {
    //gano equipo2
    const ganadorResponse = await session.supabase
      .from('alineaciones')
      .update({puntos: puntosGanador})
      .eq('partido_id', partidoId)
      .eq('equipo_id', body.equipo2.id)
      .select('id');

    if (ganadorResponse.error) {
      return respuestaErrorSupabase('alineaciones update', ganadorResponse.error);
    }
    const ganadorVacio = respuestaSiCeroFilas(
      'alineaciones update',
      ganadorResponse.data,
      `no se actualizaron puntos del partido ${partidoId} (equipo ${body.equipo2.id})`,
    );
    if (ganadorVacio) return ganadorVacio;

    // guarda 1 a quien perdio
    const perdedorResponse = await session.supabase
      .from('alineaciones')
      .update({puntos: puntosPerdedor})
      .eq('partido_id', partidoId)
      .eq('equipo_id', body.equipo1.id)
      .select('id');

    if (perdedorResponse.error) {
      return respuestaErrorSupabase('alineaciones update', perdedorResponse.error);
    }
    const perdedorVacio = respuestaSiCeroFilas(
      'alineaciones update',
      perdedorResponse.data,
      `no se actualizaron puntos del partido ${partidoId} (equipo ${body.equipo1.id})`,
    );
    if (perdedorVacio) return perdedorVacio;
  }

  const updateResponse = await session.supabase
    .from('partidos')
    .update({ equipo1_goles: body.equipo1_goles, equipo2_goles: body.equipo2_goles })
    .eq('id', partidoId)
    .select();

  if(updateResponse.error) {
    return respuestaErrorSupabase('partidos update', updateResponse.error);
  }
  const marcadorVacio = respuestaSiCeroFilas(
    'partidos update',
    updateResponse.data,
    `no se actualizó el marcador del partido ${partidoId}`,
  );
  if (marcadorVacio) return marcadorVacio;

  const fila = previo && !previo.error ? previo.data : null;
  const fecha = fechaTexto(fila?.fecha);
  if (
    fila
    && fecha
    && Number.isInteger(partidoNumero)
    && debeNotificarResultado(fila.equipo1_goles, fila.equipo2_goles, fecha, nowInLeagueTimezone())
  ) {
    await programarPush(session.supabase, (cliente) => enviarPushDeEvento(
      cliente,
      mensajeResultadoPartido({
        fecha,
        partidoId: partidoNumero,
        equipo1: nombreDeEquipo(fila.equipo1),
        equipo2: nombreDeEquipo(fila.equipo2),
        goles1: body.equipo1_goles,
        goles2: body.equipo2_goles,
      }),
      { tipo: 'resultado_guardado' },
      partidoNumero,
    ));
  }

  return new NextResponse(null, { status: 204 });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ partidoId: string }> }) {
  const session = await requireAdmin();
  if (!session.ok) return session.response;
  const ctxGrupo = await requireMiembroGrupo(request);

  const { partidoId } = await params;
  const partidoNumero = Number(partidoId);
  const previo = Number.isInteger(partidoNumero)
    ? await session.supabase.from('partidos').select('fecha').eq('id', partidoNumero).maybeSingle()
    : null;
  // Antes del DELETE: la FK alineaciones_partido_id_fkey es ON DELETE CASCADE
  // y las filas de los convocados desaparecen con el partido.
  const convocados = Number.isInteger(partidoNumero)
    ? await session.supabase.from('alineaciones').select('jugador_id').eq('partido_id', partidoNumero)
    : null;

  const { data, error } = await session.supabase
    .from('partidos')
    .delete()
    .eq('id', partidoId)
    .select('id');

  if (error) {
    return respuestaErrorSupabase('partidos delete', error);
  }
  const sinFila = respuestaSiCeroFilas(
    'partidos delete',
    data,
    `no se borró el partido ${partidoId}`,
  );
  if (sinFila) return sinFila;

  const fecha = fechaTexto(previo?.data?.fecha);
  if (fecha && Number.isInteger(partidoNumero)) {
    const apuntados = idsApuntados(convocados?.data);
    await programarPush(session.supabase, (cliente) => enviarPushDeEvento(
      cliente,
      mensajePartidoCancelado(fecha),
      { tipo: 'partido_cancelado', apuntados },
      partidoNumero,
      'general',
      ctxGrupo.ok ? ctxGrupo.grupo.slug : null,
    ));
  }

  return new NextResponse(null, { status: 204 });
}
