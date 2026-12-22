import type { User } from '@supabase/supabase-js';
import { destinoTrasLogin, esPrimerAcceso, faltaPosicionPrincipal, META_YA_ACCEDIO } from '@/lib/destinoLogin';
import { leerConsumoInvitacion } from '@/lib/invitacion';
import { usuarioEsSuperAdmin, type SessionOk } from '@/lib/authSession';
import { destinoTrasFicha } from '@/lib/onboarding';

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
 * Sin ficha y sin token: registro abierto, completa el perfil.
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

  if (propio.data) {
    if (next && next.startsWith('/unirme/')) {
      return { accion: 'redirigir', ruta: next };
    }
    return { accion: 'redirigir', ruta: await destinoJugador(supabase, user, propio.data.posicion_principal, next) };
  }

  if (token) {
    const { data, error } = await supabase.rpc('consumir_invitacion', { p_token: token });
    if (error) {
      console.error(error.message);
    }
    const consumo = leerConsumoInvitacion(data);
    if (consumo?.ok && consumo.codigo === 'generica') {
      await marcarAcceso(supabase);
      return { accion: 'redirigir', ruta: '/mi-perfil' };
    }
    if (consumo?.ok) {
      const fresco = await fichaPropia(supabase, user.id);
      return {
        accion: 'redirigir',
        ruta: await destinoJugador(supabase, user, fresco.data?.posicion_principal, next),
      };
    }

    const despues = await fichaPropia(supabase, user.id);
    if (despues.data) {
      return {
        accion: 'redirigir',
        ruta: await destinoJugador(supabase, user, despues.data.posicion_principal, next),
      };
    }
  }

  const unirme = next && next.startsWith('/unirme/') ? next.slice('/unirme/'.length) : null;
  return {
    accion: 'redirigir',
    ruta: `/completar-perfil?next=${encodeURIComponent(destinoTrasFicha({ next, unirme }))}`,
  };
}
