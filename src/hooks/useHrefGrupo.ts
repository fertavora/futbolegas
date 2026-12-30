'use client';

import { useCallback } from 'react';
import { usePathname } from 'next/navigation';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import { hrefEnGrupo, slugDesdeRuta } from '@/lib/grupo';

/** Slug de la URL `/g/[slug]`; si aún no está, el del grupo en contexto. */
export function useSlugGrupo(): string | null {
  const pathname = usePathname();
  const slugContexto = useGrupoOpcional()?.grupo?.slug ?? null;
  return slugDesdeRuta(pathname) ?? slugContexto;
}

export function useHrefGrupo() {
  const slug = useSlugGrupo();
  return useCallback((ruta: string) => hrefEnGrupo(slug, ruta), [slug]);
}
