'use client';

import InvitacionesEscritorio from '@/components/InvitacionesEscritorio';
import VolverAdministracion from '@/components/VolverAdministracion';
import { Skeleton } from '@/components/ui/skeleton';
import { usePuertaAdmin } from '@/hooks/usePuertaAdmin';

export default function Invitaciones() {
  const autorizado = usePuertaAdmin();

  return (
    <main
      data-testid="paginaInvitaciones"
      aria-label="Invitaciones"
      className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 overflow-y-auto p-4 lg:p-6"
    >
      <VolverAdministracion />
      {autorizado ? <InvitacionesEscritorio /> : <Skeleton className="h-40 w-full" />}
    </main>
  );
}
