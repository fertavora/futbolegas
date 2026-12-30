'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSesionCuenta } from '@/components/SesionCuenta';

/** Las pantallas de administración del escritorio solo las abre un admin. */
export function usePuertaAdmin() {
  const router = useRouter();
  const { listo, session, isAdmin } = useSesionCuenta();

  useEffect(() => {
    if (!listo) return;
    if (!session) {
      router.replace('/acceso-jugadores');
      return;
    }
    if (!isAdmin) router.replace('/mi-perfil');
  }, [listo, session, isAdmin, router]);

  return listo && Boolean(session) && isAdmin;
}
