'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import FormularioCampo, { valoresCampoVacios, type FormularioCampoValores } from '@/components/FormularioCampo';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import type { CampoGrupo } from '@/types/Campo';

const selectClassName = 'flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

export default function SelectorCampoPartido({
  value,
  onChange,
  testId = 'selectorCampoPartido',
  preseleccionarDefecto = true,
  onListo,
}: {
  value: number | null;
  onChange: (campoId: number | null) => void;
  testId?: string;
  preseleccionarDefecto?: boolean;
  onListo?: () => void;
}) {
  const adminGrupo = useGrupoOpcional()?.adminGrupo ?? false;
  const [campos, setCampos] = useState<CampoGrupo[]>([]);
  const [creando, setCreando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [valores, setValores] = useState<FormularioCampoValores>(valoresCampoVacios);
  const [listo, setListo] = useState(false);

  const cargar = useCallback(async (preseleccionar: boolean) => {
    const response = await fetch('/api/campos', { cache: 'no-store' });
    if (!response.ok) {
      setListo(true);
      return;
    }
    const payload = await response.json() as { data?: CampoGrupo[]; campo_defecto_id?: number | null };
    const lista = Array.isArray(payload.data) ? payload.data : [];
    setCampos(lista);
    if (preseleccionar && preseleccionarDefecto && value == null && payload.campo_defecto_id) {
      const defecto = Number(payload.campo_defecto_id);
      if (lista.some((campo) => campo.id === defecto)) onChange(defecto);
    }
    setListo(true);
    onListo?.();
  }, [onChange, onListo, preseleccionarDefecto, value]);

  useEffect(() => {
    void cargar(true);
    // Solo al montar: la preselección no debe pisar un cambio posterior.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const crear = async () => {
    setGuardando(true);
    try {
      const response = await fetch('/api/campos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(valores),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error(typeof payload.error === 'string' ? payload.error : 'No se pudo crear el campo');
        return;
      }
      const creado = payload.data as CampoGrupo;
      toast.success('Campo creado');
      setCreando(false);
      setValores(valoresCampoVacios());
      await cargar(false);
      if (creado?.id) onChange(Number(creado.id));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="space-y-2" data-testid={`${testId}-bloque`}>
      <Label htmlFor={testId}>Campo</Label>
      <select
        id={testId}
        data-testid={testId}
        className={selectClassName}
        value={value ?? ''}
        disabled={!listo}
        onChange={(event) => {
          const siguiente = event.target.value;
          onChange(siguiente ? Number(siguiente) : null);
        }}
      >
        <option value="">Sin campo</option>
        {campos.map((campo) => (
          <option key={campo.id} value={campo.id}>{campo.nombre}</option>
        ))}
      </select>
      {adminGrupo ? (
        creando ? (
          <div className="rounded-lg border border-border p-3">
            <FormularioCampo
              valores={valores}
              onChange={setValores}
              onSubmit={() => void crear()}
              enviando={guardando}
              textoEnviar="Guardar campo"
              testIdPrefijo="nuevoCampoInline"
            />
            <Button type="button" variant="outline" className="mt-2 w-full" data-testid="cancelarNuevoCampo" onClick={() => setCreando(false)}>
              Cancelar
            </Button>
          </div>
        ) : (
          <Button type="button" variant="outline" className="w-full" data-testid="botonNuevoCampo" onClick={() => setCreando(true)}>
            + Nuevo campo
          </Button>
        )
      ) : null}
    </div>
  );
}
