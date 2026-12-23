'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { horarioGrupoTexto } from '@/lib/onboarding';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export function UnirmeClient({
  token,
  vista,
  sesion,
  tieneFicha,
}: {
  token: string;
  vista: {
    estado: string;
    nombre?: string;
    escudo_url?: string | null;
    dia_semana?: string | null;
    hora_habitual?: string | null;
  };
  sesion: boolean;
  tieneFicha: boolean;
}) {
  const router = useRouter();
  const grupoCtx = useGrupoOpcional();
  const recargarGrupos = useRef(grupoCtx?.recargar);
  recargarGrupos.current = grupoCtx?.recargar;
  const [error, setError] = useState<string | null>(null);
  const horario = horarioGrupoTexto(vista.dia_semana, vista.hora_habitual);
  const valida = vista.estado === 'valida';

  useEffect(() => {
    if (!sesion || !tieneFicha || !valida) return;
    let activo = true;
    void fetch(`/api/unirme/${token}`, { method: 'POST' })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!activo) return;
        if (response.ok && typeof payload.slug === 'string') {
          await recargarGrupos.current?.();
          if (!activo) return;
          router.replace(`/g/${payload.slug}`);
          return;
        }
        if (payload.codigo === 'sin_ficha') {
          router.replace(`/completar-perfil?next=${encodeURIComponent(`/unirme/${token}`)}`);
          return;
        }
        setError(typeof payload.error === 'string' ? payload.error : 'No se pudo unir al grupo');
      })
      .catch(() => {
        if (activo) setError('No se pudo unir al grupo');
      });
    return () => {
      activo = false;
    };
  }, [router, sesion, tieneFicha, token, valida]);

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4" data-testid="paginaUnirme">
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
                {vista.nombre}
              </h1>
              {horario ? (
                <p data-testid="horarioUnirme" className="text-sm text-muted-foreground">{horario}</p>
              ) : (
                <p data-testid="horarioUnirme" className="text-sm text-muted-foreground">Horario por confirmar</p>
              )}
              {!sesion ? (
                <>
                  <Button asChild className="w-full">
                    <Link href={`/registro?next=${encodeURIComponent(`/unirme/${token}`)}`} data-testid="botonRegistroUnirme">
                      Crear cuenta
                    </Link>
                  </Button>
                  <Button asChild variant="outline" className="w-full">
                    <Link href={`/acceso-jugadores?next=${encodeURIComponent(`/unirme/${token}`)}`} data-testid="botonLoginUnirme">
                      Iniciar sesión
                    </Link>
                  </Button>
                </>
              ) : !tieneFicha ? (
                <Button asChild className="w-full">
                  <Link href={`/completar-perfil?next=${encodeURIComponent(`/unirme/${token}`)}`} data-testid="botonCompletarUnirme">
                    Completar perfil
                  </Link>
                </Button>
              ) : (
                <p data-testid="uniendoUnirme" className="text-sm text-muted-foreground">Uniéndote al grupo…</p>
              )}
            </>
          ) : (
            <>
              <h1 data-testid="tituloUnirme" className="font-poppins text-lg font-semibold">
                {vista.estado === 'archivado' ? 'Este grupo está archivado' : 'Enlace no válido'}
              </h1>
              <Button asChild className="w-full">
                <Link href="/" data-testid="botonIrInicioUnirme">Ir al inicio</Link>
              </Button>
            </>
          )}
          {error ? <p data-testid="unirmeError" className="text-sm text-destructive">{error}</p> : null}
        </CardContent>
      </Card>
    </main>
  );
}
