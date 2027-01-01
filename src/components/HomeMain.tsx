'use client';
import { useEffect, useState, useMemo } from "react";
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import JugadorImage from '@/components/JugadorImage';
import dayjs from '@/lib/dayjsConfig';
import { nowInLeagueTimezone } from '@/lib/dateUtils';
import {
  encabezadoInscripcion,
  pillProximoPartido,
  resumenInscripcionPartido,
  rotuloProximoPartido,
  type PillProximoPartido,
  type TonoPillProximo,
} from '@/lib/inscripcionPartido';
import { tieneResultadoGuardado } from '@/lib/marcadorPartido';
import { equiposEstanArmados, pillsInicioEquipos } from '@/lib/equiposArmados';
import { colorTexto, fondoSuaveEquipo, type EquipoConColor } from '@/lib/colorEquipo';
import { cn } from '@/lib/utils';
import { SupabasePartidoResponse } from "@/types/SupabasePartidoResponse";
import { PosicionItem } from "@/types/PosicionItem";
import { useSesionCuenta } from "./SesionCuenta";
import { useHrefGrupo } from "@/hooks/useHrefGrupo";
import AvisoNotificaciones from "./AvisoNotificaciones";
import AvisoSistemaPuntos from "./AvisoSistemaPuntos";
import { PUNTOS_POR_DEFECTO, type SistemaPuntos } from "@/lib/sistemaPuntos";
import { textoLineaInicio } from "@/lib/comentariosPartido";
import PartidoCard from "./PartidoCard";
import ProximoPartidoVacio from "./ProximoPartidoVacio";
import SkeletonProximoPartido from "./SkeletonProximoPartido";
import SkeletonUltimoPartido from "./SkeletonUltimoPartido";
import SkeletonClasificacion from "./SkeletonClasificacion";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const TONO_PILL: Record<TonoPillProximo, string> = {
  titular: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
  abierta: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
  suplente: 'bg-amber-50 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200',
  completo: 'bg-amber-50 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200',
  baja: 'bg-red-50 text-red-800 dark:bg-red-950/50 dark:text-red-200',
  cerrada: 'bg-muted text-muted-foreground',
};

const COLOR_PUNTO: Partial<Record<TonoPillProximo, string>> = {
  abierta: 'bg-emerald-500',
  completo: 'bg-amber-500',
};

type FilaResumen = { estado: unknown; jugadorId: number | null; equipoId: number | null };

type ContextoPartido = {
  filas: FilaResumen[];
  equipos: EquipoConColor[];
};

function idDe(valor: unknown): number | null {
  return typeof valor === 'number' ? valor : null;
}

function equipoDe(valor: unknown): EquipoConColor | null {
  if (!valor || typeof valor !== 'object') return null;
  const registro = valor as { id?: unknown; nombre?: unknown; color?: unknown };
  const id = idDe(registro.id);
  if (id == null || typeof registro.nombre !== 'string' || !registro.nombre.trim()) return null;
  return { id, nombre: registro.nombre.trim(), color: typeof registro.color === 'string' ? registro.color : '' };
}

function contextoDe(cuerpo: unknown): ContextoPartido | null {
  if (!cuerpo || typeof cuerpo !== 'object' || !('data' in cuerpo)) return null;
  const data = (cuerpo as { data?: unknown }).data;
  if (!data || typeof data !== 'object' || !('alineaciones' in data)) return null;
  const registro = data as {
    alineaciones?: unknown;
    partido?: { equipo1?: unknown; equipo2?: unknown } | null;
  };
  if (!Array.isArray(registro.alineaciones)) return null;
  return {
    equipos: [equipoDe(registro.partido?.equipo1), equipoDe(registro.partido?.equipo2)].filter((equipo) => equipo != null),
    filas: registro.alineaciones.map((fila) => {
      if (!fila || typeof fila !== 'object') return { estado: null, jugadorId: null, equipoId: null };
      const item = fila as { estado?: unknown; jugador?: { id?: unknown } | null; equipo?: { id?: unknown } | null };
      return {
        estado: item.estado,
        jugadorId: idDe(item.jugador?.id),
        equipoId: idDe(item.equipo?.id),
      };
    }),
  };
}

const TONO_ARMADOS = 'bg-muted text-foreground';

function PillEstado({ pill }: { pill: PillProximoPartido }) {
  return (
    <span
      data-testid="proximoPartidoEstado"
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium',
        TONO_PILL[pill.tono],
      )}
    >
      {pill.marca === 'check' ? <span aria-hidden="true">✓</span> : null}
      {pill.marca === 'punto' ? (
        <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-full', COLOR_PUNTO[pill.tono])} />
      ) : null}
      {pill.texto}
    </span>
  );
}

const MEDALS = ['🥇', '🥈', '🥉'];

export default function HomeMain() {
  const nowLocalISO: string = nowInLeagueTimezone();
  const { listo: sesionLista, perfil } = useSesionCuenta();
  const href = useHrefGrupo();
  const [apiPartidos, setApiPartidos] = useState<SupabasePartidoResponse | null>(null);
  const [apiUltimoPartido, setApiUltimoPartido] = useState<SupabasePartidoResponse | null>(null);
  const [apiClasificacion, setApiClasificacion] = useState<PosicionItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [contexto, setContexto] = useState<ContextoPartido | null>(null);
  const filas = contexto?.filas ?? null;
  const [filasLista, setFilasLista] = useState(false);
  const [filasError, setFilasError] = useState(false);
  const [sistemaPuntos, setSistemaPuntos] = useState<SistemaPuntos | null>(null);
  const [temporadaActivaId, setTemporadaActivaId] = useState<number | null>(null);
  const [lineaComentarios, setLineaComentarios] = useState<string | null>(null);

  const fetchData = async () => {
    try {
      const response = await fetch('/api/partidos', { cache: 'no-store'});
      const responseUltimoPartido = await fetch('/api/partidos?filter=last', { cache: 'no-store'});
      const responseClasificacion = await fetch('/api/clasificacion', { cache: 'no-store'});
      if (!response.ok || !responseUltimoPartido.ok || !responseClasificacion.ok) {
        throw new Error("Network response was not ok");
      }

      const clasificacion = await responseClasificacion.json();

      setApiClasificacion(clasificacion.data.slice(0, 3));
      setApiPartidos(await response.json());
      setApiUltimoPartido(await responseUltimoPartido.json());
      try {
        const responsePuntos = await fetch('/api/grupos/sistema-puntos', { cache: 'no-store' });
        if (responsePuntos.ok) {
          const puntosJson = await responsePuntos.json() as SistemaPuntos & { temporada_id?: number | null };
          setSistemaPuntos({
            puntos_victoria: Number(puntosJson.puntos_victoria ?? PUNTOS_POR_DEFECTO.puntos_victoria),
            puntos_empate: Number(puntosJson.puntos_empate ?? PUNTOS_POR_DEFECTO.puntos_empate),
            puntos_derrota: Number(puntosJson.puntos_derrota ?? PUNTOS_POR_DEFECTO.puntos_derrota),
          });
          setTemporadaActivaId(puntosJson.temporada_id ?? null);
        }
      } catch (puntosError) {
        console.error(puntosError);
      }
    } catch (error) {
      console.log(error);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchData();
  }, []);


  // Próximo partido: el futuro más cercano que todavía no tiene resultado.
  const partidosFuturos = useMemo(() =>
    (apiPartidos?.data
      ?.filter((partido) => dayjs.utc(partido.fecha).isAfter(dayjs.utc(nowLocalISO)))
      .filter((partido) => !tieneResultadoGuardado(partido.equipo1_goles, partido.equipo2_goles))
      .sort((a, b) => dayjs.utc(a.fecha).diff(dayjs.utc(b.fecha)))
    ) ?? []
  , [apiPartidos, nowLocalISO]);

  const partidoProximoId = partidosFuturos[0]?.id ?? null;

  // La tarjeta pinta con la fecha en cuanto llegan los partidos. El cupo
  // viaja en una segunda petición y no retrasa el resto del home.
  useEffect(() => {
    if (loading) return;
    if (partidoProximoId === null) {
      setContexto(null);
      setFilasError(false);
      setFilasLista(true);
      return;
    }

    let activo = true;
    setFilasLista(false);
    setFilasError(false);
    fetch(`/api/partidos/${partidoProximoId}/alineaciones`, { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('alineaciones');
        const contextoRespuesta = contextoDe(await response.json());
        if (!contextoRespuesta) throw new Error('alineaciones');
        if (activo) setContexto(contextoRespuesta);
      })
      .catch((error) => {
        console.log(error);
        if (!activo) return;
        setContexto(null);
        setFilasError(true);
      })
      .finally(() => {
        if (activo) setFilasLista(true);
      });

    return () => {
      activo = false;
    };
  }, [loading, partidoProximoId]);

  const resumenInscripcion = useMemo(() => {
    if (!filas || filasError) return null;
    return resumenInscripcionPartido(filas, perfil?.id ?? null);
  }, [filas, filasError, perfil?.id]);

  // "Último Partido" (most recent past match, regardless of temporada)
  const partidosPasados = apiUltimoPartido?.data ?? [];
  const ultimoPartidoId = partidosPasados[0]?.id ?? null;
  const ultimoJugado = partidosPasados[0]
    ? tieneResultadoGuardado(partidosPasados[0].equipo1_goles, partidosPasados[0].equipo2_goles)
    : false;

  useEffect(() => {
    if (ultimoPartidoId === null || !ultimoJugado) {
      setLineaComentarios(null);
      return;
    }
    let activo = true;
    fetch(`/api/partidos/${ultimoPartidoId}/comentarios`, { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('comentarios');
        const cuerpo = await response.json() as { data?: { totalComentarios?: number; totalReacciones?: number } };
        if (!activo) return;
        setLineaComentarios(textoLineaInicio(
          Number(cuerpo.data?.totalComentarios ?? 0),
          Number(cuerpo.data?.totalReacciones ?? 0),
        ));
      })
      .catch(() => {
        if (activo) setLineaComentarios(null);
      });
    return () => {
      activo = false;
    };
  }, [ultimoPartidoId, ultimoJugado]);

  const partidoProximo = partidosFuturos[0];
  const cuandoProximo = partidoProximo ? encabezadoInscripcion(partidoProximo.fecha)?.cuando : null;
  const pillsEquipo = useMemo(() => {
    if (!contexto || contexto.equipos.length < 2) return [];
    const mia = contexto.filas.find((fila) => fila.jugadorId != null && fila.jugadorId === perfil?.id);
    return pillsInicioEquipos({
      guardados: equiposEstanArmados(contexto.filas),
      estado: mia?.estado,
      equipoId: mia?.equipoId ?? null,
      equipos: contexto.equipos,
    });
  }, [contexto, perfil?.id]);

  const pillProximo = partidoProximo && resumenInscripcion
    ? pillProximoPartido({
      fecha: partidoProximo.fecha,
      titulares: resumenInscripcion.titulares,
      miEstado: resumenInscripcion.miEstado,
    })
    : null;
  const terceraLista = filasLista && (filasError || sesionLista);

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4">
      {/* Próximo Partido Section */}
      { loading ? (
        <SkeletonProximoPartido />
      ) : partidoProximo ? (
            <Link
              data-testid="proximoPartidoDiv"
              data-partido-id={partidoProximo.id}
              href={href('/proximoPartido')}
              aria-busy={!terceraLista}
              className="flex items-center gap-3 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-left text-foreground transition hover:border-primary/40 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 dark:border-primary/30 dark:bg-primary/10"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <p data-testid="proximoPartidoKicker" className="text-xs font-medium text-muted-foreground">
                  {rotuloProximoPartido(partidoProximo.temporada?.nombre)}
                </p>
                <p data-testid="proximoPartidoCuando" className="text-lg font-bold leading-tight tabular-nums text-foreground">
                  {cuandoProximo ?? partidoProximo.fecha}
                </p>
                <div className="flex min-h-6 flex-wrap items-center gap-1.5">
                  {!terceraLista ? (
                    <Skeleton className="h-6 w-[35%] rounded-full bg-muted-foreground/20" />
                  ) : pillProximo ? (
                    <PillEstado pill={pillProximo} />
                  ) : (
                    <p data-testid="proximoPartidoEstado" className="text-xs font-medium text-primary">
                      Ver partido y apuntarse
                    </p>
                  )}
                  {terceraLista ? pillsEquipo.map((pill) => (
                    <span
                      key={`${pill.tono}-${pill.texto}`}
                      data-testid={pill.tono === 'armados' ? 'pill-equipos-armados' : 'pill-juegas-equipo'}
                      data-tono={pill.tono}
                      data-color={pill.color ?? ''}
                      className={cn(
                        'inline-flex max-w-full items-center rounded-full px-3 py-1 text-xs font-medium',
                        pill.tono === 'armados' && TONO_ARMADOS,
                      )}
                      style={pill.tono === 'equipo' && pill.color ? {
                        background: fondoSuaveEquipo(pill.color),
                        color: colorTexto(pill.color),
                        borderLeft: `4px solid ${pill.color}`,
                      } : undefined}
                    >
                      {pill.texto}
                    </span>
                  )) : null}
                </div>
              </div>
              <ChevronRight size={20} className="shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
            ) : (
              <ProximoPartidoVacio />
          )}

      {!loading ? <AvisoSistemaPuntos /> : null}
      {!loading ? <AvisoNotificaciones /> : null}

      {/* Último Partido Section */}
      { loading ? (
        <SkeletonUltimoPartido />
      ) : partidosPasados.length > 0 ? (
            <Link
              data-testid="ultimoPartidoDiv"
              data-partido-id={partidosPasados[0].id}
              href={href(`/partidoDetalle/${partidosPasados[0].id}`)}
            >
              <Card className="shadow-sm transition-shadow active:shadow-none">
                <CardHeader className="pb-1">
                  <CardTitle className="text-center font-poppins text-base">Último Partido</CardTitle>
                </CardHeader>
                <CardContent>
                  <PartidoCard
                    partido={partidosPasados[0]}
                    showTemporada={true}
                    invert={true}
                    sistemaPuntos={
                      sistemaPuntos && temporadaActivaId != null && partidosPasados[0].temporada_id === temporadaActivaId
                        ? sistemaPuntos
                        : undefined
                    }
                  />
                  {lineaComentarios ? (
                    <p data-testid="ultimo-partido-comentarios" className="mt-2 text-center text-xs font-medium text-muted-foreground">
                      {lineaComentarios}
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            </Link>
            ) : (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-center font-poppins text-lg">Último Partido</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-center text-sm text-muted-foreground">No hay datos.</p>
                </CardContent>
              </Card>
          )}

      {/* Clasificación Section */}
      { loading ? (
        <SkeletonClasificacion />
      ) : apiClasificacion && (
        <Link href={href('/clasificacion')} data-testid="clasificacionDiv">
          <Card className="shadow-sm transition-shadow active:shadow-none">
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="flex items-center gap-2 font-poppins text-base">
                <span aria-hidden>🏆</span>
                Clasificación
              </CardTitle>
              <ChevronRight className="size-4 text-muted-foreground" />
            </CardHeader>
            <CardContent className="space-y-1 pt-0">
              {apiClasificacion.map((jugador, index) => (
                <div key={jugador.id} className="flex items-center gap-3 py-1.5">
                  <span className="flex size-6 shrink-0 items-center justify-center text-base">
                    {MEDALS[index] ?? <span className="text-xs font-bold text-muted-foreground">{index + 1}</span>}
                  </span>
                  <div className="size-8 shrink-0 overflow-hidden rounded-full bg-muted ring-1 ring-border">
                    <JugadorImage
                      avatarImage={jugador.avatar_image}
                      alt="User Avatar"
                      width={32}
                      height={32}
                      className="object-cover"
                    />
                  </div>
                  <span className="flex-1 truncate text-sm font-medium text-foreground">{jugador.nombre}</span>
                  <span className="scoreboard-num text-sm font-bold text-foreground">{jugador.puntos}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </Link>
        )}
    </main>
  );
}
