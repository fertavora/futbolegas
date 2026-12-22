'use client';

import TeamBadge from '@/components/TeamBadge';
import {
  ETIQUETA_RESULTADO_PENDIENTE,
  MARCADOR_SIN_RESULTADO,
  SEPARADOR_GOLES,
  ariaMarcador,
  golesMarcador,
  ladoMarcador,
  lineaMarcador,
  type LadoMarcador,
} from '@/lib/marcadorPartido';
import { cn } from '@/lib/utils';

function tonoNombre(lado: LadoMarcador, equipo: 'equipo1' | 'equipo2'): string {
  if (lado === 'pendiente' || lado === 'empate' || lado === equipo) return 'font-normal text-foreground';
  return 'font-normal text-muted-foreground';
}

function tonoGoles(lado: LadoMarcador, equipo: 'equipo1' | 'equipo2'): string {
  if (lado === 'empate' || lado === equipo) return 'text-foreground';
  return 'text-muted-foreground';
}

export default function MarcadorPartido({
  fecha,
  temporada,
  equipo1,
  equipo1Color,
  equipo1Camiseta,
  equipo2,
  equipo2Color,
  equipo2Camiseta,
  goles1,
  goles2,
}: {
  fecha: string;
  temporada?: string | null;
  equipo1: string;
  equipo1Color?: string | null;
  equipo1Camiseta?: string | null;
  equipo2: string;
  equipo2Color?: string | null;
  equipo2Camiseta?: string | null;
  goles1: number | null;
  goles2: number | null;
}) {
  const g1 = golesMarcador(goles1);
  const g2 = golesMarcador(goles2);
  const lado = ladoMarcador(g1, g2);
  const linea = lineaMarcador(fecha, temporada);
  const pendiente = lado === 'pendiente';

  return (
    <header data-testid="marcador-partido" className="space-y-3">
      {linea ? (
        <p data-testid="marcador-cuando" className="text-center text-sm font-medium leading-snug text-muted-foreground">
          {linea}
        </p>
      ) : null}
      <div
        role="img"
        data-testid="marcador-resultado"
        data-estado={lado}
        aria-label={ariaMarcador(equipo1, g1, equipo2, g2)}
        className="space-y-3"
      >
        <div aria-hidden className="flex items-center justify-center gap-2">
          <div className={cn('flex min-w-0 flex-1 items-center justify-end gap-2', tonoNombre(lado, 'equipo1'))}>
            <TeamBadge nombre={equipo1} color={equipo1Color} camiseta={equipo1Camiseta} />
            <span data-testid="marcador-equipo1" className="truncate text-base">{equipo1}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {pendiente ? (
              <span data-testid="marcador-vs" className="text-4xl font-bold tabular-nums text-muted-foreground">
                {MARCADOR_SIN_RESULTADO}
              </span>
            ) : (
              <>
                <span data-testid="marcador-goles1" className={cn('text-4xl font-bold tabular-nums', tonoGoles(lado, 'equipo1'))}>
                  {g1}
                </span>
                <span className="text-4xl font-bold tabular-nums text-muted-foreground">{SEPARADOR_GOLES}</span>
                <span data-testid="marcador-goles2" className={cn('text-4xl font-bold tabular-nums', tonoGoles(lado, 'equipo2'))}>
                  {g2}
                </span>
              </>
            )}
          </div>
          <div className={cn('flex min-w-0 flex-1 items-center gap-2', tonoNombre(lado, 'equipo2'))}>
            <span data-testid="marcador-equipo2" className="truncate text-base">{equipo2}</span>
            <TeamBadge nombre={equipo2} color={equipo2Color} camiseta={equipo2Camiseta} />
          </div>
        </div>
        {pendiente ? (
          <p aria-hidden className="flex justify-center">
            <span
              data-testid="resultado-pendiente"
              className="inline-flex items-center rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground"
            >
              {ETIQUETA_RESULTADO_PENDIENTE}
            </span>
          </p>
        ) : null}
      </div>
    </header>
  );
}
