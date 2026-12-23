'use client';

import { EnlaceGrupoAdmin } from '@/components/EnlaceGrupoAdmin';

export default function InvitacionesEscritorio() {
  return (
    <>
      <h1 data-testid="titulo-invitaciones" className="font-poppins text-2xl font-bold text-foreground">
        Invitaciones
      </h1>
      <EnlaceGrupoAdmin />
    </>
  );
}
