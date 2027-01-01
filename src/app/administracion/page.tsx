'use client';
import { useSesionCuenta } from '@/components/SesionCuenta';
import PermisosJugador from '@/components/PermisosJugador';
import {
  NIVEL_LABEL,
  NIVELES,
  POSICION_LABEL,
  POSICIONES,
  type Nivel,
  type Posicion,
} from '@/lib/playerOptions';
import * as React from 'react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { CalendarIcon, Pencil } from 'lucide-react';
import { cn } from '@/lib/utils';
import { mergeDateAndTime, toLocalISOString } from '@/lib/dateUtils';
import { ordenarFichasPorNombre } from '@/lib/ordenarFichasPorNombre';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { SupabasePartidoResponse } from '@/types/SupabasePartidoResponse';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import dayjs from '@/lib/dayjsConfig';
import { toast } from 'sonner';
import { BannerObjeciones, ListaObjeciones, type ObjecionAdmin } from '@/components/ObjecionesNivelAdmin';
import { EnlaceGrupoAdmin } from '@/components/EnlaceGrupoAdmin';
import { etiquetaNivel } from '@/lib/objecionesNivel';
import SelectorCampoPartido from '@/components/SelectorCampoPartido';
import FilaCampoPartido from '@/components/FilaCampoPartido';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import { hrefGrupo, puedeEditarGrupo } from '@/lib/grupo';
import { useHrefGrupo } from '@/hooks/useHrefGrupo';

type FichaAdmin = {
  id: number;
  nombre: string;
  dorsal: number;
  vinculado: boolean;
  es_admin: boolean;
  posicion_principal: Posicion | null;
  posicion_alternativa: Posicion | null;
  nivel: Nivel | null;
};

function resumenFicha(ficha: FichaAdmin) {
  const principal = ficha.posicion_principal ? POSICION_LABEL[ficha.posicion_principal] : 'Sin posición';
  const alternativa = ficha.posicion_alternativa ? ` / ${POSICION_LABEL[ficha.posicion_alternativa]}` : '';
  const nivel = ficha.nivel ? NIVEL_LABEL[ficha.nivel] : 'Sin nivel';
  return `${principal}${alternativa} · ${nivel}`;
}

function Segmented({
  testId,
  value,
  options,
  onChange,
  columns,
}: {
  testId: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  columns: 2 | 3;
}) {
  return (
    <div
      data-testid={testId}
      className={cn('grid gap-1 rounded-lg bg-muted p-1', columns === 3 ? 'grid-cols-3' : 'grid-cols-2')}
    >
      {options.map((option) => {
        const selected = value === option.value;
        return (
          <button
            key={option.value || 'ninguna'}
            type="button"
            data-testid={`${testId}-${option.value || 'ninguna'}`}
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              'rounded-md px-2 py-2 text-xs font-medium',
              selected ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground'
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export default function Administracion() {
  const [date, setDate] = useState<Date | null>(null);
  const [time, setTime] = useState<string>('21:30');
  const [isOpen, setIsOpen] = useState(false);
  const [guardandoPartido, setGuardandoPartido] = useState(false);
  const [cambiandoFecha, setCambiandoFecha] = useState(false);
  const [confirmandoCancelacion, setConfirmandoCancelacion] = useState(false);
  const [campoId, setCampoId] = useState<number | null>(null);
  const [campoListo, setCampoListo] = useState(false);

  const [loading, setLoading] = useState<boolean>(true);
  const [loadingRequest, setLoadingRequest] = useState<boolean>(true);
  const [nextGameResponse, setNextGameResponse] = useState<SupabasePartidoResponse | null>(null);
  const { listo, session, isSuperAdmin, perfil, recargarPerfil } = useSesionCuenta();

  const [nombre, setNombre] = useState('');
  const [dorsal, setDorsal] = useState('');
  const [posicionPrincipal, setPosicionPrincipal] = useState<Posicion | ''>('');
  const [posicionAlternativa, setPosicionAlternativa] = useState<Posicion | ''>('');
  const [nivel, setNivel] = useState<Nivel | ''>('');
  const [errorNombre, setErrorNombre] = useState<string | null>(null);
  const [errorDorsal, setErrorDorsal] = useState<string | null>(null);
  const [errorPosicion, setErrorPosicion] = useState<string | null>(null);
  const [errorNivel, setErrorNivel] = useState<string | null>(null);
  const [guardandoJugador, setGuardandoJugador] = useState(false);

  const [fichas, setFichas] = useState<FichaAdmin[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [nombreEdicion, setNombreEdicion] = useState('');
  const [dorsalEdicion, setDorsalEdicion] = useState('');
  const [posicionPrincipalEdicion, setPosicionPrincipalEdicion] = useState<Posicion | ''>('');
  const [posicionAlternativaEdicion, setPosicionAlternativaEdicion] = useState<Posicion | ''>('');
  const [nivelEdicion, setNivelEdicion] = useState<Nivel | ''>('');
  const [errorNombreEdicion, setErrorNombreEdicion] = useState<string | null>(null);
  const [errorDorsalEdicion, setErrorDorsalEdicion] = useState<string | null>(null);
  const [errorPosicionEdicion, setErrorPosicionEdicion] = useState<string | null>(null);
  const [errorNivelEdicion, setErrorNivelEdicion] = useState<string | null>(null);
  const [guardandoEdicion, setGuardandoEdicion] = useState(false);
  const [enlaceInvitacion, setEnlaceInvitacion] = useState<string | null>(null);
  const [generandoInvitacion, setGenerandoInvitacion] = useState<number | 'generica' | null>(null);
  const [tab, setTab] = useState('partido');
  const [objeciones, setObjeciones] = useState<ObjecionAdmin[]>([]);
  const [resolviendoObjecion, setResolviendoObjecion] = useState<number | null>(null);

  const router = useRouter();
  const href = useHrefGrupo();
  const grupoCtx = useGrupoOpcional();
  const grupoListo = Boolean(grupoCtx?.listo);
  const autorizado = puedeEditarGrupo(grupoCtx);
  const slug = grupoCtx?.grupo?.slug ?? null;
  const hrefConfiguracion = slug ? hrefGrupo(slug, '/configuracion') : '/configuracion';
  const hrefInvitaciones = slug ? hrefGrupo(slug, '/administracion/invitaciones') : '/administracion/invitaciones';
  const hrefObjeciones = slug ? hrefGrupo(slug, '/administracion/objeciones') : '/administracion/objeciones';
  const hrefTemporadas = slug ? hrefGrupo(slug, '/administracion/temporadas') : '/administracion/temporadas';

  const getNextGame = useCallback(async () => {
    try {
      const responseNextGame = await fetch('/api/partidos?filter=next', { cache: 'no-store' });
      const responseNextGameJson = await responseNextGame.json();
      if (responseNextGameJson.data?.length > 0) {
        setNextGameResponse(responseNextGameJson);
      } else {
        setNextGameResponse(null);
      }
    } catch (error) {
      console.log(error);
    } finally {
      setLoadingRequest(false);
    }
  }, []);

  const cargarFichas = useCallback(async () => {
    const response = await fetch('/api/admin/jugadores', { cache: 'no-store' });
    if (!response.ok) return;
    const payload = await response.json() as { data?: FichaAdmin[] };
    setFichas(ordenarFichasPorNombre(payload.data ?? []));
  }, []);

  const cargarObjeciones = useCallback(async () => {
    const response = await fetch('/api/admin/objeciones-nivel', { cache: 'no-store' });
    if (!response.ok) return;
    const payload = await response.json() as { data?: ObjecionAdmin[] };
    setObjeciones(payload.data ?? []);
  }, []);

  const programarPartido = async () => {
    if (!date) return;
    setGuardandoPartido(true);
    try {
      const response = await fetch('/api/partidos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: toLocalISOString(date),
          ...(campoListo ? { campo_id: campoId } : {}),
        }),
      });
      if (response.ok) {
        toast.success('Partido creado correctamente.');
        setDate(null);
        setIsOpen(false);
        await getNextGame();
      } else if (response.status === 409) {
        toast.error('Ya existe un partido en esa fecha y hora.');
      } else {
        toast.error('No se pudo crear el partido.');
      }
    } catch {
      toast.error('No se pudo crear el partido.');
    } finally {
      setGuardandoPartido(false);
    }
  };

  const guardarNuevaFecha = async () => {
    const partidoId = nextGameResponse?.data[0]?.id;
    if (!partidoId || !date) return;
    setGuardandoPartido(true);
    try {
      const response = await fetch('/api/partidos', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: partidoId, date: toLocalISOString(date), campo_id: campoId }),
      });
      if (response.ok) {
        toast.success('Fecha actualizada.');
        setCambiandoFecha(false);
        setDate(null);
        setIsOpen(false);
        await getNextGame();
      } else if (response.status === 409) {
        toast.error('Ya existe un partido en esa fecha y hora.');
      } else {
        toast.error('No se pudo cambiar la fecha.');
      }
    } catch {
      toast.error('No se pudo cambiar la fecha.');
    } finally {
      setGuardandoPartido(false);
    }
  };

  const cancelarPartido = async () => {
    const partidoId = nextGameResponse?.data[0]?.id;
    if (!partidoId) return;
    setGuardandoPartido(true);
    try {
      const response = await fetch(`/api/partidos/${partidoId}`, { method: 'DELETE' });
      if (response.ok) {
        toast.success('Partido cancelado.');
        setNextGameResponse(null);
        setConfirmandoCancelacion(false);
        setCambiandoFecha(false);
      } else {
        toast.error('No se pudo cancelar el partido.');
      }
    } catch {
      toast.error('No se pudo cancelar el partido.');
    } finally {
      setGuardandoPartido(false);
    }
  };

  const limpiarAlta = () => {
    setNombre('');
    setDorsal('');
    setPosicionPrincipal('');
    setPosicionAlternativa('');
    setNivel('');
    setErrorNombre(null);
    setErrorDorsal(null);
    setErrorPosicion(null);
    setErrorNivel(null);
  };

  const anadirJugador = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const dorsalNumero = Number(dorsal);

    const siguienteNombre = nombre.trim() ? null : 'El nombre es obligatorio';
    const siguienteDorsal = !dorsal.trim()
      ? 'El dorsal es obligatorio'
      : !Number.isInteger(dorsalNumero) || dorsalNumero < 0
        ? 'El dorsal no es válido'
        : null;
    const siguientePosicion = posicionPrincipal ? null : 'Elige la posición principal';
    const siguienteNivel = nivel ? null : 'Elige el nivel';

    setErrorNombre(siguienteNombre);
    setErrorDorsal(siguienteDorsal);
    setErrorPosicion(siguientePosicion);
    setErrorNivel(siguienteNivel);
    if (siguienteNombre || siguienteDorsal || siguientePosicion || siguienteNivel) {
      return;
    }

    setGuardandoJugador(true);
    try {
      const response = await fetch('/api/jugadores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nombre: nombre.trim(),
          dorsal: dorsalNumero,
          posicion_principal: posicionPrincipal,
          posicion_alternativa: posicionAlternativa || null,
          nivel,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (response.ok) {
        toast.success('Jugador añadido');
        limpiarAlta();
        await cargarFichas();
        return;
      }
      if (payload.field === 'dorsal') setErrorDorsal(payload.error);
      else if (payload.field === 'nombre') setErrorNombre(payload.error);
      else if (payload.field === 'posicion_principal' || payload.field === 'posicion_alternativa') setErrorPosicion(payload.error);
      else if (payload.field === 'nivel') setErrorNivel(payload.error);
      else toast.error(payload.error ?? 'No se pudo añadir el jugador.');
    } catch {
      toast.error('No se pudo añadir el jugador.');
    } finally {
      setGuardandoJugador(false);
    }
  };

  const abrirEdicion = (ficha: FichaAdmin) => {
    setEditandoId(ficha.id);
    setNombreEdicion(ficha.nombre);
    setDorsalEdicion(String(ficha.dorsal));
    setPosicionPrincipalEdicion(ficha.posicion_principal ?? '');
    setPosicionAlternativaEdicion(ficha.posicion_alternativa ?? '');
    setNivelEdicion(ficha.nivel ?? '');
    setErrorNombreEdicion(null);
    setErrorDorsalEdicion(null);
    setErrorPosicionEdicion(null);
    setErrorNivelEdicion(null);
  };

  const guardarJugador = async (jugadorId: number) => {
    const dorsalNumero = Number(dorsalEdicion);

    const siguienteNombre = nombreEdicion.trim() ? null : 'El nombre es obligatorio';
    const siguienteDorsal = !dorsalEdicion.trim()
      ? 'El dorsal es obligatorio'
      : !Number.isInteger(dorsalNumero) || dorsalNumero < 0
        ? 'El dorsal no es válido'
        : null;
    const siguientePosicion = !posicionPrincipalEdicion
      ? 'Elige la posición principal'
      : posicionAlternativaEdicion && posicionAlternativaEdicion === posicionPrincipalEdicion
        ? 'La posición alternativa tiene que ser distinta'
        : null;
    const siguienteNivel = nivelEdicion ? null : 'Elige el nivel';

    setErrorNombreEdicion(siguienteNombre);
    setErrorDorsalEdicion(siguienteDorsal);
    setErrorPosicionEdicion(siguientePosicion);
    setErrorNivelEdicion(siguienteNivel);
    if (siguienteNombre || siguienteDorsal || siguientePosicion || siguienteNivel) {
      return;
    }

    setGuardandoEdicion(true);
    try {
      const response = await fetch(`/api/jugadores/${jugadorId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nombre: nombreEdicion.trim(),
          dorsal: dorsalNumero,
          posicion_principal: posicionPrincipalEdicion,
          posicion_alternativa: posicionAlternativaEdicion || null,
          nivel: nivelEdicion,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (payload.field === 'nombre') setErrorNombreEdicion(payload.error);
        else if (payload.field === 'dorsal') setErrorDorsalEdicion(payload.error);
        else if (payload.field === 'posicion_principal' || payload.field === 'posicion_alternativa') setErrorPosicionEdicion(payload.error);
        else if (payload.field === 'nivel') setErrorNivelEdicion(payload.error);
        else toast.error(payload.error ?? 'No se pudo guardar el jugador.');
        return;
      }
      setEditandoId(null);
      await Promise.all([cargarFichas(), cargarObjeciones()]);
      toast.success('Jugador actualizado');
    } catch {
      toast.error('No se pudo guardar el jugador.');
    } finally {
      setGuardandoEdicion(false);
    }
  };

  const generarInvitacion = async (jugadorId: number | null) => {
    setGenerandoInvitacion(jugadorId ?? 'generica');
    try {
      const response = await fetch('/api/admin/invitaciones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jugador_id: jugadorId }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || typeof payload.path !== 'string') {
        toast.error(payload.error ?? 'No se pudo crear el enlace');
        return;
      }
      const url = `${window.location.origin}${payload.path}`;
      setEnlaceInvitacion(url);
      try {
        await navigator.clipboard.writeText(url);
        toast.success('Enlace de invitación copiado');
      } catch {
        toast.success('Enlace de invitación listo');
      }
      await cargarFichas();
    } catch {
      toast.error('No se pudo crear el enlace');
    } finally {
      setGenerandoInvitacion(null);
    }
  };

  const copiarEnlace = async () => {
    if (!enlaceInvitacion) return;
    try {
      await navigator.clipboard.writeText(enlaceInvitacion);
      toast.success('Enlace copiado');
    } catch {
      toast.error('No se pudo copiar el enlace');
    }
  };

  useEffect(() => {
    if (!listo || !grupoListo) return;
    if (!session) {
      router.push('/acceso-jugadores');
      return;
    }
    if (!autorizado) {
      router.push(href('/mi-perfil'));
      return;
    }
    setLoading(false);
  }, [listo, grupoListo, session, autorizado, router, href]);

  useEffect(() => {
    if (!autorizado) return;
    void getNextGame();
    void cargarFichas();
    void cargarObjeciones();
  }, [autorizado, getNextGame, cargarFichas, cargarObjeciones]);

  const aplicarPermiso = (id: number, esAdminFicha: boolean) => {
    setFichas((prev) => prev.map((ficha) => ficha.id === id ? { ...ficha, es_admin: esAdminFicha } : ficha));
  };

  const dejarDeSerAdmin = async () => {
    await recargarPerfil();
    router.push(href('/mi-perfil'));
  };

  const revisarObjeciones = () => {
    setTab('plantilla');
    window.setTimeout(() => {
      document.getElementById('objeciones-pendientes')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const resolverObjecion = async (objecion: ObjecionAdmin, accion: 'aceptar' | 'rechazar') => {
    setResolviendoObjecion(objecion.id);
    try {
      const response = await fetch(`/api/admin/objeciones-nivel/${objecion.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion }),
      });
      if (!response.ok) {
        toast.error(accion === 'aceptar' ? 'No se pudo cambiar el nivel' : 'No se pudo rechazar la objeción');
        return;
      }
      if (accion === 'aceptar') {
        toast.success(`Nivel de ${objecion.objetado.nombre} actualizado a ${etiquetaNivel(objecion.nivel_sugerido)}`);
      } else {
        toast.success('Objeción rechazada');
      }
      await Promise.all([cargarFichas(), cargarObjeciones()]);
    } catch {
      toast.error(accion === 'aceptar' ? 'No se pudo cambiar el nivel' : 'No se pudo rechazar la objeción');
    } finally {
      setResolviendoObjecion(null);
    }
  };

  const fichasFiltradas = useMemo(() => {
    const consulta = busqueda.trim().toLowerCase();
    const visibles = !consulta
      ? fichas
      : fichas.filter((ficha) => {
          const nombreCoincide = ficha.nombre.toLowerCase().includes(consulta);
          const dorsalCoincide = String(ficha.dorsal).includes(consulta);
          return nombreCoincide || dorsalCoincide;
        });
    return ordenarFichasPorNombre(visibles);
  }, [busqueda, fichas]);

  const fechaElegida = date
    ? format(date, "d 'de' LLLL 'de' yyyy HH:mm 'hrs.'", { locale: es })
    : null;

  const selectorFecha = (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button
          data-testid="datePickerTrigger"
          variant="outline"
          className={cn('w-full justify-center text-center font-normal', !date && 'text-muted-foreground')}
        >
          <CalendarIcon />
          {fechaElegida ?? <span>Seleccionar fecha</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={date ?? undefined}
          onSelect={(dia) => setDate(mergeDateAndTime(dia, time))}
          locale={es}
          initialFocus
        />
        <div className="flex items-center gap-2 border-t p-3">
          <label htmlFor="partidoHora" className="text-sm font-medium">Hora</label>
          <Input
            id="partidoHora"
            data-testid="datePickerTime"
            type="time"
            value={time}
            onChange={(event) => {
              const nuevaHora = event.target.value;
              setTime(nuevaHora);
              if (date) setDate(mergeDateAndTime(date, nuevaHora));
            }}
            className="w-32"
          />
        </div>
      </PopoverContent>
    </Popover>
  );

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4">
      <header className="px-1">
        <h1 data-testid="tituloAdministracion" className="font-poppins text-lg font-bold leading-tight text-foreground">
          Administración
        </h1>
        <p data-testid="emailAdministracion" className="truncate text-xs text-muted-foreground">{session?.user.email}</p>
      </header>

      <nav data-testid="enlacesAdministracion" aria-label="Secciones de administración" className="grid grid-cols-2 gap-2">
        <Link
          href={hrefConfiguracion}
          data-testid="enlaceAdminConfiguracion"
          className="rounded-lg border border-border bg-card px-2 py-2 text-center text-xs font-medium text-foreground"
        >
          Configuración
        </Link>
        <Link
          href={hrefInvitaciones}
          data-testid="enlaceAdminInvitaciones"
          className="rounded-lg border border-border bg-card px-2 py-2 text-center text-xs font-medium text-foreground"
        >
          Invitaciones
        </Link>
        <Link
          href={hrefObjeciones}
          data-testid="enlaceAdminObjeciones"
          className="rounded-lg border border-border bg-card px-2 py-2 text-center text-xs font-medium text-foreground"
        >
          Objeciones
        </Link>
        <Link
          href={hrefTemporadas}
          data-testid="enlaceAdminTemporadas"
          className="rounded-lg border border-border bg-card px-2 py-2 text-center text-xs font-medium text-foreground"
        >
          Temporadas
        </Link>
      </nav>

      <BannerObjeciones cantidad={objeciones.length} onRevisar={revisarObjeciones} />

      {loading ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <Tabs value={tab} onValueChange={setTab} className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger data-testid="tabPartido" value="partido">Partido</TabsTrigger>
            <TabsTrigger data-testid="tabPlantilla" data-count={objeciones.length} value="plantilla">
              Plantilla{objeciones.length > 0 ? ` (${objeciones.length})` : ''}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="partido" className="mt-4">
            <section className="rounded-xl border border-border bg-card p-4 shadow-sm">
              <h2 data-testid="titleProximoPartido" className="text-center font-poppins text-base font-bold text-foreground">
                Próximo partido
              </h2>
              {loadingRequest ? (
                <Skeleton className="mt-3 h-16 w-full" />
              ) : nextGameResponse ? (
                <div className="mt-3 space-y-3">
                  <p className="text-center text-xs font-medium text-muted-foreground">
                    {nextGameResponse.data[0].temporada?.nombre}
                  </p>
                  <p className="text-center text-sm font-medium text-foreground" data-testid="proximoPartidoFecha">
                    {dayjs.utc(nextGameResponse.data[0].fecha).format('D [d]e MMMM [d]e YYYY')}
                  </p>
                  <p className="text-center text-sm font-medium text-foreground" data-testid="proximoPartidoHora">
                    {dayjs.utc(nextGameResponse.data[0].fecha).format('H:mm')} hrs.
                  </p>
                  <FilaCampoPartido campo={nextGameResponse.data[0].campo} />
                  {cambiandoFecha && (
                    <div className="space-y-2">
                      {selectorFecha}
                      <SelectorCampoPartido
                        value={campoId}
                        onChange={setCampoId}
                        testId="admin-editar-campo"
                        preseleccionarDefecto={false}
                      />
                      {date && (
                        <Button data-testid="guardarCambioFecha" className="w-full" disabled={guardandoPartido} onClick={() => void guardarNuevaFecha()}>
                          Guardar fecha
                        </Button>
                      )}
                    </div>
                  )}
                  {!confirmandoCancelacion ? (
                    <div className="flex gap-2">
                      <Button
                        data-testid="cambiarFechaPartido"
                        type="button"
                        variant="outline"
                        className="flex-1"
                        onClick={() => {
                          setCambiandoFecha((abierto) => !abierto);
                          setConfirmandoCancelacion(false);
                          const actual = nextGameResponse.data[0]?.campo_id;
                          setCampoId(actual != null ? Number(actual) : null);
                        }}
                      >
                        Cambiar fecha
                      </Button>
                      <Button
                        data-testid="cancelarPartido"
                        type="button"
                        variant="outline"
                        className="flex-1"
                        onClick={() => {
                          setConfirmandoCancelacion(true);
                          setCambiandoFecha(false);
                        }}
                      >
                        Cancelar partido
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-2 rounded-lg bg-muted/60 p-3">
                      <p className="text-center text-sm text-foreground">¿Cancelar este partido?</p>
                      <Button data-testid="confirmarCancelarPartido" variant="destructive" className="w-full" disabled={guardandoPartido} onClick={() => void cancelarPartido()}>
                        Cancelar partido
                      </Button>
                      <Button type="button" variant="outline" className="w-full" onClick={() => setConfirmandoCancelacion(false)}>
                        Volver
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-3 flex flex-col items-center gap-3">
                  <p data-testid="estadoSinPartido" className="text-center text-sm text-muted-foreground">
                    No hay ningún partido programado
                  </p>
                  {selectorFecha}
                  <SelectorCampoPartido value={campoId} onChange={setCampoId} onListo={() => setCampoListo(true)} testId="admin-crear-campo" />
                  {date ? (
                    <Button
                      data-testid="agregarPartido"
                      className="w-full"
                      disabled={guardandoPartido}
                      onClick={() => void programarPartido()}
                    >
                      Programar partido
                    </Button>
                  ) : (
                    <p data-testid="hintFechaPartido" className="text-center text-xs text-muted-foreground">
                      Elige una fecha para continuar
                    </p>
                  )}
                </div>
              )}
            </section>
          </TabsContent>

          <TabsContent value="plantilla" className="mt-4 space-y-4">
            <ListaObjeciones
              objeciones={objeciones}
              resolviendoId={resolviendoObjecion}
              onAceptar={(objecion) => void resolverObjecion(objecion, 'aceptar')}
              onRechazar={(objecion) => void resolverObjecion(objecion, 'rechazar')}
            />
            <p className="px-1 text-xs text-muted-foreground">
              Alta y fichas de administración. La plantilla pública de la barra inferior no cambia.
            </p>
            <form onSubmit={anadirJugador} className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-sm">
              <div>
                <Label htmlFor="nuevoJugadorNombre" className="mb-2 block text-foreground">Nombre</Label>
                <Input
                  id="nuevoJugadorNombre"
                  data-testid="nuevoJugadorNombre"
                  value={nombre}
                  onChange={(event) => setNombre(event.target.value)}
                  placeholder="Nombre y apellidos"
                />
                {errorNombre && <p data-testid="errorNombreJugador" className="mt-1 text-xs text-destructive">{errorNombre}</p>}
              </div>
              <div>
                <Label htmlFor="nuevoJugadorDorsal" className="mb-2 block text-foreground">Dorsal</Label>
                <Input
                  id="nuevoJugadorDorsal"
                  data-testid="nuevoJugadorDorsal"
                  inputMode="numeric"
                  value={dorsal}
                  onChange={(event) => setDorsal(event.target.value.replace(/\D/g, ''))}
                  placeholder="Ej. 9"
                />
                {errorDorsal && <p data-testid="errorDorsalJugador" className="mt-1 text-xs text-destructive">{errorDorsal}</p>}
              </div>
              <div>
                <p className="mb-2 text-sm font-medium text-foreground">Posición principal</p>
                <Segmented
                  testId="posicionPrincipalAlta"
                  columns={3}
                  value={posicionPrincipal}
                  onChange={(value) => setPosicionPrincipal(value as Posicion)}
                  options={POSICIONES.map((value) => ({ value, label: POSICION_LABEL[value] }))}
                />
                {errorPosicion && <p data-testid="errorPosicionJugador" className="mt-1 text-xs text-destructive">{errorPosicion}</p>}
              </div>
              <div>
                <p className="mb-2 text-sm font-medium text-foreground">Posición alternativa</p>
                <Segmented
                  testId="posicionAlternativaAlta"
                  columns={2}
                  value={posicionAlternativa}
                  onChange={(value) => setPosicionAlternativa(value as Posicion | '')}
                  options={[
                    { value: '', label: 'Ninguna' },
                    ...POSICIONES.map((value) => ({ value, label: POSICION_LABEL[value] })),
                  ]}
                />
              </div>
              <div>
                <p className="mb-2 text-sm font-medium text-foreground">Nivel</p>
                <Segmented
                  testId="nivelAlta"
                  columns={3}
                  value={nivel}
                  onChange={(value) => setNivel(value as Nivel)}
                  options={NIVELES.map((value) => ({ value, label: NIVEL_LABEL[value] }))}
                />
                {errorNivel && <p data-testid="errorNivelJugador" className="mt-1 text-xs text-destructive">{errorNivel}</p>}
              </div>
              <Button data-testid="anadirJugador" type="submit" className="w-full" disabled={guardandoJugador}>
                Añadir jugador
              </Button>
            </form>

            <EnlaceGrupoAdmin />
            {enlaceInvitacion ? (
              <div className="space-y-2 rounded-xl border border-border bg-card p-4 shadow-sm">
                <Label htmlFor="enlaceInvitacionPersonal" className="text-foreground">Enlace de la ficha</Label>
                <Input id="enlaceInvitacionPersonal" data-testid="enlaceInvitacionPersonal" readOnly value={enlaceInvitacion} />
                <Button type="button" data-testid="copiarEnlaceInvitacionPersonal" className="w-full" onClick={() => void copiarEnlace()}>
                  Copiar enlace
                </Button>
              </div>
            ) : null}

            <section className="rounded-xl border border-border bg-card p-4 shadow-sm">
              <h2 className="font-poppins text-base font-bold text-foreground">Editar jugador</h2>
              <Label htmlFor="buscarJugadorAdmin" className="mb-2 mt-3 block text-foreground">Buscar</Label>
              <Input
                id="buscarJugadorAdmin"
                data-testid="buscarJugadorAdmin"
                value={busqueda}
                onChange={(event) => setBusqueda(event.target.value)}
                placeholder="Nombre o dorsal"
              />
              <ul className="mt-3 divide-y divide-border">
                {fichasFiltradas.map((ficha) => (
                  <li key={ficha.id} data-testid="filaJugadorAdmin" className="py-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p data-testid="nombreJugadorAdmin" className="truncate text-sm font-medium text-foreground">{ficha.dorsal}. {ficha.nombre}</p>
                        <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                          {ficha.vinculado ? <span data-testid="cuentaVinculada">Cuenta vinculada</span> : 'Sin cuenta vinculada'}
                          {ficha.es_admin ? (
                            <span data-testid="pillAdmin" className="inline-flex shrink-0 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                              Admin
                            </span>
                          ) : null}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">{resumenFicha(ficha)}</p>
                      </div>
                      <div className="flex shrink-0 gap-2">
                        {!ficha.vinculado ? (
                          <Button
                            type="button"
                            variant="outline"
                            className="h-9 px-2 text-xs"
                            data-testid="generarInvitacionJugador"
                            disabled={generandoInvitacion !== null}
                            onClick={() => void generarInvitacion(ficha.id)}
                          >
                            Invitar
                          </Button>
                        ) : null}
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-9 shrink-0"
                        data-testid="editarJugador"
                        aria-label="Editar"
                        onClick={() => {
                          if (editandoId === ficha.id) {
                            setEditandoId(null);
                            return;
                          }
                          abrirEdicion(ficha);
                        }}
                      >
                        <Pencil />
                      </Button>
                      </div>
                    </div>
                    {editandoId === ficha.id && (
                      <div data-testid="formEditarJugador" className="mt-3 space-y-4">
                        <div>
                          <Label htmlFor={`editarNombre-${ficha.id}`} className="mb-2 block text-foreground">Nombre</Label>
                          <Input
                            id={`editarNombre-${ficha.id}`}
                            data-testid="inputNombreEdicion"
                            value={nombreEdicion}
                            onChange={(event) => setNombreEdicion(event.target.value)}
                          />
                          {errorNombreEdicion && (
                            <p data-testid="errorNombreEdicion" className="mt-1 text-xs text-destructive">{errorNombreEdicion}</p>
                          )}
                        </div>
                        <div>
                          <Label htmlFor={`editarDorsal-${ficha.id}`} className="mb-2 block text-foreground">Dorsal</Label>
                          <Input
                            id={`editarDorsal-${ficha.id}`}
                            data-testid="inputDorsalEdicion"
                            inputMode="numeric"
                            value={dorsalEdicion}
                            onChange={(event) => setDorsalEdicion(event.target.value.replace(/\D/g, ''))}
                          />
                          {errorDorsalEdicion && (
                            <p data-testid="errorDorsalEdicion" className="mt-1 text-xs text-destructive">{errorDorsalEdicion}</p>
                          )}
                        </div>
                        <div>
                          <p className="mb-2 text-sm font-medium text-foreground">Posición principal</p>
                          <Segmented
                            testId="posicionPrincipalEdicion"
                            columns={3}
                            value={posicionPrincipalEdicion}
                            onChange={(value) => setPosicionPrincipalEdicion(value as Posicion)}
                            options={POSICIONES.map((value) => ({ value, label: POSICION_LABEL[value] }))}
                          />
                          {errorPosicionEdicion && (
                            <p data-testid="errorPosicionEdicion" className="mt-1 text-xs text-destructive">{errorPosicionEdicion}</p>
                          )}
                        </div>
                        <div>
                          <p className="mb-2 text-sm font-medium text-foreground">Posición alternativa</p>
                          <Segmented
                            testId="posicionAlternativaEdicion"
                            columns={2}
                            value={posicionAlternativaEdicion}
                            onChange={(value) => setPosicionAlternativaEdicion(value as Posicion | '')}
                            options={[
                              { value: '', label: 'Ninguna' },
                              ...POSICIONES.map((value) => ({ value, label: POSICION_LABEL[value] })),
                            ]}
                          />
                        </div>
                        <div>
                          <p className="mb-2 text-sm font-medium text-foreground">Nivel</p>
                          <Segmented
                            testId="nivelEdicion"
                            columns={3}
                            value={nivelEdicion}
                            onChange={(value) => setNivelEdicion(value as Nivel)}
                            options={NIVELES.map((value) => ({ value, label: NIVEL_LABEL[value] }))}
                          />
                          {errorNivelEdicion && (
                            <p data-testid="errorNivelEdicion" className="mt-1 text-xs text-destructive">{errorNivelEdicion}</p>
                          )}
                        </div>
                        <Button
                          type="button"
                          data-testid="guardarJugadorEdicion"
                          className="w-full"
                          disabled={guardandoEdicion}
                          onClick={() => void guardarJugador(ficha.id)}
                        >
                          Guardar jugador
                        </Button>
                        <PermisosJugador
                          ficha={ficha}
                          esPropio={perfil?.id === ficha.id}
                          llamanteSuperAdmin={isSuperAdmin}
                          onCambio={aplicarPermiso}
                          onDejarDeSerAdmin={dejarDeSerAdmin}
                        />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          </TabsContent>
        </Tabs>
      )}
    </main>
  );
}
