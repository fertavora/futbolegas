'use client';

import ObjecionesEscritorio from '@/components/ObjecionesEscritorio';
import { Skeleton } from '@/components/ui/skeleton';
import { usePuertaAdmin } from '@/hooks/usePuertaAdmin';

export default function Objeciones() {
  const autorizado = usePuertaAdmin();

  return (
    <main
      data-testid="paginaObjeciones"
      aria-label="Objeciones"
      className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 overflow-y-auto p-4 lg:p-6"
    >
      {autorizado ? <ObjecionesEscritorio /> : <Skeleton className="h-40 w-full" />}
    </main>
  );
}
