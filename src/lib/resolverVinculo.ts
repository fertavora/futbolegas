import type { User } from '@supabase/supabase-js';
import { destinoTrasLogin, esPrimerAcceso, faltaPosicionPrincipal, META_YA_ACCEDIO } from '@/lib/destinoLogin';
import { usuarioEsSuperAdmin, type SessionOk } from '@/lib/authSession';
import { decisionSinFicha, rutaCompletarPerfilAlta } from '@/lib/accesoCuenta';
import { registroCerrado } from '@/lib/registroCerrado';

type Cliente = SessionOk['supabase'];

export type ResultadoVinculo =
  | { accion: 'redirigir'; ruta: string }
  | { accion: 'rechazar'; email: string };

async function marcarAcceso(supabase: Cliente) {
  const { error } = await supabase.auth.updateUser({ data: { [META_YA_ACCEDIO]: true } });
  if (error) console.error(error.message);
}

async function destinoJugador(
  supabase: Cliente,
  user: User,
  posicion: unknown,
  next: string | null,
): Promise<string> {
  const primerAcceso = esPrimerAcceso(user);
  if (primerAcceso) await marcarAcceso(supabase);
  return destinoTrasLogin({
    esAdmin: false,
    primerAcceso,
    faltaPosicion: faltaPosicionPrincipal(posicion),
    sinJugador: false,
    next,
  });
}

async function fichaPropia(supabase: Cliente, userId: string) {
  return supabase
    .from('jugadores')
    .select('id, posicion_principal')
    .eq('user_id', userId)
    .maybeSingle();
}

/**
 * Decide a dónde va una sesión ya abierta.
 * Admin o ficha ya vinculada: no toca la invitación.
 * Sin ficha y con token válido: la consume y vincula o crea la ficha.
 * Sin ficha y sin token: registro abierto, completa el perfil y crea grupo.
 * Sin ficha y registro cerrado: rechaza.
 */
export async function resolverVinculo(
  supabase: Cliente,
  user: User,
  token: string | null,
  next: string | null,
): Promise<ResultadoVinculo> {
  const [superAdmin, propio] = await Promise.all([
    usuarioEsSuperAdmin(supabase, user),
    fichaPropia(supabase, user.id),
  ]);
  if (propio.error) {
    console.error(propio.error.message);
  }

  if (superAdmin && !propio.data) {
    return {
      accion: 'redirigir',
      ruta: destinoTrasLogin({
        esAdmin: true,
        primerAcceso: false,
        faltaPosicion: false,
        sinJugador: true,
        next,
      }),
    };
  }

  const destinoUnirme = next && next.startsWith('/unirme/')
    ? next
    : token
      ? `/unirme/${token}`
      : null;

  if (propio.data) {
    if (destinoUnirme) {
      return { accion: 'redirigir', ruta: destinoUnirme };
    }
    return { accion: 'redirigir', ruta: await destinoJugador(supabase, user, propio.data.posicion_principal, next) };
  }

  if (decisionSinFicha(registroCerrado()) === 'rechazar') {
    return { accion: 'rechazar', email: user.email ?? '' };
  }

  if (destinoUnirme) {
    return { accion: 'redirigir', ruta: destinoUnirme };
  }

  return {
    accion: 'redirigir',
    ruta: rutaCompletarPerfilAlta(next),
  };
}
