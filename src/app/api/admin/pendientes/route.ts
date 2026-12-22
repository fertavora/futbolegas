import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminGrupo } from '@/lib/grupoServidor';
import { respuestaErrorSupabase } from '@/lib/supabaseApiError';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const session = await requireAdminGrupo(request);
  if (!session.ok) return session.response;

  const ahora = new Date().toISOString();
  const [objeciones, invitaciones] = await Promise.all([
    session.supabase
      .from('objeciones_nivel')
      .select('id', { count: 'exact', head: true })
      .eq('estado', 'pendiente')
      .eq('grupo_id', session.grupo.id),
    session.supabase
      .from('invitaciones')
      .select('id', { count: 'exact', head: true })
      .eq('grupo_id', session.grupo.id)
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
