'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, ArrowUpDown, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import PermisosJugador from '@/components/PermisosJugador';
import { useSesionCuenta } from '@/components/SesionCuenta';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import { puedeEditarGrupo } from '@/lib/grupo';
import { useHrefGrupo } from '@/hooks/useHrefGrupo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  filtrarPlantilla,
  normalizarFilaAdmin,
  normalizarFilaPublica,
  ordenarPlantilla,
  ordenarPlantillaPublica,
  textoNivel,
  textoPosicion,
  type ClaveAdmin,
  type ClavePublica,
  type DireccionOrden,
  type FilaAdmin,
  type FilaPublica,
} from '@/lib/plantillaEscritorio';
import {
  NIVELES,
  NIVEL_LABEL,
  POSICIONES,
  POSICION_LABEL,
  type Nivel,
  type Posicion,
} from '@/lib/playerOptions';
import { cn } from '@/lib/utils';

const COLUMNAS_ADMIN: { clave: ClaveAdmin; etiqueta: string }[] = [
  { clave: 'dorsal', etiqueta: 'Dorsal' },
  { clave: 'nombre', etiqueta: 'Nombre' },
  { clave: 'posicion', etiqueta: 'Posición' },
  { clave: 'nivel', etiqueta: 'Nivel' },
  { clave: 'admin', etiqueta: 'Admin' },
  { clave: 'vinculada', etiqueta: 'Cuenta vinculada' },
];

const COLUMNAS_PUBLICAS: { clave: ClavePublica; etiqueta: string }[] = [
  { clave: 'dorsal', etiqueta: 'Dorsal' },
  { clave: 'nombre', etiqueta: 'Nombre' },
  { clave: 'temporadas', etiqueta: 'Temporadas' },
  { clave: 'jugados', etiqueta: 'Jugados' },
];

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

function textoSiNo(valor: boolean) {
  return valor ? 'Sí' : 'No';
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
              selected ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function PanelEditar({
  fila,
  onClose,
  onGuardado,
}: {
  fila: FilaAdmin;
  onClose: () => void;
  onGuardado: () => Promise<void>;
}) {
  const router = useRouter();
  const href = useHrefGrupo();
  const { perfil, isSuperAdmin, recargarPerfil } = useSesionCuenta();
  const [nombre, setNombre] = useState(fila.nombre);
  const [dorsal, setDorsal] = useState(String(fila.dorsal));
  const [posicionPrincipal, setPosicionPrincipal] = useState<Posicion | ''>(fila.posicion_principal ?? '');
  const [posicionAlternativa, setPosicionAlternativa] = useState<Posicion | ''>(fila.posicion_alternativa ?? '');
  const [nivel, setNivel] = useState<Nivel | ''>(fila.nivel ?? '');
  const [errorNombre, setErrorNombre] = useState<string | null>(null);
  const [errorDorsal, setErrorDorsal] = useState<string | null>(null);
  const [errorPosicion, setErrorPosicion] = useState<string | null>(null);
  const [errorNivel, setErrorNivel] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [permiso, setPermiso] = useState(fila.es_admin);

  const guardar = async () => {
    const dorsalNumero = Number(dorsal);
    const siguienteNombre = nombre.trim() ? null : 'El nombre es obligatorio';
    const siguienteDorsal = !dorsal.trim()
      ? 'El dorsal es obligatorio'
      : !Number.isInteger(dorsalNumero) || dorsalNumero < 0
        ? 'El dorsal no es válido'
        : null;
    const siguientePosicion = !posicionPrincipal
      ? 'Elige la posición principal'
      : posicionAlternativa && posicionAlternativa === posicionPrincipal
        ? 'La posición alternativa tiene que ser distinta'
        : null;
    const siguienteNivel = nivel ? null : 'Elige el nivel';
    setErrorNombre(siguienteNombre);
    setErrorDorsal(siguienteDorsal);
    setErrorPosicion(siguientePosicion);
    setErrorNivel(siguienteNivel);
    if (siguienteNombre || siguienteDorsal || siguientePosicion || siguienteNivel) return;

    setGuardando(true);
    try {
      const response = await fetch(`/api/jugadores/${fila.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nombre: nombre.trim(),
          dorsal: dorsalNumero,
          posicion_principal: posicionPrincipal,
          posicion_alternativa: posicionAlternativa || null,
          nivel,
        }),
      });
      const payload = await response.json().catch(() => ({})) as { error?: unknown; field?: unknown };
      if (!response.ok) {
        const mensaje = typeof payload.error === 'string' ? payload.error : 'No se pudo guardar el jugador.';
        if (payload.field === 'nombre') setErrorNombre(mensaje);
        else if (payload.field === 'dorsal') setErrorDorsal(mensaje);
        else if (payload.field === 'posicion_principal' || payload.field === 'posicion_alternativa') setErrorPosicion(mensaje);
        else if (payload.field === 'nivel') setErrorNivel(mensaje);
        else toast.error(mensaje);
        return;
      }
      toast.success('Jugador actualizado');
      await onGuardado();
      onClose();
    } catch {
      toast.error('No se pudo guardar el jugador.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Sheet open onOpenChange={(abierto) => { if (!abierto) onClose(); }}>
      <SheetContent
        side="right"
        data-testid="panelEditarJugador"
        aria-label="Editar jugador"
        className="flex w-full flex-col gap-4 overflow-y-auto sm:max-w-md"
      >
        <SheetHeader>
          <SheetTitle className="font-poppins">Editar jugador</SheetTitle>
          <SheetDescription>Nombre, dorsal, posición y nivel.</SheetDescription>
        </SheetHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void guardar();
          }}
        >
          <div>
            <Label htmlFor="plantillaNombre" className="mb-2 block">Nombre</Label>
            <Input
              id="plantillaNombre"
              data-testid="plantillaNombre"
              value={nombre}
              onChange={(event) => setNombre(event.target.value)}
            />
            {errorNombre ? <p data-testid="errorNombrePlantilla" className="mt-1 text-xs text-destructive">{errorNombre}</p> : null}
          </div>
          <div>
            <Label htmlFor="plantillaDorsal" className="mb-2 block">Dorsal</Label>
            <Input
              id="plantillaDorsal"
              data-testid="plantillaDorsal"
              inputMode="numeric"
              value={dorsal}
              onChange={(event) => setDorsal(event.target.value.replace(/\D/g, ''))}
            />
            {errorDorsal ? <p data-testid="errorDorsalPlantilla" className="mt-1 text-xs text-destructive">{errorDorsal}</p> : null}
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-foreground">Posición principal</p>
            <Segmented
              testId="posicionPrincipalPlantilla"
              columns={3}
              value={posicionPrincipal}
              onChange={(value) => setPosicionPrincipal(value as Posicion)}
              options={POSICIONES.map((value) => ({ value, label: POSICION_LABEL[value] }))}
            />
            {errorPosicion ? <p data-testid="errorPosicionPlantilla" className="mt-1 text-xs text-destructive">{errorPosicion}</p> : null}
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-foreground">Posición alternativa</p>
            <Segmented
              testId="posicionAlternativaPlantilla"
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
              testId="nivelPlantilla"
              columns={3}
              value={nivel}
              onChange={(value) => setNivel(value as Nivel)}
              options={NIVELES.map((value) => ({ value, label: NIVEL_LABEL[value] }))}
            />
            {errorNivel ? <p data-testid="errorNivelPlantilla" className="mt-1 text-xs text-destructive">{errorNivel}</p> : null}
          </div>
          <Button type="submit" data-testid="guardarPlantilla" disabled={guardando}>
            Guardar jugador
          </Button>
        </form>
        <PermisosJugador
          ficha={{ id: fila.id, nombre: fila.nombre, vinculado: fila.vinculado, es_admin: permiso }}
          esPropio={perfil?.id === fila.id}
          llamanteSuperAdmin={isSuperAdmin}
          onCambio={(_id, esAdminFicha) => {
            setPermiso(esAdminFicha);
            void onGuardado();
          }}
          onDejarDeSerAdmin={async () => {
            await recargarPerfil();
            router.push(href('/mi-perfil'));
          }}
        />
      </SheetContent>
    </Sheet>
  );
}

function IconoOrden({ activo, direccion }: { activo: boolean; direccion: DireccionOrden }) {
  if (!activo) return <ArrowUpDown className="size-3 opacity-40" aria-hidden />;
  return direccion === 'asc'
    ? <ArrowUp className="size-3" aria-hidden />
    : <ArrowDown className="size-3" aria-hidden />;
}

function CabeceraOrden({
  clave,
  etiqueta,
  activa,
  direccion,
  onOrdenar,
}: {
  clave: string;
  etiqueta: string;
  activa: boolean;
  direccion: DireccionOrden;
  onOrdenar: () => void;
}) {
  const orden = activa ? (direccion === 'asc' ? 'ascending' : 'descending') : 'none';
  return (
    <TableHead aria-sort={orden}>
      <button
        type="button"
        data-testid={`ordenar-${clave}`}
        onClick={onOrdenar}
        className="inline-flex items-center gap-1 font-bold text-foreground"
      >
        {etiqueta}
        <IconoOrden activo={activa} direccion={direccion} />
      </button>
    </TableHead>
  );
}

async function leerLista(url: string, signal?: AbortSignal): Promise<unknown[]> {
  const response = await fetch(url, { cache: 'no-store', signal });
  if (!response.ok) throw new Error('plantilla');
  const cuerpo: unknown = await response.json();
  if (!cuerpo || typeof cuerpo !== 'object' || !Array.isArray((cuerpo as { data?: unknown }).data)) {
    throw new Error('plantilla');
  }
  return (cuerpo as { data: unknown[] }).data;
}

function Contenido() {
  const { listo } = useSesionCuenta();
  const grupoCtx = useGrupoOpcional();
  const grupoListo = Boolean(grupoCtx?.listo);
  const isAdmin = puedeEditarGrupo(grupoCtx);
  const [adminFilas, setAdminFilas] = useState<FilaAdmin[] | null>(null);
  const [publicas, setPublicas] = useState<FilaPublica[] | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [claveAdmin, setClaveAdmin] = useState<ClaveAdmin>('nombre');
  const [clavePublica, setClavePublica] = useState<ClavePublica>('nombre');
  const [direccion, setDireccion] = useState<DireccionOrden>('asc');
  const [editando, setEditando] = useState<FilaAdmin | null>(null);

  const cargar = useCallback(async (admin: boolean, signal?: AbortSignal) => {
    try {
      const crudas = await leerLista(admin ? '/api/admin/jugadores' : '/api/jugadores', signal);
      if (admin) {
        const filas: FilaAdmin[] = [];
        for (const cruda of crudas) {
          const fila = normalizarFilaAdmin(cruda);
          if (!fila) throw new Error('plantilla');
          filas.push(fila);
        }
        setAdminFilas(filas);
        setPublicas(null);
      } else {
        const filas: FilaPublica[] = [];
        for (const cruda of crudas) {
          const fila = normalizarFilaPublica(cruda);
          if (!fila) throw new Error('plantilla');
          filas.push(fila);
        }
        setPublicas(filas);
        setAdminFilas(null);
      }
      setError(false);
    } catch (fallo: unknown) {
      if (fallo instanceof Error && fallo.name === 'AbortError') return;
      setError(true);
    } finally {
      if (!signal?.aborted) setCargando(false);
    }
  }, []);

  useEffect(() => {
    if (!listo || !grupoListo) return;
    const controlador = new AbortController();
    setCargando(true);
    void cargar(isAdmin, controlador.signal);
    return () => controlador.abort();
  }, [cargar, listo, grupoListo, isAdmin]);

  const alternar = (misma: boolean, elegir: () => void) => {
    if (misma) {
      setDireccion((actual) => (actual === 'asc' ? 'desc' : 'asc'));
      return;
    }
    elegir();
    setDireccion('asc');
  };

  const visiblesAdmin = useMemo(
    () => (adminFilas ? ordenarPlantilla(filtrarPlantilla(adminFilas, busqueda), claveAdmin, direccion) : null),
    [adminFilas, busqueda, claveAdmin, direccion],
  );
  const visiblesPublicas = useMemo(
    () => (publicas ? ordenarPlantillaPublica(filtrarPlantilla(publicas, busqueda), clavePublica, direccion) : null),
    [publicas, busqueda, clavePublica, direccion],
  );

  const lista = (
    <div className="max-w-sm">
      <Label htmlFor="buscarPlantilla" className="mb-2 block">Buscar</Label>
      <Input
        id="buscarPlantilla"
        data-testid="buscarPlantilla"
        value={busqueda}
        onChange={(event) => setBusqueda(event.target.value)}
        placeholder="Nombre o dorsal"
      />
    </div>
  );

  if (!listo || cargando) {
    return (
      <>
        {lista}
        <Skeleton className="h-64 w-full" />
      </>
    );
  }

  if (error || (visiblesAdmin == null && visiblesPublicas == null)) {
    return (
      <>
        {lista}
        <p data-testid="plantilla-error" className="text-sm text-destructive">No se ha podido cargar la plantilla.</p>
      </>
    );
  }

  if (visiblesAdmin) {
    return (
      <>
        {lista}
        <Table data-testid="plantilla-tabla" data-vista="admin">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {COLUMNAS_ADMIN.map((columna) => (
                <CabeceraOrden
                  key={columna.clave}
                  clave={columna.clave}
                  etiqueta={columna.etiqueta}
                  activa={claveAdmin === columna.clave}
                  direccion={direccion}
                  onOrdenar={() => alternar(claveAdmin === columna.clave, () => setClaveAdmin(columna.clave))}
                />
              ))}
              <TableHead className="w-14"><span className="sr-only">Editar</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visiblesAdmin.length === 0 ? (
              <TableRow>
                <TableCell colSpan={COLUMNAS_ADMIN.length + 1} className="text-center text-muted-foreground">
                  <span data-testid="plantilla-vacia">Ningún jugador coincide.</span>
                </TableCell>
              </TableRow>
            ) : visiblesAdmin.map((fila) => (
              <TableRow key={fila.id} data-testid="filaPlantilla" data-jugador-id={fila.id}>
                <TableCell data-testid="plantilla-dorsal" className="tabular-nums">{fila.dorsal}</TableCell>
                <TableCell data-testid="plantilla-nombre">{fila.nombre}</TableCell>
                <TableCell data-testid="plantilla-posicion" data-posicion={fila.posicion_principal ?? ''}>
                  {textoPosicion(fila)}
                </TableCell>
                <TableCell data-testid="plantilla-nivel" data-nivel={fila.nivel ?? ''}>
                  {textoNivel(fila.nivel)}
                </TableCell>
                <TableCell data-testid="plantilla-admin" data-es-admin={fila.es_admin ? 'true' : 'false'}>
                  {textoSiNo(fila.es_admin)}
                </TableCell>
                <TableCell data-testid="plantilla-vinculada" data-vinculado={fila.vinculado ? 'true' : 'false'}>
                  {textoSiNo(fila.vinculado)}
                </TableCell>
                <TableCell>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-9"
                    data-testid="editarJugadorPlantilla"
                    aria-label="Editar jugador"
                    onClick={() => setEditando(fila)}
                  >
                    <Pencil />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {editando ? (
          <PanelEditar
            fila={editando}
            onClose={() => setEditando(null)}
            onGuardado={() => cargar(true)}
          />
        ) : null}
      </>
    );
  }

  const filasPublicas = visiblesPublicas ?? [];
  return (
    <>
      {lista}
      <Table data-testid="plantilla-tabla" data-vista="publica">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {COLUMNAS_PUBLICAS.map((columna) => (
              <CabeceraOrden
                key={columna.clave}
                clave={columna.clave}
                etiqueta={columna.etiqueta}
                activa={clavePublica === columna.clave}
                direccion={direccion}
                onOrdenar={() => alternar(clavePublica === columna.clave, () => setClavePublica(columna.clave))}
              />
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {filasPublicas.length === 0 ? (
            <TableRow>
              <TableCell colSpan={COLUMNAS_PUBLICAS.length} className="text-center text-muted-foreground">
                <span data-testid="plantilla-vacia">Ningún jugador coincide.</span>
              </TableCell>
            </TableRow>
          ) : filasPublicas.map((fila) => (
            <TableRow key={fila.id} data-testid="filaPlantilla" data-jugador-id={fila.id}>
              <TableCell data-testid="plantilla-dorsal" className="tabular-nums">{fila.dorsal}</TableCell>
              <TableCell data-testid="plantilla-nombre">{fila.nombre}</TableCell>
              <TableCell data-testid="plantilla-temporadas" className="tabular-nums">{fila.temporadas}</TableCell>
              <TableCell data-testid="plantilla-jugados" className="tabular-nums">{fila.total_jugados}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </>
  );
}

export default function PlantillaEscritorio() {
  const escritorio = useEscritorioLg();

  return (
    <section
      data-testid="plantilla-escritorio"
      aria-label="Plantilla"
      className="hidden min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-6 lg:flex"
    >
      <h1 data-testid="plantilla-heading" className="font-poppins text-xl font-bold text-foreground">
        Plantilla
      </h1>
      {escritorio ? <Contenido /> : null}
    </section>
  );
}
