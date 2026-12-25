import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabaseAuthServer';
import { origenPublico } from '@/lib/origenPublico';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL('/acceso-jugadores', origenPublico(request)));
}
