import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/authSession';
import { respuestaErrorSupabase } from '@/lib/supabaseApiError';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await requireUser();
  if (!session.ok) return session.response;

  const fila = await session.supabase
    .from('preferencias_aviso')
    .select('aviso_comentarios')
    .eq('user_id', session.user.id)
    .maybeSingle();
  if (fila.error) return respuestaErrorSupabase('preferencias aviso select', fila.error);

  return NextResponse.json({
    data: { aviso_comentarios: fila.data?.aviso_comentarios !== false },
  });
}

export async function PATCH(request: NextRequest) {
  const session = await requireUser();
  if (!session.ok) return session.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }
  const aviso = body && typeof body === 'object' ? (body as { aviso_comentarios?: unknown }).aviso_comentarios : null;
  if (typeof aviso !== 'boolean') {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }

  const guardado = await session.supabase
    .from('preferencias_aviso')
    .upsert({ user_id: session.user.id, aviso_comentarios: aviso }, { onConflict: 'user_id' })
    .select('aviso_comentarios')
    .maybeSingle();
  if (guardado.error) return respuestaErrorSupabase('preferencias aviso upsert', guardado.error);

  return NextResponse.json({
    data: { aviso_comentarios: guardado.data?.aviso_comentarios !== false },
  });
}
