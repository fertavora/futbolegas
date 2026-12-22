import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/authSession';
import { COOKIE_GRUPO_ACTIVO, slugGrupoValido } from '@/lib/grupo';
import { cargarGrupoPorSlug, rolEnGrupo, usuarioEsSuperAdminDb } from '@/lib/grupoServidor';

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
  const slug = body && typeof body === 'object' ? (body as { slug?: unknown }).slug : null;
  if (!slugGrupoValido(slug)) {
    return NextResponse.json({ error: 'Grupo no válido' }, { status: 400 });
  }

  const grupo = await cargarGrupoPorSlug(session.supabase, slug);
  if (!grupo) {
    return NextResponse.json({ error: 'Grupo no encontrado' }, { status: 404 });
  }
  const superadmin = await usuarioEsSuperAdminDb(session.supabase, session.user);
  const rol = await rolEnGrupo(session.supabase, session.user.id, grupo.id);
  if (!superadmin && !rol) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const response = NextResponse.json({ ok: true, slug });
  response.cookies.set(COOKIE_GRUPO_ACTIVO, slug, {
    path: '/',
    sameSite: 'lax',
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}
