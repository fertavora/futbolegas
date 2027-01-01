'use client';

import { useEffect, useState } from 'react';
import MarcoSubpaginaAdmin from '@/components/MarcoSubpaginaAdmin';
import VolverAdministracion from '@/components/VolverAdministracion';
import { puntosDeGrupo, useConfiguracionGrupo } from '@/hooks/useConfiguracionGrupo';
import { useGrupo } from '@/components/GrupoContexto';
import SelectorSistemaPuntos from '@/components/SelectorSistemaPuntos';
import { PUNTOS_POR_DEFECTO, parseSistemaPuntos, sistemaPuntosCambio, type SistemaPuntos } from '@/lib/sistemaPuntos';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';

export default function AdminPuntos() {
  const { grupo } = useGrupo();
  const { listo, cargando, error, setError, datos } = useConfiguracionGrupo();
  const [puntos, setPuntos] = useState<SistemaPuntos>(PUNTOS_POR_DEFECTO);
  const [puntosGuardados, setPuntosGuardados] = useState<SistemaPuntos>(PUNTOS_POR_DEFECTO);
  const [confirmarPuntos, setConfirmarPuntos] = useState(false);
  const [guardandoPuntos, setGuardandoPuntos] = useState(false);

  useEffect(() => {
    if (!datos) return;
    const siguientes = puntosDeGrupo(datos.grupo);
    setPuntos(siguientes);
    setPuntosGuardados(siguientes);
    setConfirmarPuntos(false);
  }, [datos]);

  const pedirGuardarPuntos = () => {
    setError(null);
    const parsed = parseSistemaPuntos(puntos);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    if (!sistemaPuntosCambio(puntosGuardados, parsed.value)) return;
    setConfirmarPuntos(true);
  };

  const guardarPuntos = async () => {
    if (guardandoPuntos) return;
    setError(null);
    const parsed = parseSistemaPuntos(puntos);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setGuardandoPuntos(true);
    try {
      const response = await fetch('/api/grupos/configuracion', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seccion: 'puntos', ...parsed.value, confirmar: true }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(typeof payload.error === 'string' ? payload.error : 'No se pudo guardar');
        return;
      }
      setPuntosGuardados(parsed.value);
      setConfirmarPuntos(false);
      toast.success('Guardado');
    } catch {
      setError('No se pudo guardar');
    } finally {
      setGuardandoPuntos(false);
    }
  };

  if (!listo || cargando) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4" data-testid="paginaAdminPuntos">
        <Skeleton className="h-40 w-full" />
      </main>
    );
  }

  if (!datos) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4" data-testid="paginaAdminPuntos">
        <VolverAdministracion />
        <p data-testid="configuracionError" className="text-sm text-destructive">{error ?? 'No se pudo cargar la configuración'}</p>
      </main>
    );
  }

  return (
    <MarcoSubpaginaAdmin
      titulo="Sistema de puntos"
      tituloTestId="tituloConfigPuntos"
      paginaTestId="paginaAdminPuntos"
      error={error}
      guardar={confirmarPuntos ? undefined : { testId: 'guardarPuntos', onClick: pedirGuardarPuntos }}
    >
      <SelectorSistemaPuntos valor={puntos} onChange={(siguiente) => {
        setPuntos(siguiente);
        setConfirmarPuntos(false);
      }} />
      {confirmarPuntos ? (
        <div data-testid="confirmarRecalculoPuntos" className="space-y-2 rounded-lg border border-border p-3">
          <p className="text-sm">Al guardar se recalculará la clasificación de la temporada activa de {grupo?.nombre ?? 'este grupo'}.</p>
          <Button type="button" className="w-full" data-testid="botonConfirmarRecalculo" disabled={guardandoPuntos} onClick={() => void guardarPuntos()}>
            Confirmar y recalcular
          </Button>
        </div>
      ) : null}
    </MarcoSubpaginaAdmin>
  );
}
