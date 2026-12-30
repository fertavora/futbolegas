'use client';
import { useSesionCuenta } from '@/components/SesionCuenta';
import JugadorImage from '@/components/JugadorImage';
import CamisetaEquipo from '@/components/CamisetaEquipo';
import { SupabasePartidoAlineacionesResponse } from "@/types/SupabasePartidoAlineacionesResponse";
import { use, useCallback, useEffect, useMemo, useState } from "react";
import { Alineacion } from "@/types/Alineacion";
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { useRouter } from 'next/navigation';
import { useHrefGrupo } from '@/hooks/useHrefGrupo';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import { puedeEditarGrupo } from '@/lib/grupo';
import { toast } from "sonner";
import {
  AvisosArmado,
  BloquePorQue,
  DialogReemplazarEquipos,
  MetaJugador,
  PillEquilibrio,
  ResumenDeEquipo,
} from '@/components/ArmadoAutomatico';
import {
  avisosDePlantilla,
  etiquetaEquilibrio,
  ETIQUETA_MUY_PAREJOS,
  mediaNivel,
  notasDeEquipos,
  puedeGenerarAutomaticamente,
  recuentoPuestos,
  textoContadorPropuesta,
  textoNivelMedio,
  textoOtraPropuesta,
  flechasPropuesta,
  textoPuestos,
  valorNivel,
  type CompaneroResumen,
  type JugadorEquilibrio,
} from '@/lib/equilibrarEquipos';
import { colorEquipo, colorTexto, fondoSuaveEquipo, ordenarEquiposPorId, type EquipoConColor } from '@/lib/colorEquipo';
import { parseCuerpoPropuesta, repartirPropuesta, explicarRechazoPropuesta, idsFueraDeLista, jugadorIdDe } from '@/lib/cuerpoPropuesta';
import { registrarFalloCliente } from '@/lib/logErrorCliente';
import { esNivel } from '@/lib/objecionesNivel';
import { textoTitularesPendientes } from '@/lib/titularPendiente';
import { esPosicion, type Nivel, type Posicion } from '@/lib/playerOptions';

type FichaEquipo = { posicion: Posicion | null; nivel: Nivel | null };

function equipoVisible(equipo: { id: number; nombre: string; color?: string | null; camiseta?: string | null }): EquipoConColor {
  return { id: equipo.id, nombre: equipo.nombre, color: colorEquipo(equipo.color), camiseta: equipo.camiseta ?? null };
}

const AVISO_CUPO = 'Necesitas 14 o 16 titulares para generarlos';

export default function ArmarEquipos({ params }: {params: Promise<{ partidoId: string }>}) {
  const router = useRouter();
  const href = useHrefGrupo();
  const { listo, session } = useSesionCuenta();
  const grupoCtx = useGrupoOpcional();
  const autorizado = puedeEditarGrupo(grupoCtx);
  const { partidoId } = use(params);
  const [alienacionesData, setAlineacionesData] = useState<SupabasePartidoAlineacionesResponse | null>(null);
  const [availablePlayers, setAvailablePlayers] = useState<Alineacion[]>([]);
  const [ladoPrimero, setLadoPrimero] = useState<Alineacion[]>([]);
  const [ladoSegundo, setLadoSegundo] = useState<Alineacion[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [buttonDisabled, setButtonDisabled] = useState<boolean>(false);
  const [generando, setGenerando] = useState(false);
  const [fichas, setFichas] = useState<Map<number, FichaEquipo>>(new Map());
  const [fichasCargadas, setFichasCargadas] = useState(false);
  const [propuestaLista, setPropuestaLista] = useState(false);
  const [historialDisponible, setHistorialDisponible] = useState<boolean | null>(null);
  const [companeros, setCompaneros] = useState<CompaneroResumen[] | null>(null);
  const [avisosRemotos, setAvisosRemotos] = useState<string[] | null>(null);
  const [repartos, setRepartos] = useState<{ lados: { id: number; jugadores: number[] }[] }[]>([]);
  const [vista, setVista] = useState(0);
  const [totalPropuestas, setTotalPropuestas] = useState(0);
  const [retocadoAMano, setRetocadoAMano] = useState(false);
  const [reemplazoAbierto, setReemplazoAbierto] = useState(false);
  const [accionPendiente, setAccionPendiente] = useState<
    { tipo: 'generar'; semilla: number } | { tipo: 'vista'; vista: number } | null
  >(null);

  const equipos = useMemo(() => {
    const partido = alienacionesData?.data.partido;
    if (!partido?.equipo1 || !partido.equipo2) return [] as EquipoConColor[];
    return ordenarEquiposPorId([equipoVisible(partido.equipo1), equipoVisible(partido.equipo2)]);
  }, [alienacionesData]);
  const primero = equipos[0] ?? null;
  const segundo = equipos[1] ?? null;
  const avisoPendientes = textoTitularesPendientes(
    (alienacionesData?.data.alineaciones ?? []).filter(
      (fila) => (fila.estado ?? 'titular') === 'titular' && fila.pendiente_confirmacion === true,
    ).length,
  );

  const getPlayerList = useCallback((playerId: number): number | "available" | null => {
    if (availablePlayers.some((p) => p.id === playerId)) return "available"
    if (primero && ladoPrimero.some((p) => p.id === playerId)) return primero.id
    if (segundo && ladoSegundo.some((p) => p.id === playerId)) return segundo.id
    return null
  }, [availablePlayers, ladoPrimero, ladoSegundo, primero, segundo])

  const assignPlayer = (alineacionId: number, equipoId: number) => {
    const player = [...availablePlayers, ...ladoPrimero, ...ladoSegundo].find((p) => p.id === alineacionId)
    if (!player || !primero || !segundo) return
    const nombre = equipos.find((equipo) => equipo.id === equipoId)?.nombre ?? 'equipo'

    const currentList = getPlayerList(alineacionId)
    if (currentList === equipoId) {
      setRetocadoAMano(true);
      if (equipoId === primero.id) setLadoPrimero((prev) => prev.filter((p) => p.id !== alineacionId))
      else setLadoSegundo((prev) => prev.filter((p) => p.id !== alineacionId))
      setAvailablePlayers((prev) => [...prev, player])
      return
    }

    const destino = equipoId === primero.id ? ladoPrimero : ladoSegundo
    if (destino.length >= 8) {
      toast.error(`El equipo ${nombre} ya tiene 8 jugadores.`)
      return
    }

    setRetocadoAMano(true);

    if (currentList === "available") setAvailablePlayers((prev) => prev.filter((p) => p.id !== alineacionId))
    else if (currentList === primero.id) setLadoPrimero((prev) => prev.filter((p) => p.id !== alineacionId))
    else if (currentList === segundo.id) setLadoSegundo((prev) => prev.filter((p) => p.id !== alineacionId))

    if (equipoId === primero.id) setLadoPrimero((prev) => [...prev, player])
    else setLadoSegundo((prev) => [...prev, player])
  }

  const limpiarPropuesta = () => {
    setPropuestaLista(false);
    setHistorialDisponible(null);
    setCompaneros(null);
    setAvisosRemotos(null);
    setRepartos([]);
    setVista(0);
    setTotalPropuestas(0);
    setRetocadoAMano(false);
  }

  const resetTeams = () => {
    setAvailablePlayers(titularesDe(alienacionesData!.data.alineaciones))
    setLadoPrimero([])
    setLadoSegundo([])
    limpiarPropuesta()
  }

  const confirmTeams = async () => {
    setButtonDisabled(true);
    const partido = alienacionesData!.data.partido;
    const jugadoresDe = (equipoId: number) => (
      primero?.id === equipoId ? ladoPrimero : ladoSegundo
    ).map((alineacion) => alineacion.jugador);
    const requestBody = {
      equipo1: {
        id: partido.equipo1.id,
        jugadores: jugadoresDe(partido.equipo1.id),
      },
      equipo2: {
        id: partido.equipo2.id,
        jugadores: jugadoresDe(partido.equipo2.id),
      },
    }
    try {
      const response = await fetch(`/api/partidos/${partidoId}/alineaciones`, {
        method: 'PATCH',
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody)
      });
      if(response.status === 204) {
        toast.success("Equipos confirmados.");
      } else {
        toast.error("Hubo un error al confirmar los equipos.");
        setButtonDisabled(false);
      }
    } catch {
      toast.error("Hubo un error al confirmar los equipos.");
      setButtonDisabled(false);
    }
  }

  const getAlineacionesData = useCallback(async (id: string) => {
    try {
      const response = await fetch(`/api/partidos/${id}/alineaciones`, { cache: 'no-store'});
      if (!response.ok) {
        throw new Error("Network response was not ok");
      }
      const responseData = await response.json();
      setAlineacionesData(responseData);
      const { equipo1, equipo2 } = responseData.data.partido;
      const titulares = titularesDe(responseData.data.alineaciones);
      const available = titulares.filter((item: Alineacion) => item.equipo === null);
      const orden = ordenarEquiposPorId([equipo1, equipo2]);
      setAvailablePlayers(available);
      setLadoPrimero(titulares.filter((item: Alineacion) => item.equipo?.id === orden[0]?.id));
      setLadoSegundo(titulares.filter((item: Alineacion) => item.equipo?.id === orden[1]?.id));
      setButtonDisabled(available.length === 0);
    } catch (error) {
      throw error;
    } finally {
      setLoading(false);
    }
  }, []);

  const cargarFichas = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/jugadores', { cache: 'no-store' });
      if (!response.ok) return;
      const cuerpo = await response.json();
      const mapa = new Map<number, FichaEquipo>();
      for (const fila of cuerpo.data ?? []) {
        if (!fila || typeof fila.id !== 'number') continue;
        mapa.set(fila.id, {
          posicion: esPosicion(fila.posicion_principal) ? fila.posicion_principal : null,
          nivel: esNivel(fila.nivel) ? fila.nivel : null,
        });
      }
      setFichas(mapa);
      setFichasCargadas(true);
    } catch {
      // Sin fichas no hay badge ni media. La propuesta sigue pudiendo generarse.
    }
  }, []);

  const aplicarPropuesta = (lados: { id: number; jugadores: number[] }[]) => {
    if (!alienacionesData || !primero || !segundo) return;
    const titulares = titularesDe(alienacionesData.data.alineaciones ?? []);
    const { porEquipo, sinAsignar } = repartirPropuesta(titulares, lados);
    setLadoPrimero(porEquipo.get(primero.id) ?? []);
    setLadoSegundo(porEquipo.get(segundo.id) ?? []);
    setAvailablePlayers(sinAsignar);
    setRetocadoAMano(false);
  }

  const generar = async (semilla: number) => {
    if (generando) return;
    setGenerando(true);
    try {
      const response = await fetch(`/api/partidos/${partidoId}/propuesta-equipos?semilla=${semilla}`, { cache: 'no-store' });
      const json = await response.json().catch(() => null);
      const propuesta = parseCuerpoPropuesta(json);
      if (!response.ok || !propuesta) {
        const motivo = explicarRechazoPropuesta(json) ?? (response.ok ? 'respuesta no válida' : `HTTP ${response.status}`);
        registrarFalloCliente({
          motivo,
          url: response.url,
          status: response.status,
          cuerpo: json,
        });
        const mensaje = json && typeof json === 'object' && typeof (json as { error?: unknown }).error === 'string'
          ? (json as { error: string }).error
          : 'No se pudo generar la propuesta.';
        toast.error(mensaje);
        return;
      }
      if (!alienacionesData || !primero || !segundo) {
        registrarFalloCliente({
          motivo: 'la pantalla no tiene los dos equipos del partido',
          url: response.url,
          status: response.status,
          cuerpo: json,
        });
        toast.error('No se pudo generar la propuesta.');
        return;
      }
      const titulares = titularesDe(alienacionesData.data.alineaciones ?? []);
      const idsPropuesta = propuesta.equipos.flatMap((lado) => lado.jugadores);
      const idsJugador = titulares.flatMap((fila) => {
        const id = jugadorIdDe(fila);
        return id == null ? [] : [id];
      });
      const idsFila = titulares.flatMap((fila) => {
        const id = typeof fila.id === 'number' ? fila.id : [];
        return typeof id === 'number' ? [id] : [];
      });
      const fuera = idsFueraDeLista(idsPropuesta, [...idsJugador, ...idsFila]);
      const reparto = repartirPropuesta(titulares, propuesta.equipos);
      const asignados = (reparto.porEquipo.get(primero.id)?.length ?? 0) + (reparto.porEquipo.get(segundo.id)?.length ?? 0);
      if (asignados === 0 && titulares.length > 0) {
        registrarFalloCliente({
          motivo: `ningún id de la propuesta está entre los inscritos; fuera=${fuera.join(',')}; jugadores=${idsJugador.join(',')}; filas=${idsFila.join(',')}`,
          url: response.url,
          status: response.status,
          cuerpo: json,
        });
      }
      setLadoPrimero(reparto.porEquipo.get(primero.id) ?? []);
      setLadoSegundo(reparto.porEquipo.get(segundo.id) ?? []);
      setAvailablePlayers(reparto.sinAsignar);
      setHistorialDisponible(propuesta.historialDisponible);
      setCompaneros(propuesta.historialDisponible ? propuesta.companeros : null);
      setAvisosRemotos(propuesta.avisos);
      setPropuestaLista(true);
      setTotalPropuestas(propuesta.total);
      setVista(propuesta.indice - 1);
      setRepartos((prev) => {
        const siguiente = prev.slice();
        siguiente[propuesta.indice - 1] = {
          lados: propuesta.equipos.map((lado) => ({ id: lado.id, jugadores: lado.jugadores })),
        };
        return siguiente;
      });
      setRetocadoAMano(false);
    } catch (error) {
      registrarFalloCliente({
        error,
        url: `/api/partidos/${partidoId}/propuesta-equipos?semilla=${semilla}`,
        motivo: 'excepción al generar',
      });
      toast.error('No se pudo generar la propuesta.');
    } finally {
      setGenerando(false);
    }
  }

  const mostrarReparto = (indiceVista: number) => {
    const reparto = repartos[indiceVista];
    if (!reparto) return;
    aplicarPropuesta(reparto.lados);
    setVista(indiceVista);
  }

  const pedirGeneracion = (semilla: number) => {
    if (generando || buttonDisabled) return;
    if (retocadoAMano && ladoPrimero.length + ladoSegundo.length > 0) {
      setAccionPendiente({ tipo: 'generar', semilla });
      setReemplazoAbierto(true);
      return;
    }
    void generar(semilla);
  }

  const pedirVista = (indiceVista: number) => {
    if (generando || buttonDisabled) return;
    if (indiceVista < 0 || indiceVista >= repartos.length) return;
    if (retocadoAMano && ladoPrimero.length + ladoSegundo.length > 0) {
      setAccionPendiente({ tipo: 'vista', vista: indiceVista });
      setReemplazoAbierto(true);
      return;
    }
    mostrarReparto(indiceVista);
  }

  const cancelarReemplazo = () => {
    setReemplazoAbierto(false);
    setAccionPendiente(null);
  }

  const confirmarReemplazo = () => {
    const accion = accionPendiente;
    cancelarReemplazo();
    if (!accion) return;
    if (accion.tipo === 'generar') void generar(accion.semilla);
    else mostrarReparto(accion.vista);
  }

  useEffect(() => {
    if (!listo || !grupoCtx?.listo) return;
    if (!session) router.push('/acceso-jugadores');
    else if (!autorizado) router.push(href('/mi-perfil'));
  }, [listo, grupoCtx?.listo, session, autorizado, router, href]);

  useEffect(() => {
    getAlineacionesData(partidoId);
    void cargarFichas();
  }, [getAlineacionesData, cargarFichas, partidoId]);

  const orderedPlayers = titularesDe(alienacionesData?.data.alineaciones ?? []);
  const puedeGenerar = puedeGenerarAutomaticamente(orderedPlayers.length);
  const propuesta = totalPropuestas > 0
    ? { indice: vista + 1, total: totalPropuestas, vistas: repartos.length }
    : null;
  const flechas = flechasPropuesta(vista, repartos.length);
  const jugadoresEquilibrio = useMemo(
    () => orderedPlayers.map((alineacion) => aJugadorEquilibrio(alineacion, fichas)),
    [orderedPlayers, fichas],
  );
  const avisosLocales = useMemo(
    () => (fichasCargadas ? avisosDePlantilla(jugadoresEquilibrio) : null),
    [fichasCargadas, jugadoresEquilibrio],
  );
  const avisos = avisosLocales ?? avisosRemotos ?? [];
  const notas = useMemo(() => {
    if (!propuestaLista || !historialDisponible || !companeros) return [];
    return notasDeEquipos(
      jugadoresEquilibrio,
      ladoPrimero.map((alineacion) => alineacion.jugador.id),
      ladoSegundo.map((alineacion) => alineacion.jugador.id),
      companeros,
    );
  }, [propuestaLista, historialDisponible, companeros, jugadoresEquilibrio, ladoPrimero, ladoSegundo]);

  const mediaRosa = mediaDe(ladoPrimero, fichas, fichasCargadas);
  const mediaAmarillo = mediaDe(ladoSegundo, fichas, fichasCargadas);
  const parejos = mediaRosa != null && mediaAmarillo != null
    ? etiquetaEquilibrio(mediaRosa, mediaAmarillo) === ETIQUETA_MUY_PAREJOS
    : null;

  const sinAsignar = orderedPlayers.filter((player) => {
    const lado = getPlayerList(player.id);
    return lado !== primero?.id && lado !== segundo?.id;
  });
  const listaPrimero = primero ? orderedPlayers.filter((player) => getPlayerList(player.id) === primero.id) : [];
  const listaSegundo = segundo ? orderedPlayers.filter((player) => getPlayerList(player.id) === segundo.id) : [];

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col p-4">
      { loading ? (
        <>
          <h1 data-testid="armar-equipos-heading" className="mb-3 text-center font-poppins text-xl font-bold text-foreground">Armar Equipos</h1>
          <div className="space-y-3">
            <Skeleton className="h-10 w-full rounded-lg" />
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
          </div>
        </>
      ) :
      (
        <>
        <div className="sticky top-[59px] z-10 -mx-4 -mt-4 flex flex-col gap-2 border-b border-border bg-background/95 px-4 pb-2 pt-4 backdrop-blur-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h1 data-testid="armar-equipos-heading" className="font-poppins text-xl font-bold text-foreground">Armar Equipos</h1>
              {avisoPendientes ? (
                <p data-testid="armar-equipos-pendientes" className="text-xs text-muted-foreground">
                  {avisoPendientes}
                </p>
              ) : null}
            </div>
            <div className="flex shrink-0 gap-2">
              <Button
                data-testid="armar-equipos-reset-button"
                variant="outline"
                size="sm"
                disabled={buttonDisabled}
                onClick={resetTeams}
              >
                Borrar
              </Button>
              <Button
                data-testid="armar-equipos-confirm-button"
                size="sm"
                disabled={availablePlayers.length !== 0 || buttonDisabled}
                onClick={confirmTeams}
              >
                Guardar equipos
              </Button>
            </div>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="w-full"
            data-testid="armar-equipos-generar-button"
            aria-busy={generando}
            aria-describedby={!puedeGenerar ? 'armar-equipos-aviso-cupo' : undefined}
            disabled={!puedeGenerar || generando || buttonDisabled}
            onClick={() => pedirGeneracion(0)}
          >
            {generando ? 'Generando…' : 'Generar automáticamente'}
          </Button>
          {puedeGenerar && propuesta ? (
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-8"
                  data-testid="armar-equipos-propuesta-anterior"
                  aria-label="Propuesta anterior"
                  disabled={generando || buttonDisabled || !flechas.anterior}
                  onClick={() => pedirVista(vista - 1)}
                >
                  ‹
                </Button>
                <p data-testid="armar-equipos-propuesta-contador" className="min-w-32 text-center text-xs font-medium text-muted-foreground">
                  {textoContadorPropuesta(propuesta.indice, propuesta.total)}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-8"
                  data-testid="armar-equipos-propuesta-siguiente"
                  aria-label="Propuesta siguiente"
                  disabled={generando || buttonDisabled || !flechas.siguiente}
                  onClick={() => pedirVista(vista + 1)}
                >
                  ›
                </Button>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-auto w-full whitespace-normal py-1.5 text-center"
                data-testid="armar-equipos-otra-propuesta-button"
                disabled={generando || buttonDisabled || propuesta.vistas >= propuesta.total}
                onClick={() => pedirGeneracion(propuesta.vistas)}
              >
                {textoOtraPropuesta(propuesta.vistas, propuesta.total)}
              </Button>
            </div>
          ) : null}
          {puedeGenerar ? null : (
            <p id="armar-equipos-aviso-cupo" data-testid="armar-equipos-aviso-cupo" className="text-center text-xs text-muted-foreground">
              {AVISO_CUPO}
            </p>
          )}
          <div data-testid="armar-equipos-summary" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs font-semibold">
            <span data-testid="armar-equipos-count-disponibles" className="text-muted-foreground">Sin asignar {availablePlayers.length}</span>
            {equipos.map((equipo) => {
              const cantidad = equipo.id === primero?.id ? ladoPrimero.length : ladoSegundo.length;
              return (
                <span
                  key={equipo.id}
                  data-testid="armar-equipos-count"
                  data-equipo-id={equipo.id}
                  style={{ color: colorTexto(equipo.color) }}
                >
                  {equipo.nombre} {cantidad}/8
                </span>
              );
            })}
            {parejos != null ? <PillEquilibrio parejos={parejos} /> : null}
          </div>
        </div>

        <div className="flex flex-col gap-3 pt-3">
          <AvisosArmado avisos={avisos} sinHistorial={historialDisponible === false} />
          {propuestaLista ? <BloquePorQue notas={notas} semilla={vista} /> : null}
          {sinAsignar.map((player) => (
            <PlayerRow
              key={player.id}
              alineacion={player}
              ficha={fichas.get(player.jugador.id) ?? null}
              team={getPlayerList(player.id)}
              equipos={equipos}
              llenos={{
                [primero?.id ?? 0]: ladoPrimero.length >= 8,
                [segundo?.id ?? 0]: ladoSegundo.length >= 8,
              }}
              onAssign={assignPlayer}
            />
          ))}
          {primero && listaPrimero.length > 0 ? (
            <ResumenDeEquipo
              testId="armar-equipos-seccion"
              equipoId={primero.id}
              testIdPuestos="armar-equipos-puestos"
              testIdNivel="armar-equipos-nivel-medio"
              nombre={primero.nombre}
              color={primero.color}
              camiseta={primero.camiseta}
              puestos={textoPuestos(recuentoPuestos(listaPrimero.map((player) => fichas.get(player.jugador.id)?.posicion)))}
              nivelMedio={mediaRosa == null ? '—' : textoNivelMedio(mediaRosa)}
            >
              {listaPrimero.map((player) => (
                <PlayerRow
                  key={player.id}
                  alineacion={player}
                  ficha={fichas.get(player.jugador.id) ?? null}
                  team={primero.id}
                  equipos={equipos}
                  llenos={{
                    [primero.id]: ladoPrimero.length >= 8,
                    [segundo?.id ?? 0]: ladoSegundo.length >= 8,
                  }}
                  onAssign={assignPlayer}
                />
              ))}
            </ResumenDeEquipo>
          ) : null}
          {segundo && listaSegundo.length > 0 ? (
            <ResumenDeEquipo
              testId="armar-equipos-seccion"
              equipoId={segundo.id}
              testIdPuestos="armar-equipos-puestos"
              testIdNivel="armar-equipos-nivel-medio"
              nombre={segundo.nombre}
              color={segundo.color}
              camiseta={segundo.camiseta}
              puestos={textoPuestos(recuentoPuestos(listaSegundo.map((player) => fichas.get(player.jugador.id)?.posicion)))}
              nivelMedio={mediaAmarillo == null ? '—' : textoNivelMedio(mediaAmarillo)}
            >
              {listaSegundo.map((player) => (
                <PlayerRow
                  key={player.id}
                  alineacion={player}
                  ficha={fichas.get(player.jugador.id) ?? null}
                  team={segundo.id}
                  equipos={equipos}
                  llenos={{
                    [primero?.id ?? 0]: ladoPrimero.length >= 8,
                    [segundo.id]: ladoSegundo.length >= 8,
                  }}
                  onAssign={assignPlayer}
                />
              ))}
            </ResumenDeEquipo>
          ) : null}
          {orderedPlayers.length === 0 && (
            <p className="py-4 text-center text-sm text-muted-foreground">No hay jugadores convocados para este partido.</p>
          )}
        </div>
        <DialogReemplazarEquipos
          abierto={reemplazoAbierto}
          onCancelar={cancelarReemplazo}
          onConfirmar={confirmarReemplazo}
        />
        </>
      )}
    </main>
  )
}

function titularesDe(alineaciones: Alineacion[]) {
  return alineaciones.filter((item) => (item.estado ?? 'titular') === 'titular');
}

function aJugadorEquilibrio(alineacion: Alineacion, fichas: Map<number, FichaEquipo>): JugadorEquilibrio {
  const ficha = fichas.get(alineacion.jugador.id);
  return {
    id: alineacion.jugador.id,
    nombre: alineacion.jugador.nombre,
    posicion: ficha?.posicion ?? null,
    nivel: ficha?.nivel ?? null,
  };
}

function mediaDe(equipo: Alineacion[], fichas: Map<number, FichaEquipo>, fichasCargadas: boolean): number | null {
  if (!fichasCargadas || equipo.length === 0) return null;
  return mediaNivel(equipo.map((alineacion) => valorNivel(fichas.get(alineacion.jugador.id)?.nivel)));
}

function PlayerRow({
  alineacion,
  ficha,
  team,
  equipos,
  llenos,
  onAssign,
}: {
  alineacion: Alineacion;
  ficha: FichaEquipo | null;
  team: number | "available" | null;
  equipos: EquipoConColor[];
  llenos: Record<number, boolean>;
  onAssign: (alineacionId: number, equipoId: number) => void;
}) {
  const activo = equipos.find((equipo) => equipo.id === team) ?? null;
  return (
    <div
      data-testid="armar-equipos-player-row"
      data-jugador-id={alineacion.jugador.id}
      className="flex items-center gap-2 scroll-mt-56 rounded-lg border border-border bg-white p-2 transition-colors"
      style={activo ? { borderLeftWidth: 2, borderLeftColor: activo.color } : undefined}
    >
      <div className="size-9 shrink-0 overflow-hidden rounded-full bg-muted ring-1 ring-border">
        <JugadorImage
          avatarImage={alineacion.jugador.avatar_image}
          alt="User Avatar"
          width={36}
          height={36}
          className="object-cover"
        />
      </div>
      <div className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-foreground">{alineacion.jugador.nombre}</span>
        <MetaJugador posicion={ficha?.posicion ?? null} nivel={ficha?.nivel ?? null} />
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {equipos.map((equipo) => (
          <button
            key={equipo.id}
            type="button"
            data-testid="armar-equipos-assign"
            data-equipo-id={equipo.id}
            aria-pressed={team === equipo.id}
            aria-label={`Asignar a ${alineacion.jugador.nombre} al equipo ${equipo.nombre}`}
            disabled={team !== equipo.id && Boolean(llenos[equipo.id])}
            onClick={() => onAssign(alineacion.id, equipo.id)}
            className={cn(
              "flex size-9 items-center justify-center rounded-full border-2 transition disabled:cursor-not-allowed disabled:opacity-60",
              team === equipo.id ? "" : "border-transparent bg-muted",
            )}
            style={team === equipo.id ? {
              borderColor: colorTexto(equipo.color),
              background: fondoSuaveEquipo(equipo.color),
            } : undefined}
          >
            <CamisetaEquipo nombre={equipo.nombre} color={equipo.color} camiseta={equipo.camiseta} size={18} />
          </button>
        ))}
      </div>
    </div>
  )
}
