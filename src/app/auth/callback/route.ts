import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { accesoPruebaHabilitado } from '@/lib/accesoPrueba';
import { createClient } from '@/lib/supabaseAuthServer';
import { COOKIE_INVITACION, opcionesCookieInvitacion, tokenInvitacionValido } from '@/lib/invitacion';
import { origenPublico } from '@/lib/origenPublico';
import { destinoTrasRegistroCerrado, errorOauthRegistroCerrado } from '@/lib/registroCerrado';
import { resolverVinculo } from '@/lib/resolverVinculo';

export const dynamic = 'force-dynamic';

function limpiarInvitacion(response: NextResponse) {
  response.cookies.set(COOKIE_INVITACION, '', opcionesCookieInvitacion(0));
  return response;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origen = origenPublico(request);
  const code = url.searchParams.get('code');
  const next = url.searchParams.get('next');
  const prueba = url.searchParams.get('prueba') === '1' && accesoPruebaHabilitado();
  const guardado = (await cookies()).get(COOKIE_INVITACION)?.value;
  const token = tokenInvitacionValido(guardado) ? guardado : null;

  const supabase = await createClient();
  let user = null;

  const falloOauth = {
    error: url.searchParams.get('error'),
    error_code: url.searchParams.get('error_code'),
    error_description: url.searchParams.get('error_description'),
  };

  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data.user) {
      const falloIntercambio = error
        ? errorOauthRegistroCerrado({
          error: error.code ?? error.name,
          error_code: error.code,
          error_description: error.message,
        })
        : false;
      if (errorOauthRegistroCerrado(falloOauth) || falloIntercambio) {
        return limpiarInvitacion(NextResponse.redirect(new URL(destinoTrasRegistroCerrado({ token, next }), origen)));
      }
      const destino = new URL('/acceso-jugadores', origen);
      destino.searchParams.set('estado', 'error');
      return limpiarInvitacion(NextResponse.redirect(destino));
    }
    user = data.user;
  } else if (errorOauthRegistroCerrado(falloOauth)) {
    return limpiarInvitacion(NextResponse.redirect(new URL(destinoTrasRegistroCerrado({ token, next }), origen)));
  } else if (prueba) {
    const sesion = await supabase.auth.getUser();
    user = sesion.data.user;
    if (!user) {
      return limpiarInvitacion(NextResponse.redirect(new URL('/acceso-jugadores', origen)));
    }
  } else {
    return limpiarInvitacion(NextResponse.redirect(new URL('/acceso-jugadores', origen)));
  }

  const resultado = await resolverVinculo(supabase, user, token, next);
  if (resultado.accion === 'rechazar') {
    await supabase.auth.signOut();
    const destino = new URL('/acceso-jugadores', origen);
    destino.searchParams.set('estado', 'sin-vinculo');
    if (resultado.email) destino.searchParams.set('email', resultado.email);
    return limpiarInvitacion(NextResponse.redirect(destino));
  }

  return limpiarInvitacion(NextResponse.redirect(new URL(resultado.ruta, origen)));
}
