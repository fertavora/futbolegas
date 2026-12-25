import { createHash, randomBytes } from 'crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminGrupo } from '@/lib/grupoServidor';
import { INVITACION_DIAS } from '@/lib/invitacion';
import { normalizarInvitacionPendiente } from '@/lib/invitacionesAdmin';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const session = await requireAdminGrupo(request);
  if (!session.ok) return session.response;

  const ahora = new Date().toISOString();
  const { data, error } = await session.supabase
    .from('invitaciones')
    .select('id, expires_at, jugador:jugadores!invitaciones_jugador_id_fkey(id, nombre)')
    .eq('grupo_id', session.grupo.id)
    .not('jugador_id', 'is', null)
    .is('used_at', null)
    .gt('expires_at', ahora)
    .order('expires_at', { ascending: true });

  if (error) {
    console.error(error.message);
    return NextResponse.json({ error: 'No se pudieron cargar las invitaciones' }, { status: 500 });
  }

  const filas = (data ?? []).flatMap((fila) => {
    const normal = normalizarInvitacionPendiente(fila);
    return normal ? [normal] : [];
  });

  return NextResponse.json({ data: filas });
}

export async function POST(request: NextRequest) {
  const session = await requireAdminGrupo(request);
  if (!session.ok) return session.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }

  const bruto = body && typeof body === 'object' ? (body as { jugador_id?: unknown }).jugador_id : null;
  const jugadorId = typeof bruto === 'number' ? bruto : Number(bruto);

  if (!Number.isInteger(jugadorId) || jugadorId < 1) {
    return NextResponse.json({ error: 'La invitación personal necesita una ficha' }, { status: 400 });
  }

  const ficha = await session.supabase
    .from('jugadores')
    .select('id, user_id')
    .eq('id', jugadorId)
    .maybeSingle();
  if (ficha.error) {
    return NextResponse.json({ error: 'No se pudo crear el enlace' }, { status: 500 });
  }
  if (!ficha.data) {
    return NextResponse.json({ error: 'Jugador no encontrado' }, { status: 404 });
  }
  if (ficha.data.user_id) {
    return NextResponse.json({ error: 'Ese jugador ya tiene una cuenta vinculada' }, { status: 409 });
  }

  const miembro = await session.supabase
    .from('grupo_miembros')
    .select('jugador_id')
    .eq('grupo_id', session.grupo.id)
    .eq('jugador_id', jugadorId)
    .eq('activo', true)
    .maybeSingle();
  if (!miembro.data) {
    return NextResponse.json({ error: 'Jugador no encontrado' }, { status: 404 });
  }

  await session.supabase
    .from('invitaciones')
    .delete()
    .eq('jugador_id', jugadorId)
    .eq('grupo_id', session.grupo.id)
    .is('used_at', null);

  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + INVITACION_DIAS * 24 * 60 * 60 * 1000).toISOString();

  const creada = await session.supabase.from('invitaciones').insert({
    token_hash: tokenHash,
    jugador_id: jugadorId,
    expires_at: expiresAt,
    created_by: session.user.id,
    grupo_id: session.grupo.id,
  }).select('id').single();

  if (creada.error || !creada.data) {
    console.error(creada.error?.message ?? 'sin id');
    return NextResponse.json({ error: 'No se pudo crear el enlace' }, { status: 500 });
  }

  return NextResponse.json({
    id: creada.data.id,
    path: `/unirme/${token}`,
    expires_at: expiresAt,
  });
}
