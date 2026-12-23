import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabaseAuthServer';
import { tokenInvitacionValido } from '@/lib/invitacion';
import { requireUser } from '@/lib/authSession';
import { COOKIE_GRUPO_ACTIVO } from '@/lib/grupo';

export const dynamic = 'force-dynamic';

type VistaUnirme = {
  estado?: string;
  tipo?: string;
};

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!tokenInvitacionValido(token)) {
    return NextResponse.json({ estado: 'invalida' }, { status: 404 });
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('vista_unirme', { p_token: token });
  if (error) {
    console.error(error.message);
    return NextResponse.json({ error: 'No se pudo leer la invitación' }, { status: 500 });
  }
  const vista = data && typeof data === 'object' ? data as VistaUnirme : { estado: 'invalida' };
  const status = vista.estado === 'valida' ? 200 : 404;
  return NextResponse.json(vista, { status });
}

export async function POST(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const session = await requireUser();
  if (!session.ok) return session.response;

  const { token } = await params;
  if (!tokenInvitacionValido(token)) {
    return NextResponse.json({ error: 'Enlace no válido' }, { status: 400 });
  }

  const vistaRpc = await session.supabase.rpc('vista_unirme', { p_token: token });
  const vista = vistaRpc.data && typeof vistaRpc.data === 'object' ? vistaRpc.data as VistaUnirme : null;
  if (vistaRpc.error || !vista || vista.estado !== 'valida') {
    return NextResponse.json({ error: 'Enlace no válido' }, { status: 404 });
  }

  const rpc = vista.tipo === 'grupo'
    ? await session.supabase.rpc('unirse_con_enlace', { p_token: token })
    : await session.supabase.rpc('aceptar_invitacion_unirme', { p_token: token });

  if (rpc.error) {
    console.error(rpc.error.message);
    return NextResponse.json({ error: 'No se pudo unir al grupo' }, { status: 500 });
  }
  const resultado = rpc.data as { ok?: boolean; codigo?: string; slug?: string; ya_miembro?: boolean } | null;
  if (!resultado?.ok || !resultado.slug) {
    if (resultado?.codigo === 'sin_ficha') {
      return NextResponse.json({ error: 'Completa tu perfil antes de unirte', codigo: 'sin_ficha' }, { status: 409 });
    }
    if (resultado?.codigo === 'archivado') {
      return NextResponse.json({ error: 'Este grupo está archivado' }, { status: 410 });
    }
    return NextResponse.json({ error: 'Enlace no válido' }, { status: 404 });
  }

  const response = NextResponse.json({
    ok: true,
    slug: resultado.slug,
    ya_miembro: resultado.ya_miembro === true || resultado.codigo === 'ya_miembro',
  });
  response.cookies.set(COOKIE_GRUPO_ACTIVO, resultado.slug, {
    path: '/',
    sameSite: 'lax',
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}
