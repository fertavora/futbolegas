import { NextResponse, type NextRequest } from 'next/server';
import { requireSuperadmin } from '@/lib/grupoServidor';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const session = await requireSuperadmin();
  if (!session.ok) return session.response;

  const busqueda = request.nextUrl.searchParams.get('q');
  const { data, error } = await session.supabase.rpc('superadmin_listar_usuarios', {
    p_busqueda: busqueda,
  });
  if (error) {
    return NextResponse.json({ error: 'No se pudieron cargar los usuarios' }, { status: 500 });
  }
  return NextResponse.json({ data: data ?? [] });
}
