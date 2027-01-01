'use client';

import { useEffect, useState } from 'react';
import MarcoSubpaginaAdmin from '@/components/MarcoSubpaginaAdmin';
import VolverAdministracion from '@/components/VolverAdministracion';
import { useConfiguracionGrupo } from '@/hooks/useConfiguracionGrupo';
import CamisetaEquipo from '@/components/CamisetaEquipo';
import { ControlModoCamisetas } from '@/components/ControlModoCamisetas';
import {
  CAMISETAS_SIN_COLORES,
  PALETA_CAMISETAS,
  esSinColores,
  type CamisetaGrupo,
} from '@/lib/camisetasGrupo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';

export default function AdminCamisetas() {
  const { listo, cargando, error, setError, datos, cargar } = useConfiguracionGrupo();
  const [camisetas, setCamisetas] = useState<CamisetaGrupo[]>([]);
  const [nuevaCamiseta, setNuevaCamiseta] = useState('Nueva');
  const [modoColores, setModoColores] = useState<'con' | 'sin'>('con');
  const [camisetasPrevias, setCamisetasPrevias] = useState<CamisetaGrupo[] | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!datos) return;
    setCamisetas(datos.camisetas);
    setModoColores(esSinColores(datos.camisetas) ? 'sin' : 'con');
    setCamisetasPrevias(null);
  }, [datos]);

  const guardarCamiseta = async (camiseta: CamisetaGrupo) => {
    const response = await fetch('/api/camisetas', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: camiseta.id, nombre: camiseta.nombre, color: camiseta.color }),
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      setError(typeof payload.error === 'string' ? payload.error : 'No se pudo guardar la camiseta');
      return false;
    }
    return true;
  };

  const cambiarModoCamisetas = async (siguiente: 'con' | 'sin') => {
    if (siguiente === modoColores) return;
    setError(null);
    if (siguiente === 'sin') {
      setCamisetasPrevias(camisetas);
      const siguientes = camisetas.map((fila, indice) => (
        indice < 2
          ? { ...fila, nombre: CAMISETAS_SIN_COLORES[indice].nombre, color: CAMISETAS_SIN_COLORES[indice].color }
          : fila
      ));
      setCamisetas(siguientes);
      setModoColores('sin');
      for (const camiseta of siguientes.slice(0, 2)) {
        const ok = await guardarCamiseta(camiseta);
        if (!ok) return;
      }
      return;
    }
    const restaurar = camisetasPrevias ?? camisetas;
    setCamisetas(restaurar);
    setCamisetasPrevias(null);
    setModoColores('con');
    if (camisetasPrevias) {
      for (const camiseta of camisetasPrevias.slice(0, 2)) {
        const ok = await guardarCamiseta(camiseta);
        if (!ok) return;
      }
    }
  };

  const guardarTodas = async () => {
    setGuardando(true);
    setError(null);
    try {
      for (const camiseta of camisetas) {
        const ok = await guardarCamiseta(camiseta);
        if (!ok) return;
      }
      toast.success('Guardado');
      await cargar();
    } finally {
      setGuardando(false);
    }
  };

  if (!listo || cargando) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4" data-testid="paginaAdminCamisetas">
        <Skeleton className="h-40 w-full" />
      </main>
    );
  }

  if (!datos) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4" data-testid="paginaAdminCamisetas">
        <VolverAdministracion />
        <p data-testid="configuracionError" className="text-sm text-destructive">{error ?? 'No se pudo cargar la configuración'}</p>
      </main>
    );
  }

  return (
    <MarcoSubpaginaAdmin
      titulo="Camisetas"
      tituloTestId="tituloConfigCamisetas"
      paginaTestId="paginaAdminCamisetas"
      error={error}
      guardar={{ testId: 'guardarCamisetas', disabled: guardando, onClick: () => void guardarTodas() }}
    >
      <ControlModoCamisetas modo={modoColores} onChange={(siguiente) => void cambiarModoCamisetas(siguiente)} />
      {modoColores === 'sin' ? (
        <p data-testid="notaSinColoresConfig" className="text-sm text-muted-foreground">
          Sin colores se usan negro y blanco.
        </p>
      ) : null}
      {camisetas.map((camiseta, indice) => (
        <div key={camiseta.id} className="space-y-2 rounded-lg border border-border p-3" data-testid={`camisetaGrupo-${camiseta.id}`}>
          <div className="flex items-center gap-3">
            <CamisetaEquipo nombre={camiseta.nombre} color={camiseta.color} camiseta={modoColores === 'sin' ? null : camiseta.camiseta} size={36} />
            <Input
              data-testid={`camisetaNombre-${camiseta.id}`}
              value={camiseta.nombre}
              onChange={(event) => {
                const nombreNuevo = event.target.value;
                setCamisetas((actual) => actual.map((fila, i) => i === indice ? { ...fila, nombre: nombreNuevo } : fila));
              }}
            />
          </div>
          {modoColores === 'con' ? (
            <>
              <div className="flex flex-wrap gap-2">
                {PALETA_CAMISETAS.map((color) => (
                  <button
                    key={color.color}
                    type="button"
                    data-testid={`paleta-${camiseta.id}-${color.nombre}`}
                    aria-label={color.nombre}
                    className="size-7 rounded-full border border-border"
                    style={{ backgroundColor: color.color }}
                    onClick={() => {
                      setCamisetas((actual) => actual.map((fila, i) => i === indice ? { ...fila, color: color.color } : fila));
                    }}
                  />
                ))}
              </div>
              <Input
                data-testid={`camisetaHex-${camiseta.id}`}
                value={camiseta.color}
                onChange={(event) => {
                  const color = event.target.value;
                  setCamisetas((actual) => actual.map((fila, i) => i === indice ? { ...fila, color } : fila));
                }}
              />
            </>
          ) : null}
        </div>
      ))}
      <div className="flex gap-2">
        <Input data-testid="nuevaCamisetaNombre" value={nuevaCamiseta} onChange={(e) => setNuevaCamiseta(e.target.value)} />
        <Button
          type="button"
          data-testid="anadirCamiseta"
          onClick={() => {
            void fetch('/api/camisetas', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ nombre: nuevaCamiseta, color: '#2563EB' }),
            }).then(() => cargar());
          }}
        >
          Añadir
        </Button>
      </div>
    </MarcoSubpaginaAdmin>
  );
}
