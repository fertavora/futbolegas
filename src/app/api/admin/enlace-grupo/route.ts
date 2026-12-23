import { createHash, randomBytes } from 'crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminGrupo } from '@/lib/grupoServidor';
import { rutaEnlaceGrupo } from '@/lib/enlaceGrupo';

export const dynamic = 'force-dynamic';

type FilaEnlace = {
  id: string;
  token: string | null;
  activo: boolean;
};

async function enlaceActivo(session: Awaited<ReturnType<typeof requireAdminGrupo>> & { ok: true }) {
  return session.supabase
    .from('enlaces_unirse')
    .select('id, token, activo')
    .eq('grupo_id', session.grupo.id)
    .eq('activo', true)
    .maybeSingle();
}

export async function GET(request: NextRequest) {
  const session = await requireAdminGrupo(request);
  if (!session.ok) return session.response;

  const actual = await enlaceActivo(session);
  if (actual.error) {
    console.error(actual.error.message);
    return NextResponse.json({ error: 'No se pudo leer el enlace del grupo' }, { status: 500 });
  }

  const fila = actual.data as FilaEnlace | null;
  if (!fila) {
    return NextResponse.json({
      estado: 'desactivado',
      nombre: session.grupo.nombre,
      path: null,
    });
  }
  if (!fila.token) {
    return NextResponse.json({
      estado: 'sin_copia',
      nombre: session.grupo.nombre,
      path: null,
    });
  }
  return NextResponse.json({
    estado: 'activo',
    nombre: session.grupo.nombre,
    path: rutaEnlaceGrupo(fila.token),
  });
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
  const accion = body && typeof body === 'object' ? (body as { accion?: unknown }).accion : null;
  if (accion !== 'regenerar' && accion !== 'desactivar' && accion !== 'crear') {
    return NextResponse.json({ error: 'Acción no válida' }, { status: 400 });
  }

  const actual = await enlaceActivo(session);
  if (actual.error) {
    console.error(actual.error.message);
    return NextResponse.json({ error: 'No se pudo leer el enlace del grupo' }, { status: 500 });
  }
  const fila = actual.data as FilaEnlace | null;

  if (accion === 'desactivar') {
    if (!fila) {
      return NextResponse.json({ estado: 'desactivado', nombre: session.grupo.nombre, path: null });
    }
    const baja = await session.supabase
      .from('enlaces_unirse')
      .update({ activo: false, token: null, revocado_at: new Date().toISOString() })
      .eq('id', fila.id)
      .eq('grupo_id', session.grupo.id);
    if (baja.error) {
      console.error(baja.error.message);
      return NextResponse.json({ error: 'No se pudo desactivar el enlace' }, { status: 500 });
    }
    return NextResponse.json({ estado: 'desactivado', nombre: session.grupo.nombre, path: null });
  }

  if (fila) {
    const baja = await session.supabase
      .from('enlaces_unirse')
      .update({ activo: false, token: null, revocado_at: new Date().toISOString() })
      .eq('id', fila.id)
      .eq('grupo_id', session.grupo.id);
    if (baja.error) {
      console.error(baja.error.message);
      return NextResponse.json({ error: 'No se pudo crear el enlace' }, { status: 500 });
    }
  }

  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const alta = await session.supabase.from('enlaces_unirse').insert({
    grupo_id: session.grupo.id,
    token_hash: tokenHash,
    token,
    activo: true,
    created_by: session.user.id,
  });
  if (alta.error) {
    console.error(alta.error.message);
    return NextResponse.json({ error: 'No se pudo crear el enlace' }, { status: 500 });
  }

  return NextResponse.json({
    estado: 'activo',
    nombre: session.grupo.nombre,
    path: rutaEnlaceGrupo(token),
  });
}
