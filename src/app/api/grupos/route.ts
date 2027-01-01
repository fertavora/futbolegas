import { createHash, randomBytes } from 'crypto';
import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/authSession';
import { parseAltaGrupo } from '@/lib/crearGrupo';
import { COOKIE_GRUPO_ACTIVO } from '@/lib/grupo';
import { listarGruposDeUsuario, usuarioEsSuperAdminDb } from '@/lib/grupoServidor';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await requireUser();
  if (!session.ok) return session.response;

  const superadmin = await usuarioEsSuperAdminDb(session.supabase, session.user);
  const grupos = await listarGruposDeUsuario(session.supabase, session.user.id, superadmin);
  return NextResponse.json({ data: grupos, superadmin });
}

export async function POST(request: Request) {
  const session = await requireUser();
  if (!session.ok) return session.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }

  const parsed = parseAltaGrupo(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const alta = parsed.value;
  const camiseta1 = alta.camisetas[0];
  const camiseta2 = alta.camisetas[1];

  const rpc = await session.supabase.rpc('crear_grupo_completo', {
    p_nombre: alta.nombre,
    p_slug: alta.slug,
    p_escudo_url: alta.escudo_url,
    p_dia_semana: alta.dia_semana,
    p_hora_habitual: alta.hora_habitual,
    p_cupo_titulares: alta.cupo_titulares,
    p_camiseta1_nombre: camiseta1.nombre,
    p_camiseta1_color: camiseta1.color,
    p_camiseta2_nombre: camiseta2.nombre,
    p_camiseta2_color: camiseta2.color,
    p_token_hash: tokenHash,
    p_token: token,
    p_puntos_victoria: alta.puntos_victoria,
    p_puntos_empate: alta.puntos_empate,
    p_puntos_derrota: alta.puntos_derrota,
  });

  if (rpc.error) {
    console.error(rpc.error.message);
    return NextResponse.json({ error: 'No se pudo crear el grupo' }, { status: 500 });
  }

  const resultado = rpc.data as { ok?: boolean; codigo?: string; slug?: string; id?: number } | null;
  if (!resultado?.ok || !resultado.slug) {
    const codigo = resultado?.codigo;
    if (codigo === 'sin_ficha') {
      return NextResponse.json({ error: 'Completa tu perfil antes de crear un grupo' }, { status: 409 });
    }
    return NextResponse.json({ error: 'No se pudo crear el grupo' }, { status: 400 });
  }

  const response = NextResponse.json({
    ok: true,
    slug: resultado.slug,
    id: resultado.id,
    invitacion: `/unirme/${token}`,
  });
  response.cookies.set(COOKIE_GRUPO_ACTIVO, resultado.slug, {
    path: '/',
    sameSite: 'lax',
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}
