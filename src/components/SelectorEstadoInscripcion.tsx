'use client';

import { CheckCircleIcon, ClockIcon, XCircleIcon } from '@heroicons/react/24/outline';
import { ETIQUETA_ESTADO, type EstadoInscripcion } from '@/lib/inscripcionPartido';
import { cn } from '@/lib/utils';

const OPCIONES: { estado: EstadoInscripcion; icono: typeof CheckCircleIcon }[] = [
  { estado: 'titular', icono: CheckCircleIcon },
  { estado: 'suplente', icono: ClockIcon },
  { estado: 'baja', icono: XCircleIcon },
];

const COLOR_SELECCIONADO: Record<EstadoInscripcion, string> = {
  titular: 'bg-emerald-50 border-emerald-600 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-500 dark:text-emerald-200',
  suplente: 'bg-amber-50 border-amber-500 text-amber-900 dark:bg-amber-950/50 dark:border-amber-400 dark:text-amber-200',
  baja: 'bg-red-50 border-red-600 text-red-800 dark:bg-red-950/50 dark:border-red-500 dark:text-red-200',
};

export default function SelectorEstadoInscripcion({
  value,
  onChange,
  titularBloqueado,
  ariaLabel,
  testIdPrefix = 'estado',
  busy = false,
  disabled = false,
}: {
  value: EstadoInscripcion | null;
  onChange: (estado: EstadoInscripcion) => void;
  titularBloqueado: boolean;
  ariaLabel: string;
  testIdPrefix?: string;
  busy?: boolean;
  disabled?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      aria-busy={busy}
      data-testid={`${testIdPrefix}-grupo`}
      className="grid grid-cols-3 gap-2"
    >
      {OPCIONES.map(({ estado, icono: Icono }) => {
        const seleccionado = value === estado;
        const bloqueado = estado === 'titular' && titularBloqueado;
        return (
          <button
            key={estado}
            type="button"
            role="radio"
            data-testid={`${testIdPrefix}-${estado}`}
            aria-checked={seleccionado}
            aria-disabled={bloqueado}
            onClick={() => {
              if (disabled || bloqueado) return;
              onChange(estado);
            }}
            className={cn(
              'flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl border px-1 py-2 text-sm font-medium outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
              seleccionado
                ? COLOR_SELECCIONADO[estado]
                : 'border-border bg-card text-foreground',
              bloqueado && 'cursor-not-allowed opacity-60',
            )}
          >
            <Icono className="size-4" />
            <span>{ETIQUETA_ESTADO[estado]}</span>
            {bloqueado ? <span className="text-[10px] font-semibold uppercase tracking-wide">Completo</span> : null}
          </button>
        );
      })}
    </div>
  );
}
