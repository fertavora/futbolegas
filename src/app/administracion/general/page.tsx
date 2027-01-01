'use client';

import { useEffect, useState } from 'react';
import MarcoSubpaginaAdmin from '@/components/MarcoSubpaginaAdmin';
import VolverAdministracion from '@/components/VolverAdministracion';
import { useConfiguracionGrupo } from '@/hooks/useConfiguracionGrupo';
import { DIAS_SEMANA, PRESETS_CUPO, parseCupoTitulares } from '@/lib/crearGrupo';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';

const selectClassName = 'flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

export default function AdminGeneral() {
  const { listo, cargando, error, setError, datos, cargar, recargar } = useConfiguracionGrupo();
  const [nombre, setNombre] = useState('');
  const [escudo, setEscudo] = useState('');
  const [dia, setDia] = useState('');
  const [hora, setHora] = useState('');
  const [cupo, setCupo] = useState(16);
  const [cupoCustom, setCupoCustom] = useState('16');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!datos) return;
    const g = datos.grupo;
    setNombre(g.nombre ?? '');
    setEscudo(g.escudo_url ?? '');
    setDia(g.dia_semana ?? '');
    setHora(g.hora_habitual ? String(g.hora_habitual).slice(0, 5) : '');
    const cupoGrupo = Number(g.cupo_titulares ?? 16);
    setCupo(cupoGrupo);
    setCupoCustom(String(cupoGrupo));
  }, [datos]);

  const guardar = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const cupoGuardar = PRESETS_CUPO.some((item) => item.cupo === cupo)
      ? cupo
      : parseCupoTitulares(Number(cupoCustom));
    if (cupoGuardar == null) {
      setError('El cupo de titulares tiene que ser un número par entre 4 y 22');
      return;
    }
    setGuardando(true);
    try {
      const response = await fetch('/api/grupos/configuracion', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seccion: 'general',
          nombre,
          escudo_url: escudo,
          dia_semana: dia,
          hora_habitual: hora,
          cupo_titulares: cupoGuardar,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(typeof payload.error === 'string' ? payload.error : 'No se pudo guardar');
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
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4" data-testid="paginaAdminGeneral">
        <Skeleton className="h-40 w-full" />
      </main>
    );
  }

  if (!datos) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4" data-testid="paginaAdminGeneral">
        <VolverAdministracion />
        <p data-testid="configuracionError" className="text-sm text-destructive">{error ?? 'No se pudo cargar la configuración'}</p>
      </main>
    );
  }

  return (
    <MarcoSubpaginaAdmin
      titulo="General y horario"
      tituloTestId="tituloConfigGeneral"
      paginaTestId="paginaAdminGeneral"
      error={error}
      guardar={{ testId: 'guardarConfigGeneral', form: 'formConfigGeneral', disabled: guardando }}
    >
      <form id="formConfigGeneral" onSubmit={(event) => void guardar(event)} className="space-y-3" data-testid="formConfigGeneral">
        <div>
          <Label htmlFor="configNombre">Nombre</Label>
          <Input id="configNombre" data-testid="configNombre" value={nombre} onChange={(e) => setNombre(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="configEscudo">Escudo</Label>
          <Input id="configEscudo" data-testid="configEscudo" value={escudo} onChange={(e) => setEscudo(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="configDia">Día habitual</Label>
          <select id="configDia" data-testid="configDia" className={selectClassName} value={dia} onChange={(e) => setDia(e.target.value)}>
            <option value="">Sin indicar</option>
            {DIAS_SEMANA.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </div>
        <div>
          <Label htmlFor="configHora">Hora habitual</Label>
          <Input id="configHora" data-testid="configHora" type="time" value={hora} onChange={(e) => setHora(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="configCupo">Cupo de titulares</Label>
          <select
            id="configCupo"
            data-testid="configCupo"
            className={selectClassName}
            value={PRESETS_CUPO.some((item) => item.cupo === cupo) ? cupo : 'custom'}
            onChange={(e) => {
              if (e.target.value === 'custom') {
                setCupo(-1);
                return;
              }
              setCupo(Number(e.target.value));
            }}
          >
            {PRESETS_CUPO.map((item) => <option key={item.id} value={item.cupo}>{item.etiqueta} ({item.cupo})</option>)}
            <option value="custom">Número par personalizado</option>
          </select>
          {!PRESETS_CUPO.some((item) => item.cupo === cupo) ? (
            <Input
              className="mt-2"
              data-testid="configCupoCustom"
              type="number"
              min={4}
              max={22}
              step={2}
              value={cupoCustom}
              onChange={(e) => setCupoCustom(e.target.value)}
            />
          ) : null}
        </div>
      </form>
    </MarcoSubpaginaAdmin>
  );
}
