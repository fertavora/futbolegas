'use client';

import { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { CalendarIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { mergeDateAndTime, toLocalISOString } from '@/lib/dateUtils';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { SupabasePartidoResponse } from '@/types/SupabasePartidoResponse';
import dayjs from '@/lib/dayjsConfig';
import { toast } from 'sonner';
import SelectorCampoPartido from '@/components/SelectorCampoPartido';
import FilaCampoPartido from '@/components/FilaCampoPartido';
import { usePuertaAdmin } from '@/hooks/usePuertaAdmin';
import VolverAdministracion from '@/components/VolverAdministracion';

export default function AdminPartido() {
  const autorizado = usePuertaAdmin();
  const [date, setDate] = useState<Date | null>(null);
  const [time, setTime] = useState<string>('21:30');
  const [isOpen, setIsOpen] = useState(false);
  const [guardandoPartido, setGuardandoPartido] = useState(false);
  const [cambiandoFecha, setCambiandoFecha] = useState(false);
  const [confirmandoCancelacion, setConfirmandoCancelacion] = useState(false);
  const [campoId, setCampoId] = useState<number | null>(null);
  const [campoListo, setCampoListo] = useState(false);
  const [loadingRequest, setLoadingRequest] = useState<boolean>(true);
  const [nextGameResponse, setNextGameResponse] = useState<SupabasePartidoResponse | null>(null);

  const getNextGame = useCallback(async () => {
    try {
      const responseNextGame = await fetch('/api/partidos?filter=next', { cache: 'no-store' });
      const responseNextGameJson = await responseNextGame.json();
      if (responseNextGameJson.data?.length > 0) {
        setNextGameResponse(responseNextGameJson);
      } else {
        setNextGameResponse(null);
      }
    } catch (error) {
      console.log(error);
    } finally {
      setLoadingRequest(false);
    }
  }, []);

  useEffect(() => {
    if (!autorizado) return;
    void getNextGame();
  }, [autorizado, getNextGame]);

  const programarPartido = async () => {
    if (!date) return;
    setGuardandoPartido(true);
    try {
      const response = await fetch('/api/partidos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: toLocalISOString(date),
          ...(campoListo ? { campo_id: campoId } : {}),
        }),
      });
      if (response.ok) {
        toast.success('Partido creado correctamente.');
        setDate(null);
        setIsOpen(false);
        await getNextGame();
      } else if (response.status === 409) {
        toast.error('Ya existe un partido en esa fecha y hora.');
      } else {
        toast.error('No se pudo crear el partido.');
      }
    } catch {
      toast.error('No se pudo crear el partido.');
    } finally {
      setGuardandoPartido(false);
    }
  };

  const guardarNuevaFecha = async () => {
    const partidoId = nextGameResponse?.data[0]?.id;
    if (!partidoId || !date) return;
    setGuardandoPartido(true);
    try {
      const response = await fetch('/api/partidos', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: partidoId, date: toLocalISOString(date), campo_id: campoId }),
      });
      if (response.ok) {
        toast.success('Fecha actualizada.');
        setCambiandoFecha(false);
        setDate(null);
        setIsOpen(false);
        await getNextGame();
      } else if (response.status === 409) {
        toast.error('Ya existe un partido en esa fecha y hora.');
      } else {
        toast.error('No se pudo cambiar la fecha.');
      }
    } catch {
      toast.error('No se pudo cambiar la fecha.');
    } finally {
      setGuardandoPartido(false);
    }
  };

  const cancelarPartido = async () => {
    const partidoId = nextGameResponse?.data[0]?.id;
    if (!partidoId) return;
    setGuardandoPartido(true);
    try {
      const response = await fetch(`/api/partidos/${partidoId}`, { method: 'DELETE' });
      if (response.ok) {
        toast.success('Partido cancelado.');
        setNextGameResponse(null);
        setConfirmandoCancelacion(false);
        setCambiandoFecha(false);
      } else {
        toast.error('No se pudo cancelar el partido.');
      }
    } catch {
      toast.error('No se pudo cancelar el partido.');
    } finally {
      setGuardandoPartido(false);
    }
  };

  const fechaElegida = date
    ? format(date, "d 'de' LLLL 'de' yyyy HH:mm 'hrs.'", { locale: es })
    : null;

  const selectorFecha = (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button
          data-testid="datePickerTrigger"
          variant="outline"
          className={cn('w-full justify-center text-center font-normal', !date && 'text-muted-foreground')}
        >
          <CalendarIcon />
          {fechaElegida ?? <span>Seleccionar fecha</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={date ?? undefined}
          onSelect={(dia) => setDate(mergeDateAndTime(dia, time))}
          locale={es}
          initialFocus
        />
        <div className="flex items-center gap-2 border-t p-3">
          <label htmlFor="partidoHora" className="text-sm font-medium">Hora</label>
          <Input
            id="partidoHora"
            data-testid="datePickerTime"
            type="time"
            value={time}
            onChange={(event) => {
              const nuevaHora = event.target.value;
              setTime(nuevaHora);
              if (date) setDate(mergeDateAndTime(date, nuevaHora));
            }}
            className="w-32"
          />
        </div>
      </PopoverContent>
    </Popover>
  );

  return (
    <main
      data-testid="paginaAdminPartido"
      className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4 lg:max-w-xl"
    >
      <VolverAdministracion />
      {!autorizado || loadingRequest ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <section className="rounded-xl border border-border bg-card p-4 shadow-sm">
          <h1 data-testid="titleProximoPartido" className="text-center font-poppins text-base font-bold text-foreground">
            Próximo partido
          </h1>
          {nextGameResponse ? (
            <div className="mt-3 space-y-3">
              <p className="text-center text-xs font-medium text-muted-foreground">
                {nextGameResponse.data[0].temporada?.nombre}
              </p>
              <p className="text-center text-sm font-medium text-foreground" data-testid="proximoPartidoFecha">
                {dayjs.utc(nextGameResponse.data[0].fecha).format('D [d]e MMMM [d]e YYYY')}
              </p>
              <p className="text-center text-sm font-medium text-foreground" data-testid="proximoPartidoHora">
                {dayjs.utc(nextGameResponse.data[0].fecha).format('H:mm')} hrs.
              </p>
              <FilaCampoPartido campo={nextGameResponse.data[0].campo} />
              {cambiandoFecha && (
                <div className="space-y-2">
                  {selectorFecha}
                  <SelectorCampoPartido
                    value={campoId}
                    onChange={setCampoId}
                    testId="admin-editar-campo"
                    preseleccionarDefecto={false}
                  />
                  {date && (
                    <Button data-testid="guardarCambioFecha" className="w-full" disabled={guardandoPartido} onClick={() => void guardarNuevaFecha()}>
                      Guardar fecha
                    </Button>
                  )}
                </div>
              )}
              {!confirmandoCancelacion ? (
                <div className="flex gap-2">
                  <Button
                    data-testid="cambiarFechaPartido"
                    type="button"
                    variant="outline"
                    className="flex-1"
                    onClick={() => {
                      setCambiandoFecha((abierto) => !abierto);
                      setConfirmandoCancelacion(false);
                      const actual = nextGameResponse.data[0]?.campo_id;
                      setCampoId(actual != null ? Number(actual) : null);
                    }}
                  >
                    Cambiar fecha
                  </Button>
                  <Button
                    data-testid="cancelarPartido"
                    type="button"
                    variant="outline"
                    className="flex-1"
                    onClick={() => {
                      setConfirmandoCancelacion(true);
                      setCambiandoFecha(false);
                    }}
                  >
                    Cancelar partido
                  </Button>
                </div>
              ) : (
                <div className="space-y-2 rounded-lg bg-muted/60 p-3">
                  <p className="text-center text-sm text-foreground">¿Cancelar este partido?</p>
                  <Button data-testid="confirmarCancelarPartido" variant="destructive" className="w-full" disabled={guardandoPartido} onClick={() => void cancelarPartido()}>
                    Cancelar partido
                  </Button>
                  <Button type="button" variant="outline" className="w-full" onClick={() => setConfirmandoCancelacion(false)}>
                    Volver
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="mt-3 flex flex-col items-center gap-3">
              <p data-testid="estadoSinPartido" className="text-center text-sm text-muted-foreground">
                No hay ningún partido programado
              </p>
              {selectorFecha}
              <SelectorCampoPartido value={campoId} onChange={setCampoId} onListo={() => setCampoListo(true)} testId="admin-crear-campo" />
              {date ? (
                <Button
                  data-testid="agregarPartido"
                  className="w-full"
                  disabled={guardandoPartido}
                  onClick={() => void programarPartido()}
                >
                  Programar partido
                </Button>
              ) : (
                <p data-testid="hintFechaPartido" className="text-center text-xs text-muted-foreground">
                  Elige una fecha para continuar
                </p>
              )}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
