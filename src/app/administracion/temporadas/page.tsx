'use client';

import TemporadasAdmin from '@/components/TemporadasAdmin';
import { Skeleton } from '@/components/ui/skeleton';
import { usePuertaAdmin } from '@/hooks/usePuertaAdmin';

export default function Temporadas() {
  const autorizado = usePuertaAdmin();

  return (
    <main
      data-testid="paginaTemporadas"
      aria-label="Temporadas"
      className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 overflow-y-auto p-4 lg:p-6"
    >
      {autorizado ? <TemporadasAdmin /> : <Skeleton className="h-40 w-full" />}
    </main>
  );
}
