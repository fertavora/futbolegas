'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabaseAuthClient';
import { esAdmin } from '@/lib/roles';
import { destinoTrasLogin, esPrimerAcceso, faltaPosicionPrincipal, META_YA_ACCEDIO, nextPidePerfil } from '@/lib/destinoLogin';
import { continuarConGoogle } from '@/lib/continuarConGoogle';
import { AccesoDemo } from '@/components/AccesoDemo';
import { AccesoPruebaForm } from '@/components/AccesoPruebaForm';
import { AvisoWebView } from '@/components/AvisoWebView';
import { BotonGoogle } from '@/components/BotonGoogle';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { modoDemoActivo } from '@/lib/demo';

function correoVisible(valor: string | null): string | null {
  if (!valor) return null;
  const texto = valor.trim();
  if (texto.length > 320 || !/^[^\s@]+@[^\s@]+$/.test(texto)) return null;
  return texto;
}

async function faltaPosicionDelJugador(): Promise<boolean> {
  try {
    const response = await fetch('/api/perfil', { cache: 'no-store' });
    if (!response.ok) return true;
    const payload = await response.json();
    return faltaPosicionPrincipal(payload.data?.posicion_principal);
  } catch {
    return true;
  }
}

async function marcarAcceso(supabase: SupabaseClient) {
  const { error } = await supabase.auth.updateUser({ data: { [META_YA_ACCEDIO]: true } });
  if (error) console.error(error.message);
}

async function destinoDe(supabase: SupabaseClient, user: User): Promise<string> {
  const { data: { session } } = await supabase.auth.getSession();
  const next = new URLSearchParams(window.location.search).get('next');
  if (esAdmin(user, session?.access_token)) {
    let sinJugador = true;
    if (nextPidePerfil(next)) {
      try {
        const perfil = await fetch('/api/perfil', { cache: 'no-store' });
        sinJugador = !perfil.ok;
      } catch {
        sinJugador = true;
      }
    }
    return destinoTrasLogin({
      esAdmin: true,
      primerAcceso: false,
      faltaPosicion: false,
      sinJugador,
      next,
    });
  }
  try {
    const perfil = await fetch('/api/perfil', { cache: 'no-store' });
    if (perfil.status === 404) {
      const destino = next && next.startsWith('/') && !next.startsWith('//')
        ? `/completar-perfil?next=${encodeURIComponent(next)}`
        : '/completar-perfil';
      return destino;
    }
  } catch {
    // Si el perfil no responde, se sigue con el destino habitual.
  }
  const primerAcceso = esPrimerAcceso(user);
  const faltaPosicion = await faltaPosicionDelJugador();
  if (primerAcceso) await marcarAcceso(supabase);
  return destinoTrasLogin({ esAdmin: false, primerAcceso, faltaPosicion, next });
}

export function AccesoJugadoresClient({
  accesoPrueba,
  estado,
  email,
  registroCerrado,
}: {
  accesoPrueba: boolean;
  estado: string | null;
  email: string | null;
  registroCerrado: boolean;
}) {
  const [supabase] = useState(() => createClient());
  const router = useRouter();
  const [hydrated, setHydrated] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rechazo = estado === 'sin-vinculo';
  const correo = correoVisible(email);
  const modoDemo = modoDemoActivo();

  useEffect(() => {
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (rechazo) return;
    let active = true;
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!active || !user) return;
      const destino = await destinoDe(supabase, user);
      // destinoDe espera al perfil. Si la pantalla ya se fue, el replace
      // tardío cambia la ruta y cierra el menú que el usuario acaba de abrir.
      if (!active) return;
      router.replace(destino);
    });
    return () => {
      active = false;
    };
  }, [rechazo, router, supabase]);

  const google = async (prompt?: 'select_account') => {
    setError(null);
    setEnviando(true);
    const fallo = await continuarConGoogle(supabase, {
      prompt,
      next: new URLSearchParams(window.location.search).get('next'),
    });
    if (fallo) {
      setError(fallo);
      setEnviando(false);
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4">
      <AvisoWebView />
      <Card>
        <CardContent className="flex flex-col items-center gap-4 pt-6 text-center">
          <Image
            src="/futbolegas-logo.png"
            alt="Futbolegas"
            width={72}
            height={72}
            priority
            data-testid="escudoFutbolegas"
            className="rounded-full"
          />
          {rechazo ? (
            <>
              <h1
                data-testid="tituloRechazo"
                data-hydrated={hydrated ? 'true' : 'false'}
                className="font-poppins text-lg font-semibold text-foreground"
              >
                Tu cuenta de Google no está vinculada
              </h1>
              <p data-testid="textoRechazo" className="text-sm text-muted-foreground">
                {correo ? (
                  <>El correo <strong className="text-foreground">{correo}</strong> no pertenece a ningún jugador registrado todavía. Para entrar por primera vez, pide un enlace de invitación al administrador del equipo</>
                ) : (
                  <>Esta cuenta de Google no pertenece a ningún jugador registrado todavía. Para entrar por primera vez, pide un enlace de invitación al administrador del equipo</>
                )}
              </p>
              {modoDemo ? null : (
                <BotonGoogle
                  testId="botonOtraCuentaGoogle"
                  etiqueta="Probar con otra cuenta de Google"
                  disabled={enviando}
                  onClick={() => void google('select_account')}
                />
              )}
              <Link href="/" data-testid="linkVolverInicio" className="text-sm text-muted-foreground underline">
                Volver al inicio
              </Link>
            </>
          ) : (
            <>
              <div className="space-y-1">
                <h1
                  data-testid="tituloAccesoJugadores"
                  data-hydrated={hydrated ? 'true' : 'false'}
                  className="font-poppins text-lg font-semibold text-foreground"
                >
                  Entrar a Futbolegas
                </h1>
                <p data-testid="subtituloAccesoJugadores" className="text-sm text-muted-foreground">
                  {modoDemo
                    ? 'Entra con la cuenta de administrador de la demo.'
                    : 'Usa tu cuenta de Google para apuntarte a los partidos y gestionar tu perfil'}
                </p>
              </div>
              {modoDemo ? (
                <AccesoDemo />
              ) : (
                <>
                  <BotonGoogle
                    testId="botonContinuarGoogle"
                    etiqueta="Continuar con Google"
                    disabled={enviando}
                    onClick={() => void google()}
                  />
                  <p data-testid="notaInvitacion" className="text-sm text-muted-foreground">
                    {registroCerrado
                      ? '¿Es tu primera vez? Entra con un enlace de invitación.'
                      : '¿Es tu primera vez? Crea una cuenta o entra con un enlace de invitación.'}
                  </p>
                  {registroCerrado ? null : (
                    <Button asChild variant="outline" className="w-full">
                      <Link href="/registro" data-testid="linkRegistro">
                        Crear cuenta
                      </Link>
                    </Button>
                  )}
                </>
              )}
              {estado === 'error' ? (
                <p data-testid="accesoError" className="text-sm text-destructive">
                  No se pudo completar el acceso con Google. Inténtalo de nuevo.
                </p>
              ) : null}
            </>
          )}
          {error ? (
            <p data-testid="accesoError" className="text-sm text-destructive">{error}</p>
          ) : null}
        </CardContent>
      </Card>
      {accesoPrueba && !rechazo && !modoDemo ? <AccesoPruebaForm /> : null}
      <p className="text-center text-sm text-muted-foreground">
        <Link href="/login" data-testid="linkAccesoAdmin" className="underline">
          Acceso administración
        </Link>
      </p>
    </main>
  );
}
