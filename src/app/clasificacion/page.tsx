'use client';
import { PosicionItem } from '@/types/PosicionItem';
import JugadorImage from '@/components/JugadorImage';
import SeasonSelector from '@/components/SeasonSelector';
import { useEffect, useState } from "react";
import SkeletonClasificacionCompleta from '@/components/SkeletonClasificacionCompleta';
import Link from 'next/link';
import { useTemporadas } from '@/hooks/useTemporadas';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useHrefGrupo } from '@/hooks/useHrefGrupo';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import LineaSistemaPuntos from '@/components/LineaSistemaPuntos';
import { PUNTOS_POR_DEFECTO, type SistemaPuntos } from '@/lib/sistemaPuntos';

const MEDALS = ['🥇', '🥈', '🥉'];

function CabeceraEstadistica({ corta, completa }: { corta: string; completa: string }) {
  return (
    <TableHead className="text-center lg:px-3 lg:py-2.5">
      <span className="lg:hidden">{corta}</span>
      <span className="hidden lg:inline">{completa}</span>
    </TableHead>
  );
}

export default function Clasificacion() {
  const href = useHrefGrupo();
  const grupoCtx = useGrupoOpcional();
  const [apiClasificacion, setApiClasificacion] = useState<PosicionItem[]>([]);
  const [sistemaPuntos, setSistemaPuntos] = useState<SistemaPuntos | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const { temporadas, selectedTemporadaId, setSelectedTemporadaId, loadTemporadas } = useTemporadas();
  const [temporadaActivaId, setTemporadaActivaId] = useState<number | null>(null);

  const fetchClasificacion = async (temporadaId: number) => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/clasificacion?temporadaId=${temporadaId}`, { cache: 'no-store' });
      if (!response.ok) throw new Error("Network response was not ok");
      const json = await response.json();
      setApiClasificacion(json.data);
    } catch (err) {
      console.error(err);
      setError('Error al cargar la clasificación.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const init = async () => {
      setLoading(true);
      setError(null);
      try {
        // Fetch season list and clasificacion in parallel.
        // Both use getTemporadaActualId server-side, so they always agree on the active season.
        const [activaId, clasificacionRes] = await Promise.all([
          loadTemporadas(),
          fetch('/api/clasificacion', { cache: 'no-store' }),
        ]);
        if (!clasificacionRes.ok) throw new Error("Network response was not ok");
        const json = await clasificacionRes.json();
        setApiClasificacion(json.data);
        setTemporadaActivaId(activaId);
        try {
          const puntosRes = await fetch('/api/grupos/sistema-puntos', { cache: 'no-store' });
          if (puntosRes.ok) {
            const puntosJson = await puntosRes.json() as SistemaPuntos;
            setSistemaPuntos({
              puntos_victoria: Number(puntosJson.puntos_victoria ?? PUNTOS_POR_DEFECTO.puntos_victoria),
              puntos_empate: Number(puntosJson.puntos_empate ?? PUNTOS_POR_DEFECTO.puntos_empate),
              puntos_derrota: Number(puntosJson.puntos_derrota ?? PUNTOS_POR_DEFECTO.puntos_derrota),
            });
          }
        } catch (puntosError) {
          console.error(puntosError);
        }
      } catch (err) {
        console.error(err);
        setError('Error al cargar los datos.');
      } finally {
        setLoading(false);
      }
    };
    init();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main data-testid="pagina-clasificacion" className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4 lg:max-w-4xl lg:p-6">
      { loading ? ( <SkeletonClasificacionCompleta/>)
      : (
        <>
          {error ? (
            <Card className="border-destructive/30">
              <CardContent className="p-6">
                <p className="text-center text-sm text-destructive">{error}</p>
              </CardContent>
            </Card>
          ) : (
          <div data-testid="cabecera-clasificacion" className="text-center lg:flex lg:items-center lg:justify-between lg:gap-4 lg:text-left">
            <h1 data-testid="titleClasificacion" className="font-poppins text-xl font-bold text-foreground lg:text-2xl">
              <span aria-hidden>🏆</span> Clasificación
            </h1>
            {temporadas.length > 0 && (
              <SeasonSelector
                temporadas={temporadas}
                selectedId={selectedTemporadaId}
                onChange={(id) => {
                  setSelectedTemporadaId(id);
                  fetchClasificacion(id);
                }}
                className="lg:mb-0 lg:shrink-0 lg:justify-end"
              />
            )}
          </div>
          )}
          <LineaSistemaPuntos
            sistema={sistemaPuntos ?? PUNTOS_POR_DEFECTO}
            slug={grupoCtx?.grupo?.slug}
            mostrarLinea={!error && Boolean(sistemaPuntos) && temporadaActivaId != null && selectedTemporadaId === temporadaActivaId}
          />
          {error ? null : (
          <Card className="shadow-sm">
            <CardContent className="p-2 lg:p-4">
              <Table data-testid='clasificacionTable'>
                <TableHeader>
                  <TableRow data-testid="headerTableClasificacion" className="hover:bg-transparent">
                    <TableHead className="w-8 lg:w-10"></TableHead>
                    <TableHead className="w-9 lg:w-12"></TableHead>
                    <TableHead className="lg:px-3 lg:py-2.5">
                      <span className="hidden lg:inline">Jugador</span>
                    </TableHead>
                    <TableHead className="text-center font-bold text-foreground lg:px-3 lg:py-2.5">Pts</TableHead>
                    <CabeceraEstadistica corta="J" completa="Jugados" />
                    <CabeceraEstadistica corta="G" completa="Ganados" />
                    <CabeceraEstadistica corta="E" completa="Empatados" />
                    <CabeceraEstadistica corta="P" completa="Perdidos" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {apiClasificacion.map((jugador, index) => (
                    <TableRow data-testid='jugadorRow' data-jugador-id={jugador.id} key={jugador.id} className="text-xs lg:text-sm">
                      <TableCell className="p-1 lg:px-3 lg:py-2.5">
                        <Link href={href(`/jugadorDetalle/${jugador.id}`)} className="flex items-center justify-center">
                          <span className="flex size-6 items-center justify-center text-sm">
                            {MEDALS[index] ?? <span className="text-[11px] font-bold text-muted-foreground">{index + 1}</span>}
                          </span>
                        </Link>
                      </TableCell>
                      <TableCell className="p-1 lg:px-3 lg:py-2.5">
                        <Link href={href(`/jugadorDetalle/${jugador.id}`)} className="block">
                          <div className="size-7 overflow-hidden rounded-full bg-muted ring-1 ring-border lg:size-8">
                            <JugadorImage
                              avatarImage={jugador.avatar_image}
                              alt="User Avatar"
                              width={32}
                              height={32}
                              className="object-cover"
                            />
                          </div>
                        </Link>
                      </TableCell>
                      <TableCell className="p-1 lg:px-3 lg:py-2.5 font-medium text-foreground">
                        <Link href={href(`/jugadorDetalle/${jugador.id}`)} className="block truncate">
                          {jugador.nombre}
                        </Link>
                      </TableCell>
                      <TableCell className="p-1 lg:px-3 lg:py-2.5 text-center font-bold text-foreground">
                        <Link href={href(`/jugadorDetalle/${jugador.id}`)} className="block">
                          {jugador.puntos}
                        </Link>
                      </TableCell>
                      <TableCell className="p-1 lg:px-3 lg:py-2.5 text-center text-muted-foreground">
                        <Link href={href(`/jugadorDetalle/${jugador.id}`)} className="block">
                          {jugador.jugados}
                        </Link>
                      </TableCell>
                      <TableCell className="p-1 lg:px-3 lg:py-2.5 text-center text-muted-foreground">
                        <Link href={href(`/jugadorDetalle/${jugador.id}`)} className="block">
                          {jugador.ganados}
                        </Link>
                      </TableCell>
                      <TableCell className="p-1 lg:px-3 lg:py-2.5 text-center text-muted-foreground">
                        <Link href={href(`/jugadorDetalle/${jugador.id}`)} className="block">
                          {jugador.empatados}
                        </Link>
                      </TableCell>
                      <TableCell className="p-1 lg:px-3 lg:py-2.5 text-center text-muted-foreground">
                        <Link href={href(`/jugadorDetalle/${jugador.id}`)} className="block">
                          {jugador.perdidos}
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
          )}
        </>
      )}
    </main>
  );
}
