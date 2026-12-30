'use client';
import { useCallback, useEffect, useState } from "react";
import { useRouter } from 'next/navigation';
import dayjs from '@/lib/dayjsConfig';
import { es } from 'date-fns/locale';
import { SupabasePartidoAlineacionesResponse } from '@/types/SupabasePartidoAlineacionesResponse';
import { PlusCircleIcon, UserGroupIcon, PencilIcon } from '@heroicons/react/24/outline';
import InscripcionPartido from '@/components/InscripcionPartido';
import CrearPartidoButton from '@/components/CrearPartidoButton';
import ProximoPartidoVacio from '@/components/ProximoPartidoVacio';
import { tieneResultadoGuardado } from '@/lib/marcadorPartido';
import { useSesionCuenta } from '@/components/SesionCuenta';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import { puedeEditarGrupo } from '@/lib/grupo';
import { mostrarCrearPartido } from '@/lib/crearPartido';
import { accionesAdminProximoPartido } from '@/lib/equiposArmados';
import { Alineacion } from '@/types/Alineacion';
import DialogQuitarJugadorPartido from '@/components/DialogQuitarJugadorPartido';
import DialogAgregarJugadorPartido from '@/components/DialogAgregarJugadorPartido';
import SkeletonProximoPartidoCompleto from '@/components/SkeletonProximoPartidoCompleto';
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Input } from "@/components/ui/input"
import { Card, CardContent } from "@/components/ui/card"
import { mergeDateAndTime, toLocalISOString } from "@/lib/dateUtils"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { toast } from "sonner";
import FilaCampoPartido from '@/components/FilaCampoPartido';
import SelectorCampoPartido from '@/components/SelectorCampoPartido';
import { useHrefGrupo } from '@/hooks/useHrefGrupo';

export default function FichaProximoPartido({ cromo = 'pagina' }: { cromo?: 'pagina' | 'columna' }) {
  const router = useRouter();
  const href = useHrefGrupo();
  // DIALOG QUITAR JUGADOR
  const [alineacionQuitar, setAlineacionQuitar] = useState<Alineacion | undefined>();
  const [isDialogQuitarJugadorPartidoOpen, setIsDialogQuitarJugadorPartidoOpen] = useState(false);
  const handleCloseDialogQuitarJugadorPartidoOpen = () => setIsDialogQuitarJugadorPartidoOpen(false);
  const handleOpenDialogQuitarJugadorPartido = (alineacion: Alineacion) => {
    setAlineacionQuitar(alineacion);
    setIsDialogQuitarJugadorPartidoOpen(true);
  };
  const handleConfirmDialogQuitarJugadorPartidoOpen = async (alineacion: Alineacion | undefined) => {
    try {
      await fetch(`/api/partidos/${alineacion?.partido.id}/alineaciones/${alineacion?.jugador.id}`, {
        cache: 'no-store',
        method: 'DELETE'
      });
      toast.success('Jugador quitado de la convocatoria.');
      fetchData();
    } catch (error) {
      console.log(error);
      toast.error('No se pudo quitar al jugador.');
    } finally {
      setIsDialogQuitarJugadorPartidoOpen(false);
    }
  };

  // DIALOG AGREGAR JUGADOR
  const [isDialogAgregarJugadorPartidoOpen, setIsDialogAgregarJugadorPartidoOpen] = useState(false);
  const handleCloseDialogAgregarJugadorPartidoOpen = () => {
    setIsDialogAgregarJugadorPartidoOpen(false);
    fetchData();
  };
  const handleOpenDialogAgregarJugadorPartido = () => setIsDialogAgregarJugadorPartidoOpen(true);

  const goToArmar = (partidoId: number) => {
    router.push(href(`/armarEquipos/${partidoId}`));
  }

  const { listo: authResuelta } = useSesionCuenta();
  const isAdmin = puedeEditarGrupo(useGrupoOpcional());
  const [apiResponse, setApiResponse] = useState<SupabasePartidoAlineacionesResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [editDate, setEditDate] = useState<Date | null>(null);
  const [editTime, setEditTime] = useState<string>("20:00");
  const [isEditingDate, setIsEditingDate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editCampoId, setEditCampoId] = useState<number | null>(null);

  const handleEditDate = () => {
    if (apiResponse?.data.partido.fecha) {
      // Treat stored fecha as naive local: read its UTC components and build a
      // local Date with the same wall-clock values.
      const u = dayjs.utc(apiResponse.data.partido.fecha);
      const d = new Date(u.year(), u.month(), u.date(), u.hour(), u.minute());
      setEditDate(d);
      setEditTime(
        `${String(u.hour()).padStart(2, "0")}:${String(u.minute()).padStart(2, "0")}`
      );
    }
    const campoActual = apiResponse?.data.partido.campo_id;
    setEditCampoId(campoActual != null ? Number(campoActual) : null);
    setIsEditingDate(true);
  };

  const handleSaveDate = async () => {
    if (!editDate || !apiResponse?.data.partido.id) return;
    setSaving(true);
    try {
      const res = await fetch('/api/partidos', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: apiResponse.data.partido.id,
          date: toLocalISOString(editDate),
          campo_id: editCampoId,
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      toast.success('Fecha actualizada correctamente.');
      setIsEditingDate(false);
      fetchData();
    } catch (e) {
      console.error(e);
      toast.error('No se pudo guardar la fecha. Inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  };

  const fetchData = useCallback(async () => {
    try {
      const responseNextGame = await fetch('/api/partidos?filter=next', { cache: 'no-store' });
      const responseNextGameJson = await responseNextGame.json();
      const siguiente = (responseNextGameJson.data ?? []).find(
        (partido: { equipo1_goles?: unknown; equipo2_goles?: unknown }) =>
          !tieneResultadoGuardado(partido.equipo1_goles, partido.equipo2_goles),
      );
      if (siguiente) {
        const nextPartidoId = siguiente.id;
        const response = await fetch(`/api/partidos/${nextPartidoId}/alineaciones`, { cache: 'no-store' });

        if (!response.ok) {
          throw new Error("Network response was not ok");
        }

        const responseData = await response.json()
        setApiResponse(responseData);
      } else {
        setApiResponse(null);
      }

    } catch (error) {
      console.log(error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const alineaciones = apiResponse?.data.alineaciones ?? [];
  const acciones = accionesAdminProximoPartido(
    isAdmin,
    alineaciones.map((fila) => ({ estado: fila.estado, equipoId: fila.equipo?.id ?? null })),
  );
  const titulares = alineaciones.filter((fila) => (fila.estado ?? 'titular') === 'titular').length;
  const puedeAnadirJugador = acciones.anadirJugador;

  const contenido = (
    <>
      { loading ? ( <SkeletonProximoPartidoCompleto/> )
          : apiResponse ? (
            <Card data-testid="proximo-partido-ficha" data-partido-id={apiResponse.data.partido.id}>
              <CardContent className="space-y-3 pt-6">
                <FilaCampoPartido campo={apiResponse.data.partido.campo} />
                <InscripcionPartido
                  partidoId={apiResponse.data.partido.id}
                  fecha={apiResponse.data.partido.fecha}
                  temporadaNombre={apiResponse.data.partido.temporada?.nombre}
                  alineaciones={apiResponse.data.alineaciones}
                  equipo1={apiResponse.data.partido.equipo1}
                  equipo2={apiResponse.data.partido.equipo2}
                  onChanged={fetchData}
                  onQuitar={handleOpenDialogQuitarJugadorPartido}
                  fechaTestId="proximoPartidoFecha"
                  horaTestId="proximoPartidoHora"
                  columnasEscritorio={cromo === 'pagina'}
                  accionesAdmin={(acciones.editarFecha || puedeAnadirJugador) ? (
                    <>
                      {acciones.editarFecha ? (
                        <Popover open={isEditingDate} onOpenChange={setIsEditingDate}>
                          <PopoverTrigger asChild>
                            <Button
                              data-testid="editarPartidoFecha"
                              onClick={handleEditDate}
                              variant="outline"
                              className="min-h-11"
                            >
                              <PencilIcon />
                              Editar fecha
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent className="w-auto p-0" align="center">
                            <Calendar
                              mode="single"
                              selected={editDate ?? undefined}
                              onSelect={(d) => setEditDate(mergeDateAndTime(d, editTime))}
                              locale={es}
                              initialFocus
                            />
                            <div className="border-t p-3">
                              <SelectorCampoPartido
                                value={editCampoId}
                                onChange={setEditCampoId}
                                testId="editar-partido-campo"
                                preseleccionarDefecto={false}
                              />
                            </div>
                            <div className="border-t p-3 flex items-center gap-2">
                              <label htmlFor="editPartidoHora" className="text-sm font-medium">Hora</label>
                              <Input
                                id="editPartidoHora"
                                data-testid="editPartidoTime"
                                type="time"
                                value={editTime}
                                onChange={(e) => {
                                  const newTime = e.target.value;
                                  setEditTime(newTime);
                                  if (editDate) setEditDate(mergeDateAndTime(editDate, newTime));
                                }}
                                className="w-32"
                              />
                            </div>
                            <div className="flex justify-end gap-2 p-3 pt-0">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setIsEditingDate(false)}
                                disabled={saving}
                              >
                                Cancelar
                              </Button>
                              <Button
                                data-testid="guardarPartidoFecha"
                                size="sm"
                                onClick={handleSaveDate}
                                disabled={saving}
                              >
                                {saving ? 'Guardando...' : 'Guardar'}
                              </Button>
                            </div>
                          </PopoverContent>
                        </Popover>
                      ) : null}
                      {puedeAnadirJugador ? (
                        <Button
                          data-testid="agregarJugadorPartido"
                          onClick={() => handleOpenDialogAgregarJugadorPartido()}
                          variant="outline"
                          className="min-h-11"
                        >
                          <PlusCircleIcon />
                          Añadir jugador
                        </Button>
                      ) : null}
                    </>
                  ) : null}
                  accionArmar={acciones.armarEquipos ? (
                    <Button
                      data-testid="armarEquiposProximoPartido"
                      onClick={() => goToArmar(apiResponse.data.partido.id)}
                      variant="outline"
                      className="min-h-11"
                    >
                      <UserGroupIcon />
                      Armar equipos
                    </Button>
                  ) : null}
                />
              </CardContent>
            </Card>
          ) : (
            <ProximoPartidoVacio
              accion={mostrarCrearPartido({
                sesionLista: authResuelta,
                esAdmin: isAdmin,
                hayPartido: false,
              }) ? (
                <CrearPartidoButton onCreado={() => { void fetchData(); }} />
              ) : null}
            />
          ) }
      {/* >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>> DIALOG QUITAR JUGADOR */}
      {isDialogQuitarJugadorPartidoOpen && (
        <DialogQuitarJugadorPartido
          onClose={handleCloseDialogQuitarJugadorPartidoOpen}
          onConfirm={() => handleConfirmDialogQuitarJugadorPartidoOpen(alineacionQuitar)}
          alineacion={alineacionQuitar}
        />
      )}

      {/* >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>> DIALOG AGREGAR JUGADOR */}
      {isDialogAgregarJugadorPartidoOpen && (
        <DialogAgregarJugadorPartido
          partidoId={apiResponse?.data.partido.id}
          jugadoresConvocadosIds={apiResponse?.data.alineaciones.map((a) => a.jugador.id) ?? []}
          titulares={titulares}
          onClose={handleCloseDialogAgregarJugadorPartidoOpen}
          onSuccess={fetchData}
        />
      )}
    </>
  );

  if (cromo === 'columna') return contenido;

  return (
    <main
      data-testid="proximo-partido"
      data-auth-resuelta={authResuelta ? 'true' : 'false'}
      className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4 lg:max-w-6xl lg:p-6"
    >
      {contenido}
    </main>
  );
}
