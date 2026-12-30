'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSesionCuenta } from '@/components/SesionCuenta';
import { useHrefGrupo } from '@/hooks/useHrefGrupo';

/** Las pantallas de administración del escritorio solo las abre un admin. */
export function usePuertaAdmin() {
  const router = useRouter();
  const { listo, session, isAdmin } = useSesionCuenta();
  const href = useHrefGrupo();

  useEffect(() => {
    if (!listo) return;
    if (!session) {
      router.replace('/acceso-jugadores');
      return;
    }
    if (!isAdmin) router.replace(href('/mi-perfil'));
  }, [listo, session, isAdmin, router, href]);

  return listo && Boolean(session) && isAdmin;
}
