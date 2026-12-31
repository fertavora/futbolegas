import { NextRequest, NextResponse } from 'next/server';
import { requireUser, usuarioEsAdmin, usuarioEsSuperAdmin } from '@/lib/authSession';
import { detalleSeguro, endpointCorto, pushError, pushInfo } from '@/lib/pushLog';
import { endpointPushPermitido } from '@/lib/endpointPushPermitido';
import { errorAltaSuscripcion, leerEndpointPush, leerSuscripcionPush } from '@/lib/suscripcionPush';

export const dynamic = 'force-dynamic';

const UNIQUE_VIOLATION = '23505';

async function jugadorVinculado(session: Awaited<ReturnType<typeof requireUser>> & { ok: true }) {
  const perfil = await session.supabase
    .from('jugadores')
    .select('id')
    .eq('user_id', session.user.id)
    .maybeSingle();
  if (perfil.data && typeof perfil.data.id === 'number') return { jugadorId: perfil.data.id };
  if (perfil.error) {
    return { error: NextResponse.json({ error: 'No se pudo leer el perfil' }, { status: 500 }) };
  }
  if (await usuarioEsSuperAdmin(session.supabase, session.user)) return { jugadorId: null as number | null };
  return { error: NextResponse.json({ error: 'No hay un jugador vinculado a esta cuenta' }, { status: 404 }) };
}

export async function GET() {
  const session = await requireUser();
  if (!session.ok) return session.response;

  const { data, error } = await session.supabase
    .from('push_subscriptions')
    .select('endpoint')
    .eq('user_id', session.user.id);

  if (error) {
    return NextResponse.json({ error: 'No se pudieron leer las suscripciones' }, { status: 500 });
  }

  return NextResponse.json({
    suscripciones: (data ?? []).map((fila) => ({ endpoint: fila.endpoint })),
  });
}

export async function POST(request: NextRequest) {
  const session = await requireUser();
  if (!session.ok) return session.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }

  const suscripcion = leerSuscripcionPush(body);
  if (!suscripcion) {
    const error = errorAltaSuscripcion(body);
    const endpoint = body && typeof body === 'object' && typeof (body as { endpoint?: unknown }).endpoint === 'string'
      ? (body as { endpoint: string }).endpoint
      : '';
    if (endpoint.trim() && !endpointPushPermitido(endpoint)) {
      pushInfo(`suscripción rechazada endpoint=${endpointCorto(endpoint)}`);
    }
    return NextResponse.json({ error }, { status: 400 });
  }

  const vinculo = await jugadorVinculado(session);
  if ('error' in vinculo && vinculo.error) return vinculo.error;

  const userAgent = request.headers.get('user-agent')?.slice(0, 300) ?? null;
  // La política RLS exige es_admin = is_admin() (admin de cualquier grupo).
  // usuarioEsAdmin() mira solo el grupo activo y descuadraba el alta.
  const adminRls = await session.supabase.rpc('is_admin');
  if (adminRls.error) {
    pushError(`suscribir error is_admin (${detalleSeguro(adminRls.error)})`);
    return NextResponse.json({ error: 'No se pudo guardar la suscripción' }, { status: 500 });
  }
  const fila = {
    endpoint: suscripcion.endpoint,
    p256dh: suscripcion.p256dh,
    auth: suscripcion.auth,
    user_agent: userAgent,
    es_admin: adminRls.data === true,
    jugador_id: vinculo.jugadorId,
  };

  const propia = await session.supabase
    .from('push_subscriptions')
    .select('id')
    .eq('endpoint', suscripcion.endpoint)
    .eq('user_id', session.user.id)
    .maybeSingle();

  const quien = fila.es_admin ? 'admin' : `jugador=${vinculo.jugadorId ?? '-'}`;
  const corto = endpointCorto(suscripcion.endpoint);

  if (propia.error) {
    pushError(`suscribir ${quien} error lectura (${detalleSeguro(propia.error)}) endpoint=${corto}`);
    return NextResponse.json({ error: 'No se pudo guardar la suscripción' }, { status: 500 });
  }

  if (propia.data) {
    const actualizada = await session.supabase
      .from('push_subscriptions')
      .update(fila)
      .eq('id', propia.data.id)
      .eq('user_id', session.user.id);
    if (actualizada.error) {
      pushError(`suscribir ${quien} error actualización (${detalleSeguro(actualizada.error)}) endpoint=${corto}`);
      return NextResponse.json({ error: 'No se pudo guardar la suscripción' }, { status: 400 });
    }
    pushInfo(`suscripción actualizada ${quien} endpoint=${corto}`);
    return NextResponse.json({ ok: true });
  }

  const creada = await session.supabase
    .from('push_subscriptions')
    .insert({ ...fila, user_id: session.user.id });

  if (creada.error) {
    if (creada.error.code === UNIQUE_VIOLATION) {
      pushError(`suscribir ${quien} endpoint ya usado por otra cuenta endpoint=${corto}`);
      return NextResponse.json({ error: 'Esa suscripción ya está registrada en otra cuenta' }, { status: 409 });
    }
    pushError(`suscribir ${quien} error alta (${detalleSeguro(creada.error)}) endpoint=${corto}`);
    return NextResponse.json({ error: 'No se pudo guardar la suscripción' }, { status: 400 });
  }

  pushInfo(`suscripción creada ${quien} endpoint=${corto}`);
  return NextResponse.json({ ok: true }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const session = await requireUser();
  if (!session.ok) return session.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }

  const endpoint = leerEndpointPush(body);
  if (!endpoint) {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }

  const quien = await usuarioEsAdmin(session.supabase, session.user) ? 'admin' : 'jugador';
  const corto = endpointCorto(endpoint);
  const { error, count } = await session.supabase
    .from('push_subscriptions')
    .delete({ count: 'exact' })
    .eq('endpoint', endpoint)
    .eq('user_id', session.user.id);

  if (error) {
    pushError(`desuscribir ${quien} error (${detalleSeguro(error)}) endpoint=${corto}`);
    return NextResponse.json({ error: 'No se pudo borrar la suscripción' }, { status: 500 });
  }

  pushInfo(`desuscribir ${quien} borradas=${count ?? 0} endpoint=${corto}`);
  return new NextResponse(null, { status: 204 });
}
