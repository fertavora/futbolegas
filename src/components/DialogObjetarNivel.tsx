'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Flag } from 'lucide-react';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import {
  MOTIVO_OBJECION_MAX,
  mensajeObjecionDuplicada,
  otrasOpcionesNivel,
  etiquetaNivel,
  type Nivel,
} from '@/lib/objecionesNivel';
import { NIVEL_LABEL } from '@/lib/playerOptions';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';

type Props = {
  abierto: boolean;
  onCerrar: () => void;
  jugadorId: number;
  nombre: string;
  nivelActual: Nivel;
  onEnviada: () => void;
  onDuplicada: () => void;
};

function FormularioObjecion({
  jugadorId,
  nombre,
  nivelActual,
  onCerrar,
  onEnviada,
  onDuplicada,
}: Omit<Props, 'abierto'>) {
  const opciones = otrasOpcionesNivel(nivelActual);
  const [sugerido, setSugerido] = useState<Nivel | null>(null);
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const elegir = (nivel: Nivel) => {
    setSugerido(nivel);
    setError(null);
  };

  const enviar = async () => {
    if (!sugerido || enviando) return;
    setEnviando(true);
    setError(null);
    try {
      const response = await fetch(`/api/jugadores/${jugadorId}/objeciones`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nivel_sugerido: sugerido,
          motivo,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (response.status === 409) {
        onDuplicada();
        toast(mensajeObjecionDuplicada(nombre));
        return;
      }
      if (response.status === 429) {
        setError(typeof payload.error === 'string'
          ? payload.error
          : `Ya objetaste el nivel de ${nombre} hace poco.`);
        return;
      }
      if (!response.ok) {
        setError(typeof payload.error === 'string'
          ? payload.error
          : 'No se pudo enviar la objeción. Inténtalo de nuevo.');
        return;
      }
      onEnviada();
      toast.success('Objeción enviada. El admin la revisará.');
    } catch {
      setError('No se pudo enviar la objeción. Inténtalo de nuevo.');
    } finally {
      setEnviando(false);
    }
  };

  const mover = (indice: number, delta: number) => {
    const siguiente = opciones[(indice + delta + opciones.length) % opciones.length];
    elegir(siguiente);
  };

  return (
    <div className="space-y-4">
      <div
        role="radiogroup"
        aria-label="Nivel sugerido"
        data-testid="objecion-niveles"
        className="grid grid-cols-2 gap-2"
      >
        {opciones.map((nivel, indice) => {
          const activo = sugerido === nivel;
          return (
            <button
              key={nivel}
              type="button"
              role="radio"
              aria-checked={activo}
              data-testid={`objecion-nivel-${nivel}`}
              tabIndex={sugerido == null || activo ? 0 : -1}
              onClick={() => elegir(nivel)}
              onKeyDown={(event) => {
                if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
                  event.preventDefault();
                  mover(indice, 1);
                }
                if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  mover(indice, -1);
                }
              }}
              className={`min-h-[44px] rounded-lg border px-3 text-sm font-medium ${
                activo
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-foreground'
              }`}
            >
              {NIVEL_LABEL[nivel]}
            </button>
          );
        })}
      </div>

      <div>
        <label htmlFor="motivoObjecion" className="sr-only">Motivo</label>
        <textarea
          id="motivoObjecion"
          data-testid="objecion-motivo"
          value={motivo}
          maxLength={MOTIVO_OBJECION_MAX}
          rows={3}
          placeholder="¿Por qué crees que debería cambiar? (opcional)"
          onChange={(event) => setMotivo(event.target.value)}
          className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        />
        <p data-testid="objecion-motivo-contador" className="mt-1 text-right text-xs text-muted-foreground">
          {motivo.length}/{MOTIVO_OBJECION_MAX}
        </p>
      </div>

      <p className="text-xs text-muted-foreground">La verá el administrador para revisarla.</p>

      {error ? (
        <p role="alert" data-testid="objecion-error" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="flex flex-col gap-2">
        <Button
          type="button"
          data-testid="objecion-enviar"
          className="min-h-[44px] w-full"
          disabled={!sugerido || enviando}
          onClick={() => void enviar()}
        >
          {enviando ? 'Enviando…' : 'Enviar objeción'}
        </Button>
        <Button
          type="button"
          variant="outline"
          data-testid="objecion-cancelar"
          className="min-h-[44px] w-full"
          disabled={enviando}
          onClick={onCerrar}
        >
          Cancelar
        </Button>
      </div>
    </div>
  );
}

export function DialogObjetarNivel(props: Props) {
  const escritorio = useMediaQuery('(min-width: 768px)');
  const titulo = `Objetar nivel de ${props.nombre}`;
  const subtitulo = `Nivel actual: ${etiquetaNivel(props.nivelActual)}`;

  if (escritorio) {
    return (
      <Dialog open={props.abierto} onOpenChange={(abierto) => { if (!abierto) props.onCerrar(); }}>
        <DialogContent data-testid="dialog-objetar" className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle data-testid="objecion-titulo">{titulo}</DialogTitle>
            <DialogDescription data-testid="objecion-nivel-actual">{subtitulo}</DialogDescription>
          </DialogHeader>
          {props.abierto ? <FormularioObjecion {...props} /> : null}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Sheet open={props.abierto} onOpenChange={(abierto) => { if (!abierto) props.onCerrar(); }}>
      <SheetContent side="bottom" data-testid="dialog-objetar" className="max-h-[90vh] overflow-y-auto rounded-t-xl">
        <SheetHeader className="text-left">
          <SheetTitle data-testid="objecion-titulo">{titulo}</SheetTitle>
          <SheetDescription data-testid="objecion-nivel-actual">{subtitulo}</SheetDescription>
        </SheetHeader>
        {props.abierto ? <FormularioObjecion {...props} /> : null}
      </SheetContent>
    </Sheet>
  );
}

export function BotonObjetar({ onClick, nombre }: { onClick: () => void; nombre: string }) {
  return (
    <Button
      type="button"
      variant="outline"
      data-testid="boton-objetar"
      aria-label={`Objetar nivel de ${nombre}`}
      className="min-h-[44px] shrink-0 border-border px-3 text-muted-foreground"
      onClick={onClick}
    >
      <Flag aria-hidden="true" />
      Objetar
    </Button>
  );
}
