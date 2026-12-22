import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/authSession';
import { listarGruposDeUsuario, usuarioEsSuperAdminDb } from '@/lib/grupoServidor';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await requireUser();
  if (!session.ok) return session.response;

  const superadmin = await usuarioEsSuperAdminDb(session.supabase, session.user);
  const grupos = await listarGruposDeUsuario(session.supabase, session.user.id, superadmin);
  return NextResponse.json({ data: grupos, superadmin });
}
