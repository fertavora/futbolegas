import type { ReactNode } from 'react';
import CamisetaEquipo from '@/components/CamisetaEquipo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  ABREVIATURA_PUESTO,
  ETIQUETA_ALGO_DESIGUALES,
  ETIQUETA_MUY_PAREJOS,
} from '@/lib/equilibrarEquipos';
import { colorEquipo, colorTexto, fondoSuaveEquipo } from '@/lib/colorEquipo';
import { NIVEL_LABEL, type Nivel, type Posicion } from '@/lib/playerOptions';
import { cn } from '@/lib/utils';

export function MetaJugador({
  posicion,
  nivel,
}: {
  posicion: Posicion | null;
  nivel: Nivel | null;
}) {
  if (!posicion && !nivel) return null;
  return (
    <span className="mt-0.5 flex items-center gap-1">
      {posicion ? (
        <span data-testid="armar-equipos-posicion" className="text-[10px] font-semibold tracking-wide text-muted-foreground">
          {ABREVIATURA_PUESTO[posicion]}
        </span>
      ) : null}
      {nivel ? (
        <Badge variant="secondary" data-testid="armar-equipos-nivel" className="px-1.5 py-0 text-[10px]">
          {NIVEL_LABEL[nivel]}
        </Badge>
      ) : null}
    </span>
  );
}

export function PillEquilibrio({ parejos }: { parejos: boolean }) {
  return (
    <span
      data-testid="armar-equipos-equilibrio"
      className={cn(
        'rounded-full px-2 py-0.5 text-[10px] font-semibold',
        parejos
          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
          : 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
      )}
    >
      {parejos ? ETIQUETA_MUY_PAREJOS : ETIQUETA_ALGO_DESIGUALES}
    </span>
  );
}

export function ResumenDeEquipo({
  testId,
  equipoId,
  testIdPuestos,
  testIdNivel,
  nombre,
  color,
  camiseta,
  puestos,
  nivelMedio,
  children,
}: {
  testId: string;
  equipoId: number;
  testIdPuestos: string;
  testIdNivel: string;
  nombre: string;
  color: string;
  camiseta?: string | null;
  puestos: string;
  nivelMedio: string;
  children: ReactNode;
}) {
  const hex = colorEquipo(color);
  const texto = colorTexto(hex);
  return (
    <section data-testid={testId} data-equipo-id={equipoId} className="flex flex-col gap-2">
      <div
        data-testid="armar-equipos-cabecera"
        className="rounded-lg border border-border px-3 py-2"
        style={{ background: fondoSuaveEquipo(hex), borderLeft: `4px solid ${hex}`, color: texto }}
      >
        <p className="flex items-center gap-1.5 text-xs font-semibold">
          <CamisetaEquipo nombre={nombre} color={color} camiseta={camiseta} size={16} />
          {nombre}
        </p>
        <p data-testid={testIdPuestos} className="mt-1 text-xs font-medium">{puestos}</p>
        <p data-testid={testIdNivel} className="text-xs">Nivel medio {nivelMedio}</p>
      </div>
      {children}
    </section>
  );
}

export function AvisosArmado({
  avisos,
  sinHistorial,
}: {
  avisos: string[];
  sinHistorial: boolean;
}) {
  if (avisos.length === 0 && !sinHistorial) return null;
  return (
    <div className="flex flex-col gap-1">
      {sinHistorial ? (
        <p role="status" data-testid="armar-equipos-aviso-historial" className="text-xs text-muted-foreground">
          Propuesta sin tener en cuenta partidos anteriores
        </p>
      ) : null}
      {avisos.map((aviso) => (
        <p key={aviso} data-testid="armar-equipos-aviso-datos" className="text-xs text-muted-foreground">
          {aviso}
        </p>
      ))}
    </div>
  );
}

export function BloquePorQue({ notas, semilla }: { notas: string[]; semilla: number }) {
  return (
    <details
      data-testid="armar-equipos-porque"
      data-semilla={semilla}
      className="rounded-lg border border-border bg-card px-3 py-2"
    >
      <summary className="cursor-pointer text-sm font-medium text-foreground">Por qué estos equipos</summary>
      {notas.length === 0 ? (
        <p data-testid="armar-equipos-sin-notas" className="mt-2 text-xs text-muted-foreground">
          No hay compañeros repetidos que separar.
        </p>
      ) : (
        <ul className="mt-2 space-y-1">
          {notas.map((nota) => (
            <li key={nota} data-testid="armar-equipos-nota" className="text-xs text-muted-foreground">{nota}</li>
          ))}
        </ul>
      )}
    </details>
  );
}

export function DialogReemplazarEquipos({
  abierto,
  onCancelar,
  onConfirmar,
}: {
  abierto: boolean;
  onCancelar: () => void;
  onConfirmar: () => void;
}) {
  return (
    <Dialog open={abierto} onOpenChange={(abiertoDialogo) => { if (!abiertoDialogo) onCancelar(); }}>
      <DialogContent data-testid="armar-equipos-reemplazar" className="w-[90vw] max-w-sm rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-poppins">Reemplazar equipos</DialogTitle>
          <DialogDescription data-testid="armar-equipos-reemplazar-texto">
            Esto reemplaza los equipos actuales
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" data-testid="armar-equipos-reemplazar-cancelar" onClick={onCancelar}>
            Cancelar
          </Button>
          <Button type="button" data-testid="armar-equipos-reemplazar-confirmar" onClick={onConfirmar}>
            Reemplazar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
