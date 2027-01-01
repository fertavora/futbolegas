'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import { useSesionCuenta } from '@/components/SesionCuenta';
import {
  claveAvisoSistemaPuntos,
  textoAvisoSistemaPuntos,
  type SistemaPuntos,
} from '@/lib/sistemaPuntos';

type AvisoPuntos = SistemaPuntos & {
  grupo_id: number;
  puntos_aviso_at: string | null;
  temporada_nombre: string | null;
  miembro_desde: string | null;
};

export default function AvisoSistemaPuntos() {
  const { session, listo } = useSesionCuenta();
  const grupoCtx = useGrupoOpcional();
  const [aviso, setAviso] = useState<AvisoPuntos | null>(null);
  const userId = session?.user.id ?? null;
  const slug = grupoCtx?.grupo?.slug ?? null;

  useEffect(() => {
    if (!listo || !userId || !slug) {
      setAviso(null);
      return;
    }
    let activo = true;
    fetch('/api/grupos/sistema-puntos', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('puntos');
        return response.json() as Promise<AvisoPuntos>;
      })
      .then((payload) => {
        if (!activo) return;
        if (!payload.puntos_aviso_at || !payload.temporada_nombre) {
          setAviso(null);
          return;
        }
        if (payload.miembro_desde && payload.miembro_desde > payload.puntos_aviso_at) {
          setAviso(null);
          return;
        }
        let cerrado: string | null = null;
        try {
          cerrado = window.localStorage.getItem(claveAvisoSistemaPuntos(userId, payload.grupo_id));
        } catch {
          cerrado = null;
        }
        setAviso(cerrado === payload.puntos_aviso_at ? null : payload);
      })
      .catch(() => {
        if (activo) setAviso(null);
      });
    return () => {
      activo = false;
    };
  }, [listo, userId, slug]);

  if (!aviso || !userId || !aviso.temporada_nombre) return null;

  const cerrar = () => {
    try {
      window.localStorage.setItem(
        claveAvisoSistemaPuntos(userId, aviso.grupo_id),
        aviso.puntos_aviso_at ?? '',
      );
    } catch {
      // El almacenamiento puede estar bloqueado.
    }
    setAviso(null);
  };

  return (
    <div
      data-testid="avisoSistemaPuntos"
      className="flex items-start gap-3 rounded-lg border border-border bg-card px-3 py-3"
    >
      <p data-testid="textoAvisoSistemaPuntos" className="min-w-0 flex-1 text-sm text-foreground">
        {textoAvisoSistemaPuntos(aviso, aviso.temporada_nombre)}
      </p>
      <button
        type="button"
        data-testid="avisoSistemaPuntosCerrar"
        aria-label="Cerrar aviso"
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
        onClick={cerrar}
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
