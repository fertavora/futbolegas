import supabase from '@/lib/supabaseDBClient';
import { respuestaErrorSupabase } from '@/lib/supabaseApiError';
import { NextResponse } from 'next/server';

export async function GET() {
  const equiposData = await supabase
    .from('equipos')
    .select('*');

  if (equiposData.error) {
    return respuestaErrorSupabase('equipos select', equiposData.error);
  }

  return NextResponse.json(equiposData);
}