'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useGrupo } from '@/components/GrupoContexto';
import { useHrefGrupo } from '@/hooks/useHrefGrupo';
import { PUNTOS_POR_DEFECTO, type SistemaPuntos } from '@/lib/sistemaPuntos';
import { esSinColores, type CamisetaGrupo } from '@/lib/camisetasGrupo';
import type { CampoGrupo } from '@/types/Campo';

export type MiembroGrupoConfig = {
  jugador_id: number;
  rol: string;
  jugadores: { id: number; nombre: string } | { id: number; nombre: string }[];
};

export type TemporadaConfig = {
  id: number;
  nombre: string;
  fecha_inicio?: string;
  fecha_fin: string | null;
};

export type ConfiguracionGrupoDatos = {
  grupo: {
    id: number;
    slug: string;
    nombre: string;
    escudo_url: string | null;
    dia_semana: string | null;
    hora_habitual: string | null;
    cupo_titulares: number;
    puntos_victoria: number;
    puntos_empate: number;
    puntos_derrota: number;
    campo_defecto_id: number | null;
  };
  camisetas: CamisetaGrupo[];
  miembros: MiembroGrupoConfig[];
  temporadas: TemporadaConfig[];
  campos: CampoGrupo[];
};

export function nombreMiembroConfig(fila: MiembroGrupoConfig): string {
  const jugador = Array.isArray(fila.jugadores) ? fila.jugadores[0] : fila.jugadores;
  return jugador?.nombre ?? `Jugador ${fila.jugador_id}`;
}

export function useConfiguracionGrupo() {
  const router = useRouter();
  const href = useHrefGrupo();
  const { adminGrupo, listo, recargar } = useGrupo();
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [datos, setDatos] = useState<ConfiguracionGrupoDatos | null>(null);

  const cargar = useCallback(async () => {
    try {
      const response = await fetch('/api/grupos/configuracion', { cache: 'no-store' });
      if (response.status === 403) {
        router.replace(href('/mi-perfil'));
        return;
      }
      if (!response.ok) {
        setError('No se pudo cargar la configuración');
        setCargando(false);
        return;
      }
      const payload = await response.json() as ConfiguracionGrupoDatos;
      setDatos({
        grupo: payload.grupo,
        camisetas: Array.isArray(payload.camisetas) ? payload.camisetas : [],
        miembros: Array.isArray(payload.miembros) ? payload.miembros : [],
        temporadas: Array.isArray(payload.temporadas) ? payload.temporadas : [],
        campos: Array.isArray(payload.campos) ? payload.campos : [],
      });
      setError(null);
      setCargando(false);
    } catch {
      setError('No se pudo cargar la configuración');
      setCargando(false);
    }
  }, [router, href]);

  useEffect(() => {
    if (!listo) return;
    if (!adminGrupo) {
      router.replace(href('/mi-perfil'));
      return;
    }
    void cargar();
  }, [adminGrupo, cargar, listo, router, href]);

  return {
    listo,
    adminGrupo,
    cargando,
    error,
    setError,
    datos,
    cargar,
    recargar,
    sinColores: datos ? esSinColores(datos.camisetas) : false,
  };
}

export function puntosDeGrupo(grupo: ConfiguracionGrupoDatos['grupo']): SistemaPuntos {
  return {
    puntos_victoria: Number(grupo.puntos_victoria ?? PUNTOS_POR_DEFECTO.puntos_victoria),
    puntos_empate: Number(grupo.puntos_empate ?? PUNTOS_POR_DEFECTO.puntos_empate),
    puntos_derrota: Number(grupo.puntos_derrota ?? PUNTOS_POR_DEFECTO.puntos_derrota),
  };
}
