import { NextResponse } from 'next/server';
import { accesoPruebaHabilitado } from '@/lib/accesoPrueba';
import { createClient } from '@/lib/supabaseAuthServer';
import { COOKIE_INVITACION, tokenInvitacionValido } from '@/lib/invitacion';
import { resolverVinculo } from '@/lib/resolverVinculo';
import { cookies } from 'next/headers';
import { mensajeErrorAuth } from '@/lib/mensajeErrorAuth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!accesoPruebaHabilitado()) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }

  const record = body && typeof body === 'object'
    ? body as { email?: unknown; password?: unknown; token?: unknown; soloSesion?: unknown; next?: unknown }
    : {};
  const email = typeof record.email === 'string' ? record.email.trim() : '';
  const password = typeof record.password === 'string' ? record.password : '';
  if (!email || !password) {
    return NextResponse.json({ error: 'Credenciales no válidas' }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    return NextResponse.json({ error: mensajeErrorAuth(error ?? 'Invalid login credentials') }, { status: 401 });
  }
  const user = data.user;

  if (record.soloSesion === true) {
    return NextResponse.json({ ok: true });
  }

  const guardadas = await cookies();
  const tokenCuerpo = tokenInvitacionValido(record.token) ? record.token : null;
  const tokenCookie = tokenInvitacionValido(guardadas.get(COOKIE_INVITACION)?.value)
    ? guardadas.get(COOKIE_INVITACION)?.value ?? null
    : null;
  const token = tokenCuerpo ?? tokenCookie;
  const next = typeof record.next === 'string' ? record.next : null;

  const url = new URL(request.url);
  const resultado = await resolverVinculo(supabase, user, token, next);

  if (resultado.accion === 'rechazar') {
    await supabase.auth.signOut();
    const destino = new URL('/acceso-jugadores', url.origin);
    destino.searchParams.set('estado', 'sin-vinculo');
    if (resultado.email) destino.searchParams.set('email', resultado.email);
    const response = NextResponse.json({ redirect: `${destino.pathname}${destino.search}` });
    response.cookies.set(COOKIE_INVITACION, '', { ...opcionesVacias(), maxAge: 0 });
    return response;
  }

  const response = NextResponse.json({ redirect: resultado.ruta });
  response.cookies.set(COOKIE_INVITACION, '', { ...opcionesVacias(), maxAge: 0 });
  return response;
}

function opcionesVacias() {
  return {
    httpOnly: true as const,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
  };
}
