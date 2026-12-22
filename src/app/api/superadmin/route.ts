import { NextResponse } from 'next/server';
import { requireSuperadmin } from '@/lib/grupoServidor';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await requireSuperadmin();
  if (!session.ok) return session.response;

  const [metricas, grupos] = await Promise.all([
    session.supabase.rpc('superadmin_metricas'),
    session.supabase.rpc('superadmin_listar_grupos'),
  ]);
  if (metricas.error) {
    return NextResponse.json({ error: 'No se pudieron cargar las métricas' }, { status: 500 });
  }
  if (grupos.error) {
    return NextResponse.json({ error: 'No se pudieron cargar los grupos' }, { status: 500 });
  }
  return NextResponse.json({ metricas: metricas.data, grupos: grupos.data ?? [] });
}
