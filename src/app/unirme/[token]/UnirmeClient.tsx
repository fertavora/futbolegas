'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { horarioGrupoTexto } from '@/lib/onboarding';
import { TEXTO_ENLACE_REVOCADO } from '@/lib/enlaceGrupo';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import { AvisoWebView } from '@/components/AvisoWebView';
import { AccesoPruebaForm } from '@/components/AccesoPruebaForm';
import { modoDemoActivo } from '@/lib/demo';
import { TEXTOS_REGISTRO_CERRADO, URL_DEMO_PUBLICA } from '@/lib/registroCerrado';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export type VistaUnirme = {
  estado: string;
  tipo?: string;
  grupo_id?: number;
  slug?: string;
  nombre?: string;
  escudo_url?: string | null;
  dia_semana?: string | null;
  hora_habitual?: string | null;
  jugador_nombre?: string;
  jugador_dorsal?: number;
};

export function UnirmeClient({
  token,
  vista,
  sesion,
  tieneFicha,
  yaMiembro,
  accesoPrueba,
  registroCerrado,
}: {
  token: string;
  vista: VistaUnirme;
  sesion: boolean;
  tieneFicha: boolean;
  yaMiembro: boolean;
  accesoPrueba: boolean;
  registroCerrado: boolean;
}) {
  const router = useRouter();
  const grupoCtx = useGrupoOpcional();
  const recargarGrupos = useRef(grupoCtx?.recargar);
  recargarGrupos.current = grupoCtx?.recargar;
  const [error, setError] = useState<string | null>(null);
  const [uniendo, setUniendo] = useState(false);
  const horario = horarioGrupoTexto(vista.dia_semana, vista.hora_habitual);
  const valida = vista.estado === 'valida';
  const personal = vista.tipo === 'personal';
  const modoDemo = modoDemoActivo();

  const unirse = async () => {
    setError(null);
    setUniendo(true);
    try {
      const response = await fetch(`/api/unirme/${token}`, { method: 'POST' });
      const payload = await response.json().catch(() => ({})) as { slug?: unknown; error?: unknown; codigo?: unknown };
      if (response.ok && typeof payload.slug === 'string') {
        await recargarGrupos.current?.();
        router.replace(`/g/${payload.slug}`);
        return;
      }
      if (payload.codigo === 'sin_ficha') {
        router.replace(`/completar-perfil?next=${encodeURIComponent(`/unirme/${token}`)}`);
        return;
      }
      setError(typeof payload.error === 'string' ? payload.error : 'No se pudo unir al grupo');
    } catch {
      setError('No se pudo unir al grupo');
    } finally {
      setUniendo(false);
    }
  };

  const tituloInvalido = vista.estado === 'archivado'
    ? 'Este grupo está archivado'
    : vista.estado === 'revocada'
      ? TEXTO_ENLACE_REVOCADO
      : vista.estado === 'caducada'
        ? 'Este enlace ha caducado'
        : vista.estado === 'usada'
          ? 'Este enlace ya se ha utilizado'
          : 'Enlace no válido';

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4" data-testid="paginaUnirme">
      <AvisoWebView />
      <Card>
        <CardContent className="flex flex-col items-center gap-4 pt-6 text-center">
          {valida ? (
            <>
              <Image
                src={vista.escudo_url || '/futbolegas-logo.png'}
                alt=""
                width={72}
                height={72}
                className="rounded-full"
                data-testid="escudoUnirme"
                unoptimized={Boolean(vista.escudo_url && /^https?:\/\//.test(vista.escudo_url))}
              />
              <h1 data-testid="tituloUnirme" className="font-poppins text-lg font-semibold">
                {yaMiembro && vista.nombre ? `Ya estás en ${vista.nombre}` : vista.nombre}
              </h1>
              {personal && vista.jugador_nombre ? (
                <p data-testid="fichaInvitacionUnirme" className="text-sm text-muted-foreground">
                  Esta invitación es para {vista.jugador_nombre} en {vista.nombre}.
                </p>
              ) : null}
              {horario ? (
                <p data-testid="horarioUnirme" className="text-sm text-muted-foreground">{horario}</p>
              ) : (
                <p data-testid="horarioUnirme" className="text-sm text-muted-foreground">Horario por confirmar</p>
              )}
              {yaMiembro && vista.slug ? (
                <Button asChild className="w-full">
                  <Link href={`/g/${vista.slug}`} data-testid="botonIrAlGrupoUnirme">Ir al grupo</Link>
                </Button>
              ) : !sesion ? (
                <>
                  {modoDemo ? (
                    <p data-testid="avisoDemoSinRegistro" className="text-sm text-muted-foreground">
                      En modo demo no se pueden crear cuentas nuevas. Entra con la cuenta de administrador de ejemplo.
                    </p>
                  ) : registroCerrado ? (
                    <p data-testid="avisoRegistroCerradoUnirme" className="text-sm text-muted-foreground">
                      {TEXTOS_REGISTRO_CERRADO.unirmeAntes}
                      <b data-testid="nombreGrupoInvitacionCerrado">{vista.nombre}</b>
                      {TEXTOS_REGISTRO_CERRADO.unirmeDespues}
                    </p>
                  ) : (
                    <Button asChild className="w-full">
                      <Link href={`/acceso-jugadores?next=${encodeURIComponent(`/unirme/${token}`)}`} data-testid="botonRegistroUnirme">
                        Entrar con Google
                      </Link>
                    </Button>
                  )}
                  <Button asChild variant={registroCerrado && !modoDemo ? 'default' : 'outline'} className="w-full">
                    <Link href={`/acceso-jugadores?next=${encodeURIComponent(`/unirme/${token}`)}`} data-testid="botonLoginUnirme">
                      Iniciar sesión
                    </Link>
                  </Button>
                  {registroCerrado && !modoDemo ? (
                    <a
                      href={URL_DEMO_PUBLICA}
                      data-testid="linkDemoUnirme"
                      className="text-sm text-muted-foreground underline"
                    >
                      {TEXTOS_REGISTRO_CERRADO.enlaceDemo}
                    </a>
                  ) : null}
                </>
              ) : !tieneFicha && vista.tipo === 'grupo' ? (
                <Button asChild className="w-full">
                  <Link href={`/completar-perfil?next=${encodeURIComponent(`/unirme/${token}`)}`} data-testid="botonCompletarUnirme">
                    Completar perfil
                  </Link>
                </Button>
              ) : (
                <Button
                  type="button"
                  className="w-full"
                  data-testid="botonUnirmeGrupo"
                  disabled={uniendo}
                  onClick={() => void unirse()}
                >
                  Unirme al grupo
                </Button>
              )}
            </>
          ) : (
            <>
              <h1 data-testid="tituloUnirme" className="font-poppins text-lg font-semibold">
                {tituloInvalido}
              </h1>
              <Button asChild className="w-full">
                <Link href="/" data-testid="botonIrInicioUnirme">Ir al inicio</Link>
              </Button>
            </>
          )}
          {error ? <p data-testid="unirmeError" className="text-sm text-destructive">{error}</p> : null}
        </CardContent>
      </Card>
      {accesoPrueba && valida && !sesion && !modoDemo ? <AccesoPruebaForm token={token} next={`/unirme/${token}`} /> : null}
    </main>
  );
}
