'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSesionCuenta } from '@/components/SesionCuenta';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import { useHrefGrupo } from '@/hooks/useHrefGrupo';
import { puedeEditarGrupo } from '@/lib/grupo';

/** Las pantallas de administración solo las abre un admin de este grupo. */
export function usePuertaAdmin() {
  const router = useRouter();
  const { listo, session } = useSesionCuenta();
  const grupoCtx = useGrupoOpcional();
  const href = useHrefGrupo();
  const grupoListo = Boolean(grupoCtx?.listo);
  const autorizado = puedeEditarGrupo(grupoCtx);

  useEffect(() => {
    if (!listo || !grupoListo) return;
    if (!session) {
      router.replace('/acceso-jugadores');
      return;
    }
    if (!autorizado) router.replace(href('/mi-perfil'));
  }, [listo, grupoListo, session, autorizado, router, href]);

  return listo && grupoListo && Boolean(session) && autorizado;
}
