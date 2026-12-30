import { NextResponse, type NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/authSession';
import { requireMiembroGrupo } from '@/lib/grupoServidor';
import { enviarPushDeEvento, programarPush } from '@/lib/pushEnvio';
import { debeAvisarAdminConcedido, mensajeAdminConcedido } from '@/lib/pushMensajes';

type ErrorRpc = { code?: string; message?: string };

function respuestaRpc(error: ErrorRpc) {
  const code = error.code ?? '';
  const texto = error.message ?? '';
  if (code === '42501' || /forbidden|no autorizado/i.test(texto)) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
  }
  if (code === 'P0002' || /no encontrado/i.test(texto)) {
    return NextResponse.json({ error: 'Jugador no encontrado' }, { status: 404 });
  }
  if (/sin cuenta/i.test(texto)) {
    return NextResponse.json({ error: 'Necesita cuenta vinculada para ser administrador' }, { status: 400 });
  }
  if (code === '22023') {
    return NextResponse.json({ error: 'No se pudo cambiar el permiso' }, { status: 400 });
  }
  console.error(texto || 'admin_set_jugador_admin');
  return NextResponse.json({ error: 'No se pudo cambiar el permiso' }, { status: 500 });
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ jugadorId: string }> }) {
  const session = await requireAdmin();
  if (!session.ok) return session.response;
  const ctxGrupo = await requireMiembroGrupo(request);

  const { jugadorId } = await params;
  const id = Number(jugadorId);
  if (!Number.isInteger(id) || id < 1) {
    return NextResponse.json({ error: 'Jugador no válido' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }

  const esAdmin = body && typeof body === 'object' ? (body as { es_admin?: unknown }).es_admin : undefined;
  if (typeof esAdmin !== 'boolean') {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }

  const previo = await session.supabase
    .from('jugadores')
    .select('es_admin, user_id')
    .eq('id', id)
    .maybeSingle();

  if (previo.error) {
    console.error(previo.error.message);
    return NextResponse.json({ error: 'No se pudo cambiar el permiso' }, { status: 500 });
  }
  if (!previo.data) {
    return NextResponse.json({ error: 'Jugador no encontrado' }, { status: 404 });
  }

  const { error } = await session.supabase.rpc('admin_set_jugador_admin', {
    p_jugador_id: id,
    p_es_admin: esAdmin,
  });
  if (error) return respuestaRpc(error);

  const antes = previo.data.es_admin === true;
  const userId = typeof previo.data.user_id === 'string' ? previo.data.user_id : null;
  if (debeAvisarAdminConcedido(antes, esAdmin)) {
    try {
      await programarPush(session.supabase, (cliente) => enviarPushDeEvento(
        cliente,
        mensajeAdminConcedido(),
        { tipo: 'admin_concedido', jugadorId: id, userId },
        undefined,
        'general',
        ctxGrupo.ok ? ctxGrupo.grupo.slug : null,
      ));
    } catch (fallo) {
      console.error(fallo instanceof Error ? fallo.message : 'aviso de administrador');
    }
  }

  return NextResponse.json({ ok: true, id, es_admin: esAdmin });
}
