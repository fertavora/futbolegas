'use client';
import { SupabaseJugadorResponse } from '@/types/SupabaseJugadorResponse';
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Skeleton } from "@/components/ui/skeleton";
import SelectorEstadoInscripcion from '@/components/SelectorEstadoInscripcion';
import {
  cupoTitularesLleno,
  estadoInicialAlta,
  notaCupoTitulares,
  puedeConfirmarAlta,
  textoBotonAlta,
  textoToastAlta,
  toastCupoTitulares,
} from '@/lib/altaJugadorPartido';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import { cupoTitularesDeGrupo } from '@/lib/cupoTitulares';
import type { EstadoInscripcion } from '@/lib/inscripcionPartido';

type ErrorResponse = {
  error?: {
    code?: string;
  } | string;
  code?: string;
}

export default function DialogAgregarJugadorPartido({
  onClose,
  partidoId,
  jugadoresConvocadosIds,
  titulares,
  onSuccess
}: {
  onClose: () => void;
  partidoId: number | undefined;
  jugadoresConvocadosIds: number[];
  titulares: number;
  onSuccess: () => void;
}) {
  const [apiResponse, setApiResponse] = useState<SupabaseJugadorResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedJugadorId, setSelectedJugadorId] = useState<string | undefined>(undefined);
  const [enviando, setEnviando] = useState(false);
  const enviandoRef = useRef(false);
  const [cupoForzado, setCupoForzado] = useState(false);
  const cupoTitulares = cupoTitularesDeGrupo(useGrupoOpcional()?.grupo?.cupo_titulares);
  const [estadoElegido, setEstadoElegido] = useState<EstadoInscripcion>(() => estadoInicialAlta(titulares, cupoTitulares));
  const cupoLleno = cupoTitularesLleno(titulares, cupoTitulares) || cupoForzado;
  const estado: EstadoInscripcion = cupoLleno && estadoElegido === 'titular' ? 'suplente' : estadoElegido;

  // Players already in the convocatoria shouldn't be offered again.
  const jugadoresDisponibles = (apiResponse?.data ?? []).filter(
    (j) => !jugadoresConvocadosIds.includes(j.id)
  );
  const selectedJugador = jugadoresDisponibles.find((j) => String(j.id) === selectedJugadorId);
  const puedeConfirmar = puedeConfirmarAlta(Boolean(selectedJugador), enviando);

  const handleConfirmDialogAgregarJugadorPartidoOpen = async () => {
    if (!puedeConfirmar || !selectedJugadorId || enviandoRef.current) return;
    const selectedText = selectedJugador?.nombre ?? '';
    const estadoEnviado = estado;

    enviandoRef.current = true;
    setEnviando(true);
    try {
      const response = await fetch(`/api/partidos/${partidoId}/alineaciones/${selectedJugadorId}`, {
        cache: 'no-store',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ estado: estadoEnviado }),
      });
      const cuerpo = await response.json().catch(() => null) as ErrorResponse | null;
      // 500 y 503 usan los mismos avisos de siempre. Un 503 no puede contar como alta.
      if (response.status === 409 && cuerpo?.code === 'cupo_titulares') {
        toast.error(toastCupoTitulares(cupoTitulares));
        setCupoForzado(true);
        setEstadoElegido('suplente');
        onSuccess();
        return;
      }
      if (!response.ok) {
        const code = cuerpo?.error && typeof cuerpo.error === 'object'
          ? cuerpo.error.code
          : undefined;
        throw new Error(code ?? 'error');
      }
      onSuccess();
      toast.success(textoToastAlta(selectedText, estadoEnviado));
      onClose();
    } catch (error) {
      if(error instanceof Error) {
        if (error.message === '23505') {
          toast.error('El jugador ya está convocado.');
        } else {
          toast.error('Error desconocido.');
        }
      }
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  }
  const fetchData = useCallback(async () => {
    try {
      const response = await fetch('/api/jugadores', { cache: 'no-store'});

      if (!response.ok) {
        throw new Error("Network response was not ok");
      }

      const data: SupabaseJugadorResponse = await response.json();
      setApiResponse(data);
      setSelectedJugadorId((actual) => {
        const sigueDisponible = actual
          && data.data?.some((j) => String(j.id) === actual && !jugadoresConvocadosIds.includes(j.id));
        if (sigueDisponible) return actual;
        const primerDisponible = data.data?.find((j) => !jugadoresConvocadosIds.includes(j.id));
        return primerDisponible ? String(primerDisponible.id) : undefined;
      });
    } catch (error) {
      console.log(error);
    } finally {
      setLoading(false);
    }
  // Depend on the ids' content, not the array reference — the parent passes a
  // freshly-mapped array on every render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jugadoresConvocadosIds.join(',')]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[90vw] max-w-sm rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-poppins">Agregar Jugador</DialogTitle>
        </DialogHeader>
        {loading ? (
          <Skeleton className="h-9 w-full" />
        ) : jugadoresDisponibles.length > 0 ? (
          // Search + list live directly in the dialog rather than behind a
          // nested Popover: Radix's Dialog focus trap fights a Popover's own
          // outside-interaction handling, closing the popover on a real click.
          <Command className="rounded-md border">
            <CommandInput data-testid="jugadorSearchInput" placeholder="Buscar jugador..." />
            <CommandList className="max-h-48">
              <CommandEmpty>No se encontraron jugadores.</CommandEmpty>
              <CommandGroup>
                {jugadoresDisponibles.map((jugador: {id: number; nombre: string; dorsal:number }) => (
                  <CommandItem
                    key={jugador.id}
                    value={jugador.nombre}
                    data-testid="jugadorOption"
                    onSelect={() => setSelectedJugadorId(String(jugador.id))}
                  >
                    <Check className={cn('size-4', String(jugador.id) === selectedJugadorId ? 'opacity-100' : 'opacity-0')} />
                    {jugador.nombre}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        ) : (
          <p className="text-center text-sm text-muted-foreground">Todos los jugadores ya están convocados.</p>
        )}
        <div data-testid="alta-estado" className="space-y-2">
          <p className="text-sm font-semibold text-foreground">Estado</p>
          <SelectorEstadoInscripcion
            value={estado}
            onChange={setEstadoElegido}
            titularBloqueado={cupoLleno}
            ariaLabel="Estado"
            testIdPrefix="alta-estado"
            busy={enviando}
            disabled={enviando}
          />
          {cupoLleno ? (
            <p data-testid="nota-cupo-alta" className="text-xs text-muted-foreground">
              {notaCupoTitulares(cupoTitulares)}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button data-testid="cerrarAgregarJugador" type="button" variant="outline" onClick={onClose}>
            Cerrar
          </Button>
          <Button
            data-testid="confirmarAgregarJugador"
            type="button"
            onClick={handleConfirmDialogAgregarJugadorPartidoOpen}
            disabled={!puedeConfirmar}
          >
            {textoBotonAlta(estado)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
