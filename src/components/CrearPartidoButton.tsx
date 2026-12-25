'use client';

import { useEffect, useState } from 'react';
import { es } from 'date-fns/locale';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { mergeDateAndTime, toLocalISOString } from '@/lib/dateUtils';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import { horaParaInput, proximaFechaHabitual } from '@/lib/crearGrupo';
import SelectorCampoPartido from '@/components/SelectorCampoPartido';

export default function CrearPartidoButton({ onCreado }: { onCreado: () => void }) {
  const grupo = useGrupoOpcional()?.grupo ?? null;
  const horaHabitual = horaParaInput(grupo?.hora_habitual);
  const diaHabitual = grupo?.dia_semana ?? null;
  const [abierto, setAbierto] = useState(false);
  const [fecha, setFecha] = useState<Date | null>(null);
  const [hora, setHora] = useState(horaHabitual);
  const [guardando, setGuardando] = useState(false);
  const [campoId, setCampoId] = useState<number | null>(null);
  const [campoListo, setCampoListo] = useState(false);

  useEffect(() => {
    setHora(horaHabitual);
  }, [horaHabitual]);

  useEffect(() => {
    if (!abierto || fecha) return;
    const proxima = proximaFechaHabitual(diaHabitual);
    if (proxima) setFecha(mergeDateAndTime(proxima, horaHabitual));
  }, [abierto, diaHabitual, fecha, horaHabitual]);

  const programar = async () => {
    if (!fecha) return;
    setGuardando(true);
    try {
      const response = await fetch('/api/partidos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: toLocalISOString(fecha),
          ...(campoListo ? { campo_id: campoId } : {}),
        }),
      });
      if (response.ok) {
        toast.success('Partido creado correctamente.');
        setFecha(null);
        setAbierto(false);
        onCreado();
      } else if (response.status === 409) {
        toast.error('Ya existe un partido en esa fecha y hora.');
      } else {
        toast.error('No se pudo crear el partido.');
      }
    } catch {
      toast.error('No se pudo crear el partido.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Popover open={abierto} onOpenChange={setAbierto}>
      <PopoverTrigger asChild>
        <Button type="button" data-testid="crear-partido-resumen" className="mt-3 min-h-11 w-full">
          Crear partido
        </Button>
      </PopoverTrigger>
      <PopoverContent data-testid="crear-partido-panel" className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={fecha ?? undefined}
          onSelect={(dia) => setFecha(mergeDateAndTime(dia, hora))}
          locale={es}
          initialFocus
        />
        <div className="flex items-center gap-2 border-t p-3">
          <label htmlFor="crearPartidoHora" className="text-sm font-medium">Hora</label>
          <Input
            id="crearPartidoHora"
            data-testid="crear-partido-hora"
            type="time"
            value={hora}
            onChange={(event) => {
              const nuevaHora = event.target.value;
              setHora(nuevaHora);
              if (fecha) setFecha(mergeDateAndTime(fecha, nuevaHora));
            }}
            className="w-32"
          />
        </div>
        <div className="space-y-3 px-3 pb-3">
          <SelectorCampoPartido value={campoId} onChange={setCampoId} onListo={() => setCampoListo(true)} testId="crear-partido-campo" />
          <Button
            type="button"
            data-testid="programar-partido-resumen"
            className="w-full"
            disabled={!fecha || guardando}
            onClick={() => void programar()}
          >
            Programar partido
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
