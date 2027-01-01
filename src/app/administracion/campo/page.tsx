'use client';

import { useEffect, useState } from 'react';
import MarcoSubpaginaAdmin from '@/components/MarcoSubpaginaAdmin';
import VolverAdministracion from '@/components/VolverAdministracion';
import { useConfiguracionGrupo } from '@/hooks/useConfiguracionGrupo';
import FormularioCampo, { valoresCampoVacios, type FormularioCampoValores } from '@/components/FormularioCampo';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';

const selectClassName = 'flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

export default function AdminCampo() {
  const { listo, cargando, error, setError, datos, cargar, recargar } = useConfiguracionGrupo();
  const [campoDefectoId, setCampoDefectoId] = useState<number | null>(null);
  const [nuevoCampo, setNuevoCampo] = useState<FormularioCampoValores>(valoresCampoVacios);
  const [guardandoCampo, setGuardandoCampo] = useState(false);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!datos) return;
    setCampoDefectoId(datos.grupo.campo_defecto_id != null ? Number(datos.grupo.campo_defecto_id) : null);
  }, [datos]);

  const guardar = async () => {
    setGuardando(true);
    setError(null);
    try {
      const response = await fetch('/api/grupos/configuracion', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seccion: 'campo', campo_defecto_id: campoDefectoId }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        setError(typeof payload.error === 'string' ? payload.error : 'No se pudo guardar el campo habitual');
        return;
      }
      toast.success('Guardado');
      await recargar();
      await cargar();
    } finally {
      setGuardando(false);
    }
  };

  if (!listo || cargando) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4" data-testid="paginaAdminCampo">
        <Skeleton className="h-40 w-full" />
      </main>
    );
  }

  if (!datos) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4" data-testid="paginaAdminCampo">
        <VolverAdministracion />
        <p data-testid="configuracionError" className="text-sm text-destructive">{error ?? 'No se pudo cargar la configuración'}</p>
      </main>
    );
  }

  return (
    <MarcoSubpaginaAdmin
      titulo="Campo habitual"
      tituloTestId="tituloConfigCampo"
      paginaTestId="paginaAdminCampo"
      error={error}
      guardar={{ testId: 'guardarCampoDefecto', disabled: guardando, onClick: () => void guardar() }}
    >
      <div>
        <Label htmlFor="configCampoDefecto">Campo por defecto</Label>
        <select
          id="configCampoDefecto"
          data-testid="configCampoDefecto"
          className={selectClassName}
          value={campoDefectoId ?? ''}
          onChange={(event) => setCampoDefectoId(event.target.value ? Number(event.target.value) : null)}
        >
          <option value="">Sin campo habitual</option>
          {datos.campos.map((campo) => (
            <option key={campo.id} value={campo.id}>{campo.nombre}</option>
          ))}
        </select>
      </div>
      <ul className="space-y-2" data-testid="listaCamposConfig">
        {datos.campos.map((campo) => (
          <li key={campo.id} className="text-sm" data-testid={`campoConfig-${campo.id}`}>
            {campo.nombre}
          </li>
        ))}
      </ul>
      {datos.campos.length === 0 ? (
        <p data-testid="configSinCampos" className="text-sm text-muted-foreground">Todavía no hay campos en este grupo.</p>
      ) : null}
      <FormularioCampo
        valores={nuevoCampo}
        onChange={setNuevoCampo}
        enviando={guardandoCampo}
        textoEnviar="Añadir campo"
        testIdPrefijo="configNuevoCampo"
        onSubmit={() => {
          setGuardandoCampo(true);
          void fetch('/api/campos', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(nuevoCampo),
          }).then(async (response) => {
            const payload = await response.json().catch(() => ({}));
            if (!response.ok) {
              setError(typeof payload.error === 'string' ? payload.error : 'No se pudo crear el campo');
              setGuardandoCampo(false);
              return;
            }
            setNuevoCampo(valoresCampoVacios());
            setGuardandoCampo(false);
            await cargar();
          });
        }}
      />
    </MarcoSubpaginaAdmin>
  );
}
