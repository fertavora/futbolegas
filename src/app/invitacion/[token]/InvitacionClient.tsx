'use client';

import { useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabaseAuthClient';
import { continuarConGoogle } from '@/lib/continuarConGoogle';
import type { EstadoInvitacion } from '@/lib/invitacion';
import { AccesoPruebaForm } from '@/components/AccesoPruebaForm';
import { AvisoWebView } from '@/components/AvisoWebView';
import { BotonGoogle } from '@/components/BotonGoogle';
import { modoDemoActivo } from '@/lib/demo';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export function InvitacionClient({
  token,
  estado,
  vinculada,
  accesoPrueba,
}: {
  token: string;
  estado: EstadoInvitacion;
  vinculada: { nombre: string } | null;
  accesoPrueba: boolean;
}) {
  const [supabase] = useState(() => createClient());
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const google = async () => {
    setError(null);
    setEnviando(true);
    const fallo = await continuarConGoogle(supabase, { token });
    if (fallo) {
      setError(fallo);
      setEnviando(false);
    }
  };

  const valida = !vinculada && (estado.estado === 'valida_personalizada' || estado.estado === 'valida_generica');

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4">
      <AvisoWebView />
      <Card>
        <CardContent className="flex flex-col items-center gap-4 pt-6 text-center">
          {vinculada ? (
            <>
              <h1 data-testid="tituloInvitacion" className="font-poppins text-lg font-semibold text-foreground">
                Ya tienes tu cuenta vinculada como {vinculada.nombre}
              </h1>
              <p data-testid="textoInvitacion" className="text-sm text-muted-foreground">
                Este enlace no se ha usado. Puedes seguir con tu cuenta.
              </p>
              <Button asChild className="w-full">
                <Link href="/" data-testid="botonIrInicio">Ir al inicio</Link>
              </Button>
            </>
          ) : null}

          {!vinculada && estado.estado === 'valida_personalizada' ? (
            <>
              <h1 data-testid="tituloInvitacion" className="font-poppins text-lg font-semibold text-foreground">
                Te han invitado a Futbolegas
              </h1>
              <p data-testid="fichaInvitacion" className="rounded-lg bg-muted px-3 py-3 text-sm text-foreground">
                Vas a vincular tu cuenta de Google con la ficha de <strong>{estado.jugador.nombre} (dorsal {estado.jugador.dorsal})</strong> para conservar tu historial y estadísticas
              </p>
              {modoDemoActivo() ? (
                <p data-testid="avisoDemoSinRegistro" className="text-sm text-muted-foreground">
                  En modo demo no se pueden crear cuentas nuevas. Entra con la cuenta de administrador de ejemplo.
                </p>
              ) : (
                <BotonGoogle testId="botonContinuarGoogle" etiqueta="Continuar con Google" disabled={enviando} onClick={() => void google()} />
              )}
              <p data-testid="avisoNoEres" className="text-sm text-muted-foreground">
                Si no eres {estado.jugador.nombre}, no continúes y avisa al administrador
              </p>
            </>
          ) : null}

          {!vinculada && estado.estado === 'valida_generica' ? (
            <>
              <h1 data-testid="tituloInvitacion" className="font-poppins text-lg font-semibold text-foreground">
                Te han invitado a unirte a Futbolegas
              </h1>
              <p data-testid="textoInvitacion" className="text-sm text-muted-foreground">
                Inicia sesión con Google para crear tu ficha de jugador y apuntarte a los partidos
              </p>
              {modoDemoActivo() ? (
                <p data-testid="avisoDemoSinRegistro" className="text-sm text-muted-foreground">
                  En modo demo no se pueden crear cuentas nuevas. Entra con la cuenta de administrador de ejemplo.
                </p>
              ) : (
                <BotonGoogle testId="botonContinuarGoogle" etiqueta="Continuar con Google" disabled={enviando} onClick={() => void google()} />
              )}
            </>
          ) : null}

          {!vinculada && estado.estado === 'caducada' ? (
            <>
              <h1 data-testid="tituloInvitacion" className="font-poppins text-lg font-semibold text-foreground">
                Este enlace ha caducado
              </h1>
              <p data-testid="textoInvitacion" className="text-sm text-muted-foreground">
                Pide al administrador del equipo un enlace nuevo.
              </p>
              <Button asChild className="w-full">
                <Link href="/" data-testid="botonIrInicio">Ir al inicio</Link>
              </Button>
            </>
          ) : null}

          {!vinculada && (estado.estado === 'usada' || estado.estado === 'invalida') ? (
            <>
              <h1 data-testid="tituloInvitacion" className="font-poppins text-lg font-semibold text-foreground">
                {estado.estado === 'usada' ? 'Este enlace ya se ha utilizado' : 'Enlace no válido'}
              </h1>
              <p data-testid="textoInvitacion" className="text-sm text-muted-foreground">
                {estado.estado === 'usada'
                  ? 'Si ya vinculaste tu cuenta, entra con Google. Si no, pide otro enlace al administrador.'
                  : 'Revisa que el enlace esté completo o pide otro al administrador del equipo.'}
              </p>
              <Button asChild className="w-full">
                <Link href="/acceso-jugadores" data-testid="botonIrEntrar">Ir a entrar</Link>
              </Button>
              <Button asChild variant="outline" className="w-full">
                <Link href="/" data-testid="botonIrInicio">Ir al inicio</Link>
              </Button>
            </>
          ) : null}

          {error ? (
            <p data-testid="invitacionError" className="text-sm text-destructive">{error}</p>
          ) : null}
        </CardContent>
      </Card>
      {accesoPrueba && valida && !modoDemoActivo() ? <AccesoPruebaForm token={token} /> : null}
    </main>
  );
}
