import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/authSession';
import { parseEstadoInscripcion, type EstadoInscripcion } from '@/lib/inscripcionPartido';
import { enviarPushDeEvento, programarPush } from '@/lib/pushEnvio';
import { clienteServiceRole } from '@/lib/supabaseServiceRole';
import { fechaTexto, filasPush, mensajeBaja, suscripcionesDestino } from '@/lib/pushMensajes';
import { respuestaErrorSupabase } from '@/lib/supabaseApiError';

export const dynamic = 'force-dynamic';

const HTTP_POR_CODIGO: Record<string, number> = {
  sin_sesion: 401,
  estado_invalido: 400,
  sin_ficha: 404,
  partido_no_encontrado: 404,
  inscripcion_cerrada: 403,
  cupo_titulares: 409,
};

function objeto(data: unknown): Record<string, unknown> | null {
  if (typeof data === 'string') {
    try {
      const parsed = JSON.parse(data) as unknown;
      if (parsed && typeof parsed === 'object') return parsed as Record<string, unknown>;
    } catch {
      return null;
    }
    return null;
  }
  if (data && typeof data === 'object') return data as Record<string, unknown>;
  return null;
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ partidoId: string }> }) {
  const session = await requireUser();
  if (!session.ok) return session.response;

  const { partidoId } = await params;
  const partidoNumero = Number(partidoId);
  if (!Number.isInteger(partidoNumero)) {
    return NextResponse.json({ error: 'Datos no válidos', code: 'partido_no_encontrado' }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Datos no válidos', code: 'estado_invalido' }, { status: 400 });
  }

  const estado = parseEstadoInscripcion(
    body && typeof body === 'object' ? (body as { estado?: unknown }).estado : null,
  );
  if (!estado) {
    return NextResponse.json({ error: 'Datos no válidos', code: 'estado_invalido' }, { status: 400 });
  }

  const { data, error } = await session.supabase.rpc('registrar_inscripcion_partido', {
    p_partido_id: partidoNumero,
    p_estado: estado,
  });
  if (error) return respuestaErrorSupabase('registrar inscripcion', error);

  const resultado = objeto(data);
  if (!resultado || resultado.ok !== true) {
    const code = typeof resultado?.code === 'string' ? resultado.code : 'estado_invalido';
    return NextResponse.json({ error: code, code }, { status: HTTP_POR_CODIGO[code] ?? 400 });
  }

  const estadoAnterior = resultado.estado_anterior === 'titular'
    || resultado.estado_anterior === 'suplente'
    || resultado.estado_anterior === 'baja'
    ? resultado.estado_anterior as EstadoInscripcion
    : null;
  const jugadorId = typeof resultado.jugador_id === 'number' ? resultado.jugador_id : null;
  const notificar = estadoAnterior === 'titular' && estado === 'baja' && jugadorId !== null;

  let destinatarios = 0;
  if (notificar && jugadorId !== null) {
    const servicio = clienteServiceRole();
    const [jugador, partido, subs] = await Promise.all([
      session.supabase.from('jugadores').select('nombre').eq('id', jugadorId).maybeSingle(),
      session.supabase.from('partidos').select('fecha').eq('id', partidoNumero).maybeSingle(),
      servicio
        ? servicio.rpc('listar_push_suscripciones_baja', {
          p_partido_id: partidoNumero,
          p_user_id: session.user.id,
        })
        : Promise.resolve({ data: [], error: null }),
    ]);
    const nombre = typeof jugador.data?.nombre === 'string' ? jugador.data.nombre : '';
    const fecha = fechaTexto(partido.data?.fecha);
    destinatarios = suscripcionesDestino(
      { tipo: 'baja', apuntados: [], jugadorBajaId: jugadorId, userIdBaja: session.user.id },
      filasPush(subs.data),
    ).length;
    if (nombre && fecha) {
      await programarPush(session.supabase, (cliente) => enviarPushDeEvento(
        cliente,
        mensajeBaja(nombre, fecha, partidoNumero),
        { tipo: 'baja', apuntados: [], jugadorBajaId: jugadorId, userIdBaja: session.user.id },
        partidoNumero,
        'baja',
        null,
        session.user.id,
      ));
    }
  }

  return NextResponse.json({
    ok: true,
    estado,
    estadoAnterior,
    notificacion: notificar,
    destinatarios,
  });
}
