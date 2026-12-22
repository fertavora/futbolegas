import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/authSession';
import { nombrePerfilValido } from '@/lib/onboarding';
import { esPosicion } from '@/lib/playerOptions';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const session = await requireUser();
  if (!session.ok) return session.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }

  const fila = body && typeof body === 'object' ? body as { nombre?: unknown; posicion_principal?: unknown } : {};
  if (!nombrePerfilValido(fila.nombre)) {
    return NextResponse.json({ error: 'El nombre tiene que tener entre 2 y 80 caracteres' }, { status: 400 });
  }
  const posicion = fila.posicion_principal == null || fila.posicion_principal === ''
    ? null
    : fila.posicion_principal;
  if (posicion != null && !esPosicion(posicion)) {
    return NextResponse.json({ error: 'La posición no es válida' }, { status: 400 });
  }

  const rpc = await session.supabase.rpc('asegurar_ficha_propia', {
    p_nombre: fila.nombre.trim(),
    p_posicion: posicion,
  });
  if (rpc.error) {
    console.error(rpc.error.message);
    return NextResponse.json({ error: 'No se pudo guardar el perfil' }, { status: 500 });
  }
  const resultado = rpc.data as { ok?: boolean; codigo?: string; jugador_id?: number } | null;
  if (!resultado?.ok) {
    return NextResponse.json({ error: 'No se pudo guardar el perfil' }, { status: 400 });
  }
  return NextResponse.json({ ok: true, jugador_id: resultado.jugador_id });
}
