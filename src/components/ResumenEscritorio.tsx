'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import CamisetaEquipo from '@/components/CamisetaEquipo';
import DialogGuardarResultado from '@/components/DialogGuardarResultado';
import FichaProximoPartido from '@/components/FichaProximoPartido';
import JugadorImage from '@/components/JugadorImage';
import { useSesionCuenta } from '@/components/SesionCuenta';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import { puedeEditarGrupo } from '@/lib/grupo';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  ETIQUETA_RESULTADO_PENDIENTE,
  MARCADOR_SIN_RESULTADO,
  SEPARADOR_GOLES,
  ariaMarcador,
  golesMarcador,
  ladoMarcador,
} from '@/lib/marcadorPartido';
import { cn } from '@/lib/utils';
import {
  LIMITE_ULTIMOS_PARTIDOS,
  claseTonoLado,
  fechaCorta,
  tonoLadoMarcador,
  topClasificacion,
} from '@/lib/resumenEscritorio';
import type { Partido } from '@/types/Partido';
import type { PosicionItem } from '@/types/PosicionItem';
import { useHrefGrupo } from '@/hooks/useHrefGrupo';
import AvisoSistemaPuntos from '@/components/AvisoSistemaPuntos';
import { PUNTOS_POR_DEFECTO, puntosDeResultado, textoPuntosGanados, type SistemaPuntos } from '@/lib/sistemaPuntos';

const MEDALS = ['🥇', '🥈', '🥉'];

type PartidoFila = Partido;

type DatosResumen = {
  ultimos: PartidoFila[];
  pendiente: PartidoFila | null;
  clasificacion: PosicionItem[];
};

function useEscritorioLg() {
  const [activo, setActivo] = useState(false);

  useEffect(() => {
    const consulta = window.matchMedia('(min-width: 1024px)');
    const aplicar = () => setActivo(consulta.matches);
    aplicar();
    consulta.addEventListener('change', aplicar);
    return () => consulta.removeEventListener('change', aplicar);
  }, []);

  return activo;
}

function MarcadorFila({ goles1, goles2 }: { goles1: unknown; goles2: unknown }) {
  const lado = ladoMarcador(golesMarcador(goles1), golesMarcador(goles2));
  if (lado === 'pendiente') {
    return (
      <span data-testid="marcador-fila" data-estado="pendiente" className="inline-flex w-full items-center justify-center text-sm font-medium tabular-nums text-muted-foreground">
        {MARCADOR_SIN_RESULTADO}
      </span>
    );
  }

  const tono1 = tonoLadoMarcador(goles1, goles2, 'equipo1');
  const tono2 = tonoLadoMarcador(goles1, goles2, 'equipo2');
  return (
    <span data-testid="marcador-fila" data-estado={lado} className="inline-flex w-full items-center justify-center gap-1 text-sm tabular-nums">
      <span
        data-testid={tono1 === 'ganador' ? 'goles-ganador' : 'goles-marcador'}
        className={claseTonoLado(tono1)}
      >
        {golesMarcador(goles1)}
      </span>
      <span className="font-medium text-muted-foreground">{SEPARADOR_GOLES}</span>
      <span
        data-testid={tono2 === 'ganador' ? 'goles-ganador' : 'goles-marcador'}
        className={claseTonoLado(tono2)}
      >
        {golesMarcador(goles2)}
      </span>
    </span>
  );
}

function ResumenContenido() {
  const { listo: sesionLista } = useSesionCuenta();
  const isAdmin = puedeEditarGrupo(useGrupoOpcional());
  const href = useHrefGrupo();
  const [datos, setDatos] = useState<DatosResumen | null>(null);
  const [partidoDialogo, setPartidoDialogo] = useState<PartidoFila | null>(null);
  const [carga, setCarga] = useState(0);
  const [sistemaPuntos, setSistemaPuntos] = useState<SistemaPuntos | null>(null);
  const [temporadaActivaId, setTemporadaActivaId] = useState<number | null>(null);

  useEffect(() => {
    const controlador = new AbortController();
    Promise.all([
      fetch('/api/partidos?filter=ultimos', { cache: 'no-store', signal: controlador.signal }),
      fetch('/api/partidos?filter=pendiente', { cache: 'no-store', signal: controlador.signal }),
      fetch('/api/clasificacion', { cache: 'no-store', signal: controlador.signal }),
    ])
      .then(async ([ultimosRes, pendienteRes, clasificacionRes]) => {
        if (!ultimosRes.ok || !pendienteRes.ok || !clasificacionRes.ok) {
          throw new Error('resumen');
        }
        const ultimosJson = await ultimosRes.json() as { data?: PartidoFila[] };
        const pendienteJson = await pendienteRes.json() as { data?: PartidoFila[] };
        const clasificacionJson = await clasificacionRes.json() as { data?: PosicionItem[] };
        setDatos({
          ultimos: (ultimosJson.data ?? []).slice(0, LIMITE_ULTIMOS_PARTIDOS),
          pendiente: pendienteJson.data?.[0] ?? null,
          clasificacion: topClasificacion(clasificacionJson.data ?? []),
        });
        try {
          const puntosRes = await fetch('/api/grupos/sistema-puntos', { cache: 'no-store', signal: controlador.signal });
          if (puntosRes.ok) {
            const puntosJson = await puntosRes.json() as SistemaPuntos & { temporada_id?: number | null };
            setSistemaPuntos({
              puntos_victoria: Number(puntosJson.puntos_victoria ?? PUNTOS_POR_DEFECTO.puntos_victoria),
              puntos_empate: Number(puntosJson.puntos_empate ?? PUNTOS_POR_DEFECTO.puntos_empate),
              puntos_derrota: Number(puntosJson.puntos_derrota ?? PUNTOS_POR_DEFECTO.puntos_derrota),
            });
            setTemporadaActivaId(puntosJson.temporada_id ?? null);
          }
        } catch (puntosError) {
          if (puntosError instanceof Error && puntosError.name === 'AbortError') return;
          console.error(puntosError);
        }
      })
      .catch((error: unknown) => {
        if (error instanceof Error && error.name === 'AbortError') return;
        console.error(error);
        setDatos({ ultimos: [], pendiente: null, clasificacion: [] });
      });
    return () => controlador.abort();
  }, [carga]);

  const mostrarAviso = sesionLista && isAdmin && datos?.pendiente != null;
  const pendiente = mostrarAviso ? datos?.pendiente ?? null : null;

  return (
    <main data-testid="resumen" aria-label="Resumen" className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
      <AvisoSistemaPuntos />
      {pendiente ? (
        <div
          role="status"
          data-testid="aviso-resultado-pendiente"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <p className="text-sm">
            <span className="font-semibold">{ETIQUETA_RESULTADO_PENDIENTE}</span>
            <span className="text-amber-900/80 dark:text-amber-100/80"> · {fechaCorta(pendiente.fecha)}</span>
          </p>
          <Button
            type="button"
            data-testid="guardar-resultado-resumen"
            className="min-h-11"
            onClick={() => setPartidoDialogo(pendiente)}
          >
            Guardar resultado
          </Button>
        </div>
      ) : null}

      <div data-testid="rejilla-resumen" className="grid grid-cols-12 items-start gap-4">
        <section data-testid="columna-proximo" className="col-span-8 min-w-0">
          <FichaProximoPartido cromo="columna" />
        </section>
        <div data-testid="columna-lateral" className="col-span-4 flex min-w-0 flex-col gap-4">
          {datos ? (
            <>
              <Card data-testid="resumen-clasificacion" className="shadow-sm">
                <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="font-poppins text-base">
                    <h2>Clasificación</h2>
                  </CardTitle>
                  <Link
                    href={href('/clasificacion')}
                    data-testid="ver-clasificacion-completa"
                    className="text-sm font-medium text-primary underline-offset-2 hover:underline"
                  >
                    Ver completa
                  </Link>
                </CardHeader>
                <CardContent className="space-y-1 pt-0">
                  {datos.clasificacion.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No hay datos.</p>
                  ) : (
                    <ol data-testid="lista-clasificacion">
                      {datos.clasificacion.map((jugador, index) => (
                        <li
                          key={jugador.id}
                          data-testid="fila-clasificacion"
                          data-posicion={index + 1}
                          className="flex items-center gap-3 py-1.5"
                        >
                          <span className="flex size-6 shrink-0 items-center justify-center text-base">
                            {MEDALS[index] ?? <span className="text-xs font-bold text-muted-foreground">{index + 1}</span>}
                          </span>
                          <div className="size-8 shrink-0 overflow-hidden rounded-full bg-muted ring-1 ring-border">
                            <JugadorImage
                              avatarImage={jugador.avatar_image}
                              alt=""
                              width={32}
                              height={32}
                              className="object-cover"
                            />
                          </div>
                          <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{jugador.nombre}</span>
                          <span className="scoreboard-num text-sm font-bold text-foreground">{jugador.puntos}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </CardContent>
              </Card>

              {datos.ultimos.length > 0 ? (
                <Card data-testid="ultimos-partidos" className="shadow-sm">
                  <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="font-poppins text-base">
                      <h2>Últimos partidos</h2>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-1 pt-0">
                    <ul>
                      {datos.ultimos.map((partido) => {
                        const g1 = golesMarcador(partido.equipo1_goles);
                        const g2 = golesMarcador(partido.equipo2_goles);
                        const corta = fechaCorta(partido.fecha);
                        const tono1 = tonoLadoMarcador(partido.equipo1_goles, partido.equipo2_goles, 'equipo1');
                        const tono2 = tonoLadoMarcador(partido.equipo1_goles, partido.equipo2_goles, 'equipo2');
                        return (
                          <li key={partido.id}>
                            <Link
                              href={href(`/partidoDetalle/${partido.id}`)}
                              data-testid="fila-ultimo-partido"
                              data-fecha={partido.fecha}
                              data-partido-id={partido.id}
                              aria-label={`${corta}. ${ariaMarcador(partido.equipo1.nombre, g1, partido.equipo2.nombre, g2)}`}
                              className="grid min-h-11 grid-cols-[4.75rem_minmax(0,1fr)_5rem_minmax(0,1fr)] items-center gap-x-2 rounded-lg px-1 py-1.5 hover:bg-accent/60"
                            >
                              <time dateTime={partido.fecha} className="truncate text-xs font-medium text-muted-foreground">
                                {corta}
                              </time>
                              <span className="flex min-w-0 items-center justify-end gap-1.5">
                                <CamisetaEquipo
                                  nombre={partido.equipo1.nombre}
                                  color={partido.equipo1.color}
                                  camiseta={partido.equipo1.camiseta}
                                  size={22}
                                />
                                <span
                                  data-testid="nombre-equipo"
                                  data-lado="equipo1"
                                  data-tono={tono1}
                                  className={cn('truncate text-sm', claseTonoLado(tono1))}
                                >
                                  {partido.equipo1.nombre}
                                </span>
                                {sistemaPuntos && temporadaActivaId != null && partido.temporada_id === temporadaActivaId && partido.equipo1_goles != null && partido.equipo2_goles != null ? (
                                  <span data-testid="puntos-equipo" data-lado="equipo1" className="shrink-0 text-xs text-muted-foreground">
                                    {textoPuntosGanados(puntosDeResultado(partido.equipo1_goles, partido.equipo2_goles, sistemaPuntos).equipo1)}
                                  </span>
                                ) : null}
                              </span>
                              <MarcadorFila goles1={partido.equipo1_goles} goles2={partido.equipo2_goles} />
                              <span className="flex min-w-0 items-center gap-1.5">
                                <span
                                  data-testid="nombre-equipo"
                                  data-lado="equipo2"
                                  data-tono={tono2}
                                  className={cn('truncate text-sm', claseTonoLado(tono2))}
                                >
                                  {partido.equipo2.nombre}
                                </span>
                                {sistemaPuntos && temporadaActivaId != null && partido.temporada_id === temporadaActivaId && partido.equipo1_goles != null && partido.equipo2_goles != null ? (
                                  <span data-testid="puntos-equipo" data-lado="equipo2" className="shrink-0 text-xs text-muted-foreground">
                                    {textoPuntosGanados(puntosDeResultado(partido.equipo1_goles, partido.equipo2_goles, sistemaPuntos).equipo2)}
                                  </span>
                                ) : null}
                                <CamisetaEquipo
                                  nombre={partido.equipo2.nombre}
                                  color={partido.equipo2.color}
                                  camiseta={partido.equipo2.camiseta}
                                  size={22}
                                />
                              </span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                    <Link
                      href={href('/partidos')}
                      data-testid="ver-todos-partidos"
                      className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-2 hover:underline"
                    >
                      Ver todos
                    </Link>
                  </CardContent>
                </Card>
              ) : null}
            </>
          ) : (
            <div data-testid="resumen-lateral-cargando" className="space-y-4">
              <Skeleton className="h-48 w-full rounded-xl" />
              <Skeleton className="h-48 w-full rounded-xl" />
            </div>
          )}
        </div>
      </div>
      {partidoDialogo ? (
        <DialogGuardarResultado
          partido={partidoDialogo}
          onClose={() => {
            setPartidoDialogo(null);
            setCarga((valor) => valor + 1);
          }}
        />
      ) : null}
    </main>
  );
}

export default function ResumenEscritorio() {
  const escritorio = useEscritorioLg();

  return (
    <div className="hidden min-h-0 flex-1 flex-col lg:flex">
      {escritorio ? <ResumenContenido /> : null}
    </div>
  );
}
