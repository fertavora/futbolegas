'use client';
import { Partido } from "@/types/Partido";
import dayjs from '@/lib/dayjsConfig';
import { Badge } from "@/components/ui/badge";
import TeamBadge from "@/components/TeamBadge";
import { cn } from "@/lib/utils";
import { puntosDeResultado, textoPuntosGanados, type SistemaPuntos } from "@/lib/sistemaPuntos";

export default function PartidoCard({ partido, showTemporada, invert, showPlayerDetails, sistemaPuntos }: { partido: Partido, showTemporada: boolean, invert: boolean, showPlayerDetails?: {puntos: number, equipo: string }, sistemaPuntos?: SistemaPuntos }) {
  const top = invert ? partido.equipo1 : partido.equipo2;
  const bottom = invert ? partido.equipo2 : partido.equipo1;
  const topGoles = invert ? partido.equipo1_goles : partido.equipo2_goles;
  const bottomGoles = invert ? partido.equipo2_goles : partido.equipo1_goles;
  const jugado = topGoles !== null && bottomGoles !== null;
  // A draw highlights both rows equally — only an outright loss is muted.
  const topWon = jugado && topGoles! >= bottomGoles!;
  const bottomWon = jugado && bottomGoles! >= topGoles!;
  const puntos = jugado && sistemaPuntos
    ? puntosDeResultado(partido.equipo1_goles, partido.equipo2_goles, sistemaPuntos)
    : null;
  const topPuntos = puntos ? (invert ? puntos.equipo1 : puntos.equipo2) : null;
  const bottomPuntos = puntos ? (invert ? puntos.equipo2 : puntos.equipo1) : null;

  return (
    <>
      <div className="mb-1.5 flex items-center justify-center gap-2 text-xs font-medium text-muted-foreground">
        <span>{dayjs.utc(partido.fecha).format('D [d]e MMMM [d]e YYYY')}</span>
        {showTemporada && partido.temporada && (
          <Badge variant="outline" className="border-border text-[10px] font-semibold text-muted-foreground">
            {partido.temporada.nombre}
          </Badge>
        )}
      </div>
      <div data-testid="partido-card" className="divide-y divide-border rounded-lg bg-muted/60 px-3">
        <div className="flex items-center justify-between gap-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <TeamBadge nombre={top.nombre} color={top.color} camiseta={top.camiseta} />
            <p className={cn('truncate text-sm', topWon ? 'font-bold text-foreground' : 'font-medium text-muted-foreground')}>{top.nombre}</p>
          </div>
          <p className={cn('scoreboard-num flex shrink-0 items-baseline gap-1.5 text-base', topWon ? 'font-bold text-foreground' : 'font-semibold text-muted-foreground')}>
            <span>{topGoles ?? '-'}</span>
            {topPuntos != null ? (
              <span data-testid="puntos-equipo" data-lado="arriba" className="text-xs font-medium text-muted-foreground">
                {textoPuntosGanados(topPuntos)}
              </span>
            ) : null}
          </p>
        </div>
        <div className="flex items-center justify-between gap-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <TeamBadge nombre={bottom.nombre} color={bottom.color} camiseta={bottom.camiseta} />
            <p className={cn('truncate text-sm', bottomWon ? 'font-bold text-foreground' : 'font-medium text-muted-foreground')}>{bottom.nombre}</p>
          </div>
          <p className={cn('scoreboard-num flex shrink-0 items-baseline gap-1.5 text-base', bottomWon ? 'font-bold text-foreground' : 'font-semibold text-muted-foreground')}>
            <span>{bottomGoles ?? '-'}</span>
            {bottomPuntos != null ? (
              <span data-testid="puntos-equipo" data-lado="abajo" className="text-xs font-medium text-muted-foreground">
                {textoPuntosGanados(bottomPuntos)}
              </span>
            ) : null}
          </p>
        </div>
      </div>
      {showPlayerDetails && (
        <div className="mt-2 flex items-center justify-center gap-2 text-xs font-medium text-muted-foreground">
          <Badge data-testid="jugador-partido-equipo" variant="secondary" className="text-[10px]">{showPlayerDetails.equipo}</Badge>
          <span>{showPlayerDetails.puntos} pts</span>
        </div>
      )}
    </>
  )
}
