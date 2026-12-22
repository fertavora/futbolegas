'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useSesionCuenta } from '@/components/SesionCuenta';
import {
  STORAGE_GRUPO_ACTIVO,
  destinoInicio,
  hrefGrupo,
  slugDesdeRuta,
  type GrupoResumen,
} from '@/lib/grupo';

type GrupoContextoValor = {
  listo: boolean;
  grupos: GrupoResumen[];
  grupo: GrupoResumen | null;
  superadmin: boolean;
  adminGrupo: boolean;
  recargar: () => Promise<void>;
  elegirGrupo: (slug: string, ruta?: string) => Promise<void>;
};

const GrupoContexto = createContext<GrupoContextoValor | null>(null);

export function useGrupo() {
  const valor = useContext(GrupoContexto);
  if (!valor) {
    throw new Error('useGrupo debe usarse dentro de GrupoProvider');
  }
  return valor;
}

export function useGrupoOpcional() {
  return useContext(GrupoContexto);
}

function leerUltimoSlug(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_GRUPO_ACTIVO);
  } catch {
    return null;
  }
}

function guardarUltimoSlug(slug: string) {
  try {
    window.localStorage.setItem(STORAGE_GRUPO_ACTIVO, slug);
  } catch {
    // El almacenamiento puede estar bloqueado.
  }
}

export default function GrupoProvider({ children }: { children: ReactNode }) {
  const { listo: sesionLista, session } = useSesionCuenta();
  const pathname = usePathname();
  const router = useRouter();
  const [grupos, setGrupos] = useState<GrupoResumen[]>([]);
  const [superadmin, setSuperadmin] = useState(false);
  const [cargado, setCargado] = useState(false);

  const recargar = useCallback(async () => {
    if (!session) {
      setGrupos([]);
      setSuperadmin(false);
      setCargado(true);
      return;
    }
    try {
      const response = await fetch('/api/grupos', { cache: 'no-store' });
      if (!response.ok) {
        setGrupos([]);
        setSuperadmin(false);
        return;
      }
      const payload = await response.json() as { data?: GrupoResumen[]; superadmin?: boolean };
      setGrupos(Array.isArray(payload.data) ? payload.data : []);
      setSuperadmin(payload.superadmin === true);
    } catch {
      setGrupos([]);
    } finally {
      setCargado(true);
    }
  }, [session]);

  useEffect(() => {
    if (!sesionLista) return;
    void recargar();
  }, [sesionLista, recargar]);

  const slugRuta = slugDesdeRuta(pathname);
  const grupo = grupos.find((item) => item.slug === slugRuta)
    ?? grupos.find((item) => item.slug === leerUltimoSlug())
    ?? grupos[0]
    ?? null;

  useEffect(() => {
    if (!slugRuta) return;
    guardarUltimoSlug(slugRuta);
    void fetch('/api/grupos/activo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: slugRuta }),
    });
  }, [slugRuta]);

  const elegirGrupo = useCallback(async (slug: string, ruta = '/') => {
    guardarUltimoSlug(slug);
    await fetch('/api/grupos/activo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug }),
    });
    router.push(hrefGrupo(slug, ruta));
  }, [router]);

  const valor = useMemo<GrupoContextoValor>(() => ({
    listo: sesionLista && cargado,
    grupos,
    grupo: slugRuta ? (grupos.find((item) => item.slug === slugRuta) ?? grupo) : grupo,
    superadmin,
    adminGrupo: superadmin || grupo?.rol === 'admin',
    recargar,
    elegirGrupo,
  }), [sesionLista, cargado, grupos, grupo, slugRuta, superadmin, recargar, elegirGrupo]);

  return <GrupoContexto.Provider value={valor}>{children}</GrupoContexto.Provider>;
}

export function destinoTrasCargarGrupos(grupos: GrupoResumen[]): string {
  return destinoInicio({ grupos, ultimoSlug: typeof window === 'undefined' ? null : leerUltimoSlug() });
}
