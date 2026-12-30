'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { campoTieneCoords, urlComoLlegar } from '@/lib/camposGrupo';
import { hrefGrupo } from '@/lib/grupo';
import { useGrupo } from '@/components/GrupoContexto';
import FormularioCampo, { valoresDesdeCampo, type FormularioCampoValores } from '@/components/FormularioCampo';
import MapaCampo from '@/components/MapaCampo';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import dayjs from '@/lib/dayjsConfig';
import type { CampoGrupo } from '@/types/Campo';

type Proximo = { id: number; fecha: string } | null;

export default function CampoDetallePage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = use(params);
  const { adminGrupo, listo } = useGrupo();
  const [campo, setCampo] = useState<CampoGrupo | null>(null);
  const [proximo, setProximo] = useState<Proximo>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [valores, setValores] = useState<FormularioCampoValores | null>(null);
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    const response = await fetch(`/api/campos/${id}`, { cache: 'no-store' });
    if (!response.ok) {
      setError(response.status === 404 ? 'Campo no encontrado' : 'No se pudo cargar el campo');
      setCampo(null);
      setCargando(false);
      return;
    }
    const payload = await response.json() as { data?: CampoGrupo; proximo_partido?: Proximo };
    setCampo(payload.data ?? null);
    setProximo(payload.proximo_partido ?? null);
    if (payload.data) setValores(valoresDesdeCampo(payload.data));
    setCargando(false);
  }, [id]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const guardar = async () => {
    if (!valores) return;
    setGuardando(true);
    try {
      const response = await fetch(`/api/campos/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(valores),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(typeof payload.error === 'string' ? payload.error : 'No se pudo guardar el campo');
        return;
      }
      setEditando(false);
      await cargar();
    } finally {
      setGuardando(false);
    }
  };

  if (!listo || cargando) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4" data-testid="paginaCampo">
        <Skeleton className="h-40 w-full" />
      </main>
    );
  }

  if (!campo) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4" data-testid="paginaCampo">
        <p data-testid="campoError">{error ?? 'Campo no encontrado'}</p>
      </main>
    );
  }

  const llegar = urlComoLlegar(campo);
  const lat = campo.lat;
  const lng = campo.lng;
  const conMapa = campoTieneCoords(campo) && lat != null && lng != null;

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4" data-testid="paginaCampo">
      <h1 data-testid="campoNombre" className="font-poppins text-lg font-semibold">{campo.nombre}</h1>
      {error ? <p data-testid="campoError" className="text-sm text-destructive">{error}</p> : null}

      {conMapa ? (
        <MapaCampo
          lat={lat}
          lng={lng}
          titulo={`Mapa de ${campo.nombre}`}
          altura={200}
          testId="campoMapa"
          iframeTestId="campoMapaIframe"
        />
      ) : (
        <div
          className="flex h-[200px] w-full items-center justify-center rounded-xl border border-dashed border-border bg-muted/40"
          data-testid="campoMapaHueco"
        >
          <p data-testid="campoSinUbicacion" className="text-sm text-muted-foreground">Añade la ubicación</p>
        </div>
      )}

      <Button asChild className="w-full" data-testid="comoLlegarCampo">
        <a href={llegar} target="_blank" rel="noreferrer">Cómo llegar</a>
      </Button>

      {campo.notas?.trim() ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Notas prácticas</CardTitle>
          </CardHeader>
          <CardContent>
            <p data-testid="campoNotas" className="text-sm text-foreground">{campo.notas}</p>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Próximo partido</CardTitle>
        </CardHeader>
        <CardContent>
          {proximo ? (
            <Link
              href={hrefGrupo(slug, `/partidoDetalle/${proximo.id}`)}
              data-testid="campoProximoPartido"
              className="text-sm font-medium text-primary underline-offset-2 hover:underline"
            >
              {dayjs.utc(proximo.fecha).format('D [d]e MMMM [d]e YYYY · H:mm')}
            </Link>
          ) : (
            <p data-testid="campoSinProximoPartido" className="text-sm text-muted-foreground">
              No hay un partido programado en este campo
            </p>
          )}
        </CardContent>
      </Card>

      {adminGrupo ? (
        editando && valores ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Editar campo</CardTitle>
            </CardHeader>
            <CardContent>
              <FormularioCampo
                valores={valores}
                onChange={setValores}
                onSubmit={() => void guardar()}
                enviando={guardando}
                textoEnviar="Guardar campo"
                testIdPrefijo="editarCampo"
              />
              <Button type="button" variant="outline" className="mt-2 w-full" data-testid="cancelarEditarCampo" onClick={() => setEditando(false)}>
                Cancelar
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Button type="button" variant="outline" className="w-full" data-testid="abrirEditarCampo" onClick={() => setEditando(true)}>
            Editar campo
          </Button>
        )
      ) : null}
    </main>
  );
}
