import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabaseAuthServer';
import { credencialesDemo } from '@/lib/demoServidor';
import { hrefGrupo } from '@/lib/grupo';
import { origenPublico } from '@/lib/origenPublico';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const origen = origenPublico(request);
  const credenciales = credencialesDemo();
  if (!credenciales) {
    return new NextResponse('La demo no está disponible.', { status: 404 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: credenciales.email,
    password: credenciales.password,
  });

  if (error || !data.user) {
    const destino = new URL('/acceso-jugadores', origen);
    destino.searchParams.set('estado', 'demo');
    return NextResponse.redirect(destino);
  }

  return NextResponse.redirect(new URL(hrefGrupo(credenciales.slug), origen));
}
