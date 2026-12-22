'use client';

import { useEffect, useState } from 'react';

/** Coincide con el corte `lg` de Tailwind: solo el ancho, no el tipo de puntero. */
export function useAnchoLg() {
  const [activo, setActivo] = useState(false);

  useEffect(() => {
    const consulta = window.matchMedia('(min-width: 1024px)');
    const aplicar = () => setActivo(consulta.matches);
    aplicar();
    consulta.addEventListener('change', aplicar);
    return () => consulta.removeEventListener('change', aplicar);
  }, []);

  return activo;
}
