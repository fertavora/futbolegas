'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import TemporadasAdmin from '@/components/TemporadasAdmin';
import VolverAdministracion from '@/components/VolverAdministracion';
import { Skeleton } from '@/components/ui/skeleton';
import { useSesionCuenta } from '@/components/SesionCuenta';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import { puedeEditarGrupo } from '@/lib/grupo';

export default function Temporadas() {
  const router = useRouter();
  const { listo, session } = useSesionCuenta();
  const grupoCtx = useGrupoOpcional();
  const grupoListo = Boolean(grupoCtx?.listo);
  const puedeEditar = puedeEditarGrupo(grupoCtx);

  useEffect(() => {
    if (!listo) return;
    if (!session) router.replace('/acceso-jugadores');
  }, [listo, session, router]);

  const listoParaVer = listo && grupoListo && Boolean(session);

  return (
    <main
      data-testid="paginaTemporadas"
      aria-label="Temporadas"
      className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 overflow-y-auto p-4 lg:p-6"
    >
      {puedeEditar ? <VolverAdministracion /> : null}
      {listoParaVer ? <TemporadasAdmin puedeEditar={puedeEditar} /> : <Skeleton className="h-40 w-full" />}
    </main>
  );
}
