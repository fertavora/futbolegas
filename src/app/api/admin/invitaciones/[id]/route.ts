import { NextResponse, type NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/authSession';
import { logSupabaseCeroFilas } from '@/lib/supabaseLog';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdmin();
  if (!session.ok) return session.response;

  const { id } = await params;
  if (!UUID.test(id)) {
    return NextResponse.json({ error: 'Invitación no válida' }, { status: 400 });
  }

  const revocada = await session.supabase
    .from('invitaciones')
    .delete()
    .eq('id', id)
    .is('used_at', null)
    .select('id')
    .maybeSingle();

  if (revocada.error) {
    console.error(revocada.error.message);
    return NextResponse.json({ error: 'No se pudo revocar la invitación' }, { status: 500 });
  }
  if (!revocada.data) {
    logSupabaseCeroFilas('invitacion revocar', `no se revocó la invitación ${id}`);
    return NextResponse.json({ error: 'Invitación no encontrada' }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
