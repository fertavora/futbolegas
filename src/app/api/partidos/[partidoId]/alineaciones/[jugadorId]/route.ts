import { requireAdmin } from '@/lib/authSession';
import { cuerpoRpc, estadoHttpAlta, ordenLlegadaDe, resolverEstadoAlta } from '@/lib/altaJugadorPartido';
import { esAccionPromoverTitular, estadoHttpPromocion } from '@/lib/titularPendiente';
import { enviarPushDeEvento, programarPush } from '@/lib/pushEnvio';
import { fechaTexto, mensajeBaja, mensajeTitularAConfirmar } from '@/lib/pushMensajes';
import { respuestaErrorSupabase, respuestaSiCeroFilas } from '@/lib/supabaseApiError';
import { isSupabaseConnectionError, logSupabaseQueryError } from '@/lib/supabaseLog';
import { NextResponse, NextRequest } from 'next/server';

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ partidoId: string, jugadorId: string }> }) {
  const session = await requireAdmin();
  if (!session.ok) return session.response;

  const { partidoId, jugadorId } = (await params);
  const partidoNumero = Number(partidoId);
  const jugadorNumero = Number(jugadorId);
  const contexto = Number.isInteger(partidoNumero) && Number.isInteger(jugadorNumero)
    ? await Promise.all([
      session.supabase.from('jugadores').select('nombre, user_id').eq('id', jugadorNumero).maybeSingle(),
      session.supabase.from('partidos').select('fecha').eq('id', partidoNumero).maybeSingle(),
      session.supabase.from('alineaciones').select('jugador_id, estado').eq('partido_id', partidoNumero),
    ])
    : null;

  const { data, error } = await session.supabase
    .from('alineaciones')
    .delete()
    .eq('partido_id', partidoId)
    .eq('jugador_id', jugadorId)
    .select('id');

  if(error) {
    return respuestaErrorSupabase('alineaciones delete', error);
  }
  const sinFila = respuestaSiCeroFilas(
    'alineaciones delete',
    data,
    `no se borró la alineación del partido ${partidoId} para el jugador ${jugadorId}`,
  );
  if (sinFila) return sinFila;

  if (contexto && Number.isInteger(partidoNumero) && Number.isInteger(jugadorNumero)) {
    const [jugador, partido, alineaciones] = contexto;
    const fecha = fechaTexto(partido.data?.fecha);
    const nombre = typeof jugador.data?.nombre === 'string' ? jugador.data.nombre : '';
    const filas = (alineaciones.data ?? []) as { jugador_id: number; estado: string | null }[];
    const apuntados = filas
      .map((fila) => fila.jugador_id)
      .filter((id): id is number => Number.isInteger(id));
    const propia = filas.find((fila) => fila.jugador_id === jugadorNumero);
    const userId = typeof jugador.data?.user_id === 'string' ? jugador.data.user_id : null;
    // Quitar a un suplente o a quien ya estaba de baja no avisa. Solo la plaza de titular.
    if (propia?.estado === 'titular' && fecha && nombre) {
      await programarPush(session.supabase, (cliente) => enviarPushDeEvento(
        cliente,
        mensajeBaja(nombre, fecha, partidoNumero),
        { tipo: 'baja', apuntados, jugadorBajaId: jugadorNumero, userIdBaja: userId },
        partidoNumero,
      ));
    }
  }

  return new NextResponse(null, { status: 204 });
}

function respuestaDuplicado(error: unknown) {
  logSupabaseQueryError('alineaciones insert', error);
  return NextResponse.json({ error: { code: '23505' } }, { status: 500 });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ partidoId: string, jugadorId: string }> }) {
  const session = await requireAdmin();
  if (!session.ok) return session.response;

  const { partidoId, jugadorId } = (await params);
  const partidoNumero = Number(partidoId);
  const jugadorNumero = Number(jugadorId);
  if (!Number.isInteger(partidoNumero) || !Number.isInteger(jugadorNumero)) {
    return NextResponse.json({ error: 'Datos no válidos', code: 'datos_invalidos' }, { status: 400 });
  }

  const crudo = await request.text();
  let body: unknown = null;
  if (crudo.trim()) {
    try {
      body = JSON.parse(crudo) as unknown;
    } catch {
      return NextResponse.json({ error: 'Datos no válidos', code: 'estado_invalido' }, { status: 400 });
    }
  }

  const estado = resolverEstadoAlta(body);
  if (!estado.ok) {
    return NextResponse.json({ error: 'Datos no válidos', code: 'estado_invalido' }, { status: 400 });
  }

  // Cupo, orden de llegada y el INSERT van juntos en agregar_jugador_partido.
  // Las altas no generan push en ninguno de los tres estados. Una baja directa
  // deja baja_titular_en a null: no libera plaza de titular ni avisa.
  const { data, error } = await session.supabase.rpc('agregar_jugador_partido', {
    p_partido_id: partidoNumero,
    p_jugador_id: jugadorNumero,
    p_estado: estado.estado,
  });

  if (error) {
    if (error.code === '23505' && !isSupabaseConnectionError(error)) {
      return respuestaDuplicado(error);
    }
    return respuestaErrorSupabase('alineaciones insert', error);
  }

  const resultado = cuerpoRpc(data);
  if (!resultado || resultado.ok !== true) {
    const code = typeof resultado?.code === 'string' ? resultado.code : 'estado_invalido';
    if (code === '23505') return respuestaDuplicado({ code: '23505' });
    if (code === 'cupo_titulares') {
      return NextResponse.json({ code: 'cupo_titulares' }, { status: estadoHttpAlta(code) });
    }
    return NextResponse.json({ error: 'Datos no válidos', code }, { status: estadoHttpAlta(code) });
  }

  return NextResponse.json({
    ok: true,
    id: resultado.id,
    estado: resultado.estado,
    orden_llegada: ordenLlegadaDe(resultado.orden_llegada),
  }, { status: 201 });
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ partidoId: string, jugadorId: string }> }) {
  const session = await requireAdmin();
  if (!session.ok) return session.response;

  const { partidoId, jugadorId } = (await params);
  const partidoNumero = Number(partidoId);
  const jugadorNumero = Number(jugadorId);
  if (!Number.isInteger(partidoNumero) || !Number.isInteger(jugadorNumero)) {
    return NextResponse.json({ error: 'Datos no válidos', code: 'datos_invalidos' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Datos no válidos', code: 'accion_invalida' }, { status: 400 });
  }
  if (!esAccionPromoverTitular(body)) {
    return NextResponse.json({ error: 'Datos no válidos', code: 'accion_invalida' }, { status: 400 });
  }

  const { data, error } = await session.supabase.rpc('promover_suplente_a_titular', {
    p_partido_id: partidoNumero,
    p_jugador_id: jugadorNumero,
  });
  if (error) return respuestaErrorSupabase('promover suplente', error);

  const resultado = cuerpoRpc(data);
  if (!resultado || resultado.ok !== true) {
    const code = typeof resultado?.code === 'string' ? resultado.code : 'datos_invalidos';
    if (code === 'cupo_titulares') {
      return NextResponse.json({ code: 'cupo_titulares' }, { status: estadoHttpPromocion(code) });
    }
    return NextResponse.json({ error: 'Datos no válidos', code }, { status: estadoHttpPromocion(code) });
  }

  // El cambio ya está guardado. Sin suscripción o si el push falla, no se revierte.
  try {
    const partido = await session.supabase.from('partidos').select('fecha').eq('id', partidoNumero).maybeSingle();
    const fecha = fechaTexto(partido.data?.fecha);
    const mensaje = fecha ? mensajeTitularAConfirmar(fecha) : null;
    const userId = typeof resultado.user_id === 'string' ? resultado.user_id : null;
    if (mensaje) {
      await programarPush(session.supabase, (cliente) => enviarPushDeEvento(
        cliente,
        mensaje,
        { tipo: 'titular_a_confirmar', jugadorId: jugadorNumero, userId },
        partidoNumero,
      ));
    }
  } catch (error) {
    logSupabaseQueryError('promover suplente push', error);
  }

  return NextResponse.json({
    ok: true,
    estado: 'titular',
    pendiente_confirmacion: true,
  });
}
