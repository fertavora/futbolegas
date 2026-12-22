import { requireUser } from '@/lib/authSession';
import { respuestaErrorSupabase } from '@/lib/supabaseApiError';
import { NextResponse } from 'next/server';

export async function GET() {
  const session = await requireUser();
  if (!session.ok) return session.response;

  const equiposData = await session.supabase
    .from('equipos')
    .select('*');

  if (equiposData.error) {
    return respuestaErrorSupabase('equipos select', equiposData.error);
  }

  return NextResponse.json(equiposData);
}
