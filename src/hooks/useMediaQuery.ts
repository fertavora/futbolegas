'use client';

import { useEffect, useState } from 'react';

export function useMediaQuery(query: string): boolean {
  const [coincide, setCoincide] = useState(false);

  useEffect(() => {
    const media = window.matchMedia(query);
    const aplicar = () => setCoincide(media.matches);
    aplicar();
    media.addEventListener('change', aplicar);
    return () => media.removeEventListener('change', aplicar);
  }, [query]);

  return coincide;
}
