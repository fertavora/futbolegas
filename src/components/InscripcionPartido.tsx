'use client';

import { useCallback, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { XCircleIcon } from '@heroicons/react/24/outline';
import SelectorEstadoInscripcion from '@/components/SelectorEstadoInscripcion';
import { toast } from 'sonner';
import { useSesionCuenta } from '@/components/SesionCuenta';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import { puedeEditarGrupo } from '@/lib/grupo';
import { cupoTitularesDeGrupo, textoCupoLleno } from '@/lib/cupoTitulares';
import { useAnchoLg } from '@/hooks/useAnchoLg';
import {
  ETIQUETA_ESTADO,
  encabezadoInscripcion,
  inscripcionAbierta,
  rotuloProximoPartido,
  type EstadoInscripcion,
} from '@/lib/inscripcionPartido';
import type { Alineacion } from '@/types/Alineacion';
import { avisoDeEquipo, equiposEstanArmados } from '@/lib/equiposArmados';
import { toastCupoTitulares } from '@/lib/altaJugadorPartido';
import { TEXTO_CONFIRMAR_TITULAR, TOAST_TITULAR_CONFIRMADO, textoPromovido } from '@/lib/titularPendiente';
import { colorTexto, fondoSuaveEquipo } from '@/lib/colorEquipo';
import CampoPartido from '@/components/CampoPartido';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import JugadorImage from '@/components/JugadorImage';

const TOAST: Record<EstadoInscripcion, string> = {
  titular: 'Apuntado como titular',
  suplente: 'Apuntado como suplente',
  baja: 'Te has dado de baja',
};

type RespuestaInscripcion = {
  ok?: boolean;
  code?: string;
  estado?: EstadoInscripcion;
  estadoAnterior?: EstadoInscripcion | null;
  notificacion?: boolean;
  destinatarios?: number;
};

function estadoDe(alineacion: Alineacion): EstadoInscripcion {
  if (alineacion.estado === 'suplente' || alineacion.estado === 'baja' || alineacion.estado === 'titular') {
    return alineacion.estado;
  }
  return 'titular';
}

function FilaJugador({
  alineacion,
  mia,
  orden,
  onQuitar,
  onPromover,
  cupoLleno = false,
  promoviendo = false,
}: {
  alineacion: Alineacion;
  mia: boolean;
  orden?: number;
  onQuitar?: (alineacion: Alineacion) => void;
  onPromover?: (alineacion: Alineacion) => void;
  cupoLleno?: boolean;
  promoviendo?: boolean;
}) {
  return (
    <div
      data-testid="fila-inscripcion"
      data-jugador-id={alineacion.jugador.id}
      data-tu={mia ? 'true' : 'false'}
      className={cn(
        'flex items-center gap-3 rounded-lg px-2 py-1.5',
        mia ? 'bg-primary/10 ring-1 ring-primary/30' : 'hover:bg-muted/60',
      )}
    >
      {orden !== undefined ? (
        <span data-testid="orden-suplente" className="w-5 text-center text-xs font-semibold text-muted-foreground">{orden}</span>
      ) : (
        <span className="w-5 text-center text-xs font-semibold text-muted-foreground">{alineacion.jugador.dorsal}</span>
      )}
      <div className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted ring-1 ring-border">
        <JugadorImage
          avatarImage={alineacion.jugador.avatar_image}
          alt=""
          width={32}
          height={32}
          className="object-contain"
        />
      </div>
      <span className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium text-foreground">
        <span className="truncate">
          {alineacion.jugador.nombre}
          {mia ? <span className="ml-2 text-xs font-semibold text-primary">Tú</span> : null}
        </span>
        {alineacion.pendiente_confirmacion ? (
          <span
            data-testid="marca-a-confirmar"
            className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-900 dark:bg-amber-950/60 dark:text-amber-200"
          >
            A confirmar
          </span>
        ) : null}
      </span>
      {onPromover || onQuitar ? (
        <span className="flex shrink-0 items-center gap-3">
          {onPromover ? (
            <button
              type="button"
              data-testid="promover-titular"
              disabled={cupoLleno || promoviendo}
              aria-label={`Pasar a ${alineacion.jugador.nombre} a titular`}
              onClick={() => onPromover(alineacion)}
              className="min-h-11 rounded-lg border border-amber-500 px-2 text-xs font-semibold text-amber-900 outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:text-amber-200"
            >
              A titular
            </button>
          ) : null}
          {onQuitar ? (
            <button
              type="button"
              data-testid="quitar-jugador-partido"
              aria-label={`Quitar a ${alineacion.jugador.nombre}`}
              onClick={() => onQuitar(alineacion)}
              className="text-destructive/80 transition-colors hover:text-destructive"
            >
              <XCircleIcon className="size-5" />
            </button>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}

export default function InscripcionPartido({
  partidoId,
  fecha,
  temporadaNombre,
  alineaciones,
  onChanged,
  onQuitar,
  fechaTestId = 'inscripcionFecha',
  horaTestId = 'inscripcionHora',
  accionesAdmin,
  accionArmar,
  columnasEscritorio = false,
  equipo1 = null,
  equipo2 = null,
}: {
  partidoId: number;
  fecha: string;
  temporadaNombre?: string | null;
  alineaciones: Alineacion[];
  onChanged: () => void;
  onQuitar?: (alineacion: Alineacion) => void;
  fechaTestId?: string;
  horaTestId?: string;
  accionesAdmin?: ReactNode;
  accionArmar?: ReactNode;
  /** En /proximoPartido, a partir de lg: inscritos a la izquierda y cancha a la derecha. */
  columnasEscritorio?: boolean;
  equipo1?: { id: number; nombre: string; color?: string | null; camiseta?: string | null } | null;
  equipo2?: { id: number; nombre: string; color?: string | null; camiseta?: string | null } | null;
}) {
  const anchoLg = useAnchoLg();
  const pathname = usePathname();
  const { listo: sesionLista, session, perfil } = useSesionCuenta();
  const grupoCtx = useGrupoOpcional();
  const admin = puedeEditarGrupo(grupoCtx);
  const cupoTitulares = cupoTitularesDeGrupo(grupoCtx?.grupo?.cupo_titulares);
  const haySesion = Boolean(session);
  const miJugadorId = perfil?.id ?? null;
  const abierta = inscripcionAbierta(fecha);
  const encabezado = encabezadoInscripcion(fecha);
  const [guardando, setGuardando] = useState(false);
  const [promoviendoId, setPromoviendoId] = useState<number | null>(null);
  const [confirmarBaja, setConfirmarBaja] = useState(false);
  const [choque, setChoque] = useState(false);
  const [bajasAbiertas, setBajasAbiertas] = useState(false);

  const grupos = useMemo(() => {
    const titulares = alineaciones.filter((fila) => estadoDe(fila) === 'titular')
      .sort((a, b) => a.jugador.dorsal - b.jugador.dorsal || a.jugador.nombre.localeCompare(b.jugador.nombre, 'es'));
    const suplentes = alineaciones.filter((fila) => estadoDe(fila) === 'suplente')
      .sort((a, b) => (a.orden_llegada ?? Number.MAX_SAFE_INTEGER) - (b.orden_llegada ?? Number.MAX_SAFE_INTEGER) || a.id - b.id);
    const bajas = alineaciones.filter((fila) => estadoDe(fila) === 'baja')
      .sort((a, b) => a.jugador.nombre.localeCompare(b.jugador.nombre, 'es'));
    return { titulares, suplentes, bajas };
  }, [alineaciones]);

  const mia = alineaciones.find((fila) => fila.jugador.id === miJugadorId) ?? null;
  const miEstado = mia ? estadoDe(mia) : null;
  const guardados = equipo1 != null && equipo2 != null && equiposEstanArmados(
    alineaciones.map((fila) => ({ estado: fila.estado, equipoId: fila.equipo?.id ?? null })),
  );
  const aviso = guardados && equipo1 && equipo2 && mia
    ? avisoDeEquipo({
      guardados,
      estado: mia.estado,
      equipoId: mia.equipo?.id ?? null,
      equipos: [equipo1, equipo2].map((equipo) => ({
        id: equipo.id,
        nombre: equipo.nombre,
        color: equipo.color ?? '',
      })),
    })
    : null;
  const anillo = aviso?.tono === 'equipo' ? aviso.color : null;
  const armarALaDerecha = columnasEscritorio && anchoLg && !guardados && Boolean(accionArmar);
  const mostrarListas = !guardados || (columnasEscritorio && anchoLg);
  const cupoLleno = grupos.titulares.length >= cupoTitulares;
  const titularBloqueado = cupoLleno && miEstado !== 'titular';

  const guardar = useCallback(async (estado: EstadoInscripcion, exito?: string) => {
    setGuardando(true);
    try {
      const respuesta = await fetch(`/api/partidos/${partidoId}/inscripcion`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ estado }),
      });
      const cuerpo = await respuesta.json().catch(() => null) as RespuestaInscripcion | null;
      if (respuesta.status === 409 || cuerpo?.code === 'cupo_titulares') {
        setChoque(true);
        onChanged();
        return;
      }
      if (!respuesta.ok) {
        toast.error(respuesta.status === 403 ? 'La inscripción ya está cerrada' : 'No se pudo guardar tu estado');
        onChanged();
        return;
      }
      setChoque(false);
      setConfirmarBaja(false);
      toast.success(exito ?? TOAST[estado], { id: 'inscripcion-estado' });
      onChanged();
    } catch {
      toast.error('No se pudo guardar tu estado');
    } finally {
      setGuardando(false);
    }
  }, [onChanged, partidoId]);

  const promover = useCallback(async (alineacion: Alineacion) => {
    if (promoviendoId !== null || cupoLleno) return;
    setPromoviendoId(alineacion.id);
    try {
      const respuesta = await fetch(`/api/partidos/${partidoId}/alineaciones/${alineacion.jugador.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ accion: 'promover_titular' }),
      });
      const cuerpo = await respuesta.json().catch(() => null) as { code?: string } | null;
      if (respuesta.status === 409 && cuerpo?.code === 'cupo_titulares') {
        toast.error(toastCupoTitulares(cupoTitulares));
        onChanged();
        return;
      }
      if (!respuesta.ok) {
        toast.error('No se pudo pasar a titular');
        onChanged();
        return;
      }
      toast.success(textoPromovido(alineacion.jugador.nombre));
      onChanged();
    } catch {
      toast.error('No se pudo pasar a titular');
    } finally {
      setPromoviendoId(null);
    }
  }, [cupoLleno, cupoTitulares, onChanged, partidoId, promoviendoId]);

  const elegir = (estado: EstadoInscripcion) => {
    if (guardando || !abierta || miJugadorId === null) return;
    if (estado === 'titular' && titularBloqueado) return;
    if (estado === miEstado) return;
    if (miEstado === 'titular' && estado === 'baja') {
      setConfirmarBaja(true);
      return;
    }
    void guardar(estado);
  };

  const siguiente = `${pathname || `/partidoDetalle/${partidoId}`}`;
  const enlaceAcceso = `/acceso-jugadores?next=${encodeURIComponent(siguiente)}`;
  const quitar = admin && onQuitar ? onQuitar : undefined;

  return (
    <section data-testid="inscripcion-partido" data-abierta={abierta ? 'true' : 'false'} data-sesion-lista={sesionLista ? 'true' : 'false'} className="space-y-4">
      <div data-testid="encabezado-partido" className="space-y-1.5 text-center">
        <p data-testid="encabezado-kicker" className="text-xs font-medium text-muted-foreground">
          {rotuloProximoPartido(temporadaNombre)}
        </p>
        <p className="text-xl font-bold leading-tight text-foreground" data-testid={fechaTestId}>
          {encabezado ? (
            <>
              {encabezado.fechaTexto}
              {' · '}
              <span data-testid={horaTestId}>{encabezado.hora}</span>
            </>
          ) : (
            <span data-testid={horaTestId}>{fecha}</span>
          )}
        </p>
        <p className="flex justify-center">
          <span
            data-testid="etiqueta-inscripcion"
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium',
              abierta
                ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                : 'bg-muted text-muted-foreground',
            )}
          >
            <span
              aria-hidden
              className={cn(
                'size-1.5 shrink-0 rounded-full',
                abierta ? 'bg-emerald-500' : 'bg-neutral-400',
              )}
            />
            {encabezado?.etiqueta}
          </span>
        </p>
      </div>

      <div
        data-testid={columnasEscritorio ? 'rejilla-proximo' : undefined}
        className={cn(columnasEscritorio && 'lg:grid lg:grid-cols-12 lg:gap-6')}
      >
      {guardados && equipo1 && equipo2 ? (
        <div
          data-testid={columnasEscritorio ? 'columna-cancha' : undefined}
          role={columnasEscritorio ? 'region' : undefined}
          aria-label={columnasEscritorio ? 'Cancha' : undefined}
          className={cn(columnasEscritorio && 'lg:col-span-7 lg:col-start-6 lg:row-start-1 lg:sticky lg:top-4 lg:self-start')}
        >
        <div data-testid="equipos-armados" className="space-y-3">
          {aviso ? (
            <p
              data-testid="aviso-equipo"
              data-tono={aviso.tono}
              data-color={aviso.color ?? ''}
              className={cn(
                'rounded-xl px-4 py-3 text-center text-base font-semibold',
                aviso.tono === 'suplente' && 'bg-muted text-foreground',
              )}
              style={aviso.tono === 'equipo' && aviso.color ? {
                background: fondoSuaveEquipo(aviso.color),
                color: colorTexto(aviso.color),
                borderLeft: `4px solid ${aviso.color}`,
              } : undefined}
            >
              {aviso.texto}
            </p>
          ) : null}
          <CampoPartido
            equipo1Id={equipo1.id}
            equipo2Id={equipo2.id}
            equipo1Nombre={equipo1.nombre}
            equipo2Nombre={equipo2.nombre}
            equipo1Color={equipo1.color}
            equipo1Camiseta={equipo1.camiseta}
            equipo2Color={equipo2.color}
            equipo2Camiseta={equipo2.camiseta}
            jugadores1={grupos.titulares.filter((fila) => fila.equipo?.id === equipo1.id).map((fila) => fila.jugador)}
            jugadores2={grupos.titulares.filter((fila) => fila.equipo?.id === equipo2.id).map((fila) => fila.jugador)}
            destacadoId={anillo ? miJugadorId : null}
            anillo={anillo}
          />
          <div data-testid="suplentes-campo" className={cn('space-y-1', columnasEscritorio && 'lg:hidden')}>
            <p className="px-1 text-sm font-semibold text-foreground">Suplentes</p>
            {grupos.suplentes.length === 0 ? (
              <p className="px-1 text-sm text-muted-foreground">No hay suplentes</p>
            ) : grupos.suplentes.map((fila) => (
              <div
                key={fila.id}
                data-testid="suplente-campo"
                data-jugador-id={fila.jugador.id}
                className={cn(
                  'flex items-center justify-between rounded-lg px-2 py-1.5 text-sm',
                  fila.jugador.id === miJugadorId && 'bg-muted font-semibold',
                )}
              >
                <span>{fila.jugador.nombre}</span>
                <span className="text-xs text-muted-foreground">{fila.jugador.dorsal}</span>
              </div>
            ))}
          </div>
        </div>
        </div>
      ) : columnasEscritorio ? (
        <div
          data-testid="columna-cancha"
          role="region"
          aria-label="Cancha"
          className="hidden lg:col-span-7 lg:col-start-6 lg:row-start-1 lg:block lg:sticky lg:top-4 lg:self-start"
        >
          <div
            data-testid="cancha-vacia"
            className="flex min-h-64 flex-col items-center justify-center gap-4 rounded-xl border border-dashed border-border bg-muted/30 px-6 py-10 text-center"
          >
            <p data-testid="aviso-equipos-sin-armar" className="text-sm text-muted-foreground">
              Aún no se han armado los equipos
            </p>
            {armarALaDerecha ? accionArmar : null}
          </div>
        </div>
      ) : null}

      <div
        data-testid={columnasEscritorio ? 'columna-inscripciones' : undefined}
        role={columnasEscritorio ? 'region' : undefined}
        aria-label={columnasEscritorio ? 'Inscripciones' : undefined}
        className={cn(
          'space-y-4',
          columnasEscritorio && 'lg:col-span-5 lg:col-start-1 lg:row-start-1 lg:mt-0',
          guardados && (accionesAdmin || accionArmar) && 'mt-4',
        )}
      >
      {!guardados ? (!sesionLista ? (
        <div data-testid="tu-estado-cargando" className="h-14 animate-pulse rounded-xl bg-muted" />
      ) : !haySesion ? (
        <div data-testid="entrar-apuntarte" className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-center">
          <p className="text-sm text-muted-foreground">Entra con tu cuenta para elegir titular, suplente o baja.</p>
          <Button asChild variant="outline" className="mt-3 min-h-12">
            <Link data-testid="entrar-para-apuntarte" href={enlaceAcceso}>Entrar para apuntarte</Link>
          </Button>
        </div>
      ) : miJugadorId === null && admin ? null : miJugadorId === null ? (
        <div data-testid="sin-ficha" className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-center text-sm text-muted-foreground">
          Tu cuenta no tiene una ficha de jugador vinculada.
        </div>
      ) : !abierta ? (
        <div data-testid="estado-solo-lectura" className="rounded-xl border border-border bg-card px-4 py-3">
          <p className="text-xs font-medium text-muted-foreground">Tu estado</p>
          <p className="mt-1 text-base font-semibold text-foreground">
            {miEstado ? ETIQUETA_ESTADO[miEstado] : 'No llegaste a apuntarte'}
          </p>
        </div>
      ) : (
        <div data-testid="tu-estado" className="space-y-2">
          {mia && estadoDe(mia) === 'titular' && mia.pendiente_confirmacion ? (
            <div data-testid="confirmar-titular-banner" className="space-y-3 rounded-xl border border-amber-500 bg-amber-50 p-3 dark:bg-amber-950/40">
              <p className="text-sm font-medium text-amber-950 dark:text-amber-100">{TEXTO_CONFIRMAR_TITULAR}</p>
              <div className="flex flex-col gap-2">
                <Button
                  type="button"
                  data-testid="confirmar-titular"
                  className="min-h-12"
                  disabled={guardando}
                  onClick={() => void guardar('titular', TOAST_TITULAR_CONFIRMADO)}
                >
                  Confirmar titular
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  data-testid="no-puedo-jugar"
                  className="min-h-12"
                  disabled={guardando}
                  onClick={() => void guardar('baja')}
                >
                  No puedo jugar
                </Button>
              </div>
            </div>
          ) : null}
          <p className="text-sm font-semibold text-foreground">Tu estado</p>
          <SelectorEstadoInscripcion
            value={miEstado}
            onChange={elegir}
            titularBloqueado={titularBloqueado}
            ariaLabel="Tu estado"
            busy={guardando}
            disabled={guardando || !abierta || miJugadorId === null}
          />
          {titularBloqueado ? (
            <p data-testid="nota-cupo-lleno" className="text-xs text-muted-foreground">
              {textoCupoLleno(cupoTitulares)}. Puedes apuntarte como suplente
            </p>
          ) : null}
          {choque ? (
            <div data-testid="aviso-ultima-plaza" role="status" className="space-y-2 rounded-xl border border-border bg-muted/50 p-3">
              <p className="text-sm text-foreground">Se acaba de cubrir la última plaza de titular</p>
              <Button
                type="button"
                data-testid="apuntarme-suplente"
                className="min-h-12 w-full"
                disabled={guardando}
                onClick={() => void guardar('suplente')}
              >
                Apuntarme como suplente
              </Button>
            </div>
          ) : null}
        </div>
      )) : null}

      {(accionesAdmin || (accionArmar && !armarALaDerecha)) ? (
        <div className={cn('mt-2 flex flex-wrap justify-center gap-2', columnasEscritorio && 'lg:justify-start')}>
          {accionesAdmin}
          {!armarALaDerecha ? accionArmar : null}
        </div>
      ) : null}

      {mostrarListas ? <div data-testid="inscripcion-listas" className="space-y-3">
        <div>
          <div className="mb-1 flex items-center justify-between gap-3">
            <p data-testid="resumen-titulares" className="text-sm font-semibold text-foreground">
              Titulares {grupos.titulares.length}/{cupoTitulares}
            </p>
            <p className="text-xs text-muted-foreground">
              <span data-testid="resumen-suplentes">Suplentes ({grupos.suplentes.length})</span>
              {' · '}
              <span data-testid="resumen-bajas">Bajas ({grupos.bajas.length})</span>
            </p>
          </div>
          <div
            data-testid="barra-cupo"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={cupoTitulares}
            aria-valuenow={Math.min(grupos.titulares.length, cupoTitulares)}
            aria-label={`Titulares ${grupos.titulares.length} de ${cupoTitulares}`}
            className="h-2 overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full bg-emerald-600 dark:bg-emerald-500"
              style={{ width: `${Math.min(100, (grupos.titulares.length / cupoTitulares) * 100)}%` }}
            />
          </div>
        </div>

        <div data-testid="lista-titulares" className="space-y-1">
          {grupos.titulares.length === 0 ? (
            <p className="px-1 text-sm text-muted-foreground">Nadie se ha apuntado como titular</p>
          ) : grupos.titulares.map((fila) => (
            <FilaJugador
              key={fila.id}
              alineacion={fila}
              mia={fila.jugador.id === miJugadorId}
              onQuitar={quitar}
            />
          ))}
        </div>

        <div data-testid="lista-suplentes" className="space-y-1">
          <p className="px-1 text-sm font-semibold text-foreground">Suplentes</p>
          {grupos.suplentes.length === 0 ? (
            <p className="px-1 text-sm text-muted-foreground">No hay suplentes</p>
          ) : grupos.suplentes.map((fila, indice) => (
            <FilaJugador
              key={fila.id}
              alineacion={fila}
              mia={fila.jugador.id === miJugadorId}
              orden={indice + 1}
              onQuitar={quitar}
              onPromover={admin ? promover : undefined}
              cupoLleno={cupoLleno}
              promoviendo={promoviendoId === fila.id}
            />
          ))}
        </div>

        {grupos.bajas.length === 0 ? (
          <p data-testid="sin-bajas" className="px-1 text-sm text-muted-foreground">No hay bajas</p>
        ) : (
          <div>
            <button
              type="button"
              data-testid="ver-bajas"
              aria-expanded={bajasAbiertas}
              onClick={() => setBajasAbiertas((abierto) => !abierto)}
              className="flex min-h-12 w-full items-center justify-between rounded-xl px-1 text-left text-sm font-semibold text-foreground outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              Ver bajas ({grupos.bajas.length})
              <span className="text-xs font-medium text-muted-foreground">{bajasAbiertas ? 'Ocultar' : 'Mostrar'}</span>
            </button>
            {bajasAbiertas ? (
              <div data-testid="lista-bajas" className="space-y-1">
                {grupos.bajas.map((fila) => (
                  <FilaJugador
                    key={fila.id}
                    alineacion={fila}
                    mia={fila.jugador.id === miJugadorId}
                    onQuitar={quitar}
                  />
                ))}
              </div>
            ) : null}
          </div>
        )}
      </div> : null}
      </div>
      </div>

      <Sheet open={confirmarBaja} onOpenChange={setConfirmarBaja}>
        <SheetContent side="bottom" data-testid="confirmar-baja-panel" className="mx-auto max-w-md rounded-t-2xl">
          <SheetHeader>
            <SheetTitle>¿Darte de baja del partido?</SheetTitle>
            <SheetDescription>
              Se libera tu plaza de titular y se envía una notificación push al resto de jugadores.
            </SheetDescription>
          </SheetHeader>
          <div className="mt-4 flex flex-col gap-2">
            <Button
              type="button"
              variant="destructive"
              data-testid="confirmar-baja"
              className="min-h-12"
              disabled={guardando}
              onClick={() => void guardar('baja')}
            >
              Confirmar baja
            </Button>
            <Button
              type="button"
              variant="outline"
              data-testid="seguir-titular"
              className="min-h-12"
              disabled={guardando}
              onClick={() => setConfirmarBaja(false)}
            >
              Seguir como titular
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </section>
  );
}
