import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/authSession';
import { respuestaErrorSupabase } from '@/lib/supabaseApiError';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await requireAdmin();
  if (!session.ok) return session.response;

  const ahora = new Date().toISOString();
  const [objeciones, invitaciones] = await Promise.all([
    session.supabase
      .from('objeciones_nivel')
      .select('id', { count: 'exact', head: true })
      .eq('estado', 'pendiente'),
    session.supabase
      .from('invitaciones')
      .select('id', { count: 'exact', head: true })
      .is('used_at', null)
      .gt('expires_at', ahora),
  ]);

  if (objeciones.error) return respuestaErrorSupabase('pendientes objeciones', objeciones.error);
  if (invitaciones.error) return respuestaErrorSupabase('pendientes invitaciones', invitaciones.error);

  return NextResponse.json({
    objeciones: objeciones.count ?? 0,
    invitaciones: invitaciones.count ?? 0,
  });
}
