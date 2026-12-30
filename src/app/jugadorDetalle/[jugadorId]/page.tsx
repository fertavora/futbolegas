'use client';
import { use, useEffect, useState } from "react";
import { useRouter } from 'next/navigation';
import JugadorImage from '@/components/JugadorImage';
import { TarjetaFichaJugador } from '@/components/TarjetaFichaJugador';
import { SupabaseJugadorDetalleResponse } from "@/types/SupabaseJugadorDetalleResponse";
import { SupabaseJugadorAlineacionesResponse } from "@/types/SupabaseJugadorAlineacionesResponse";
import dayjs from '@/lib/dayjsConfig';
import { nowInLeagueTimezone } from '@/lib/dateUtils';
import { Alineacion } from "@/types/Alineacion";
import PartidoCard from "@/components/PartidoCard";
import { EstrellasCampeon, TitulosCampeon } from '@/components/TitulosCampeon';
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { AccionFichaObjecion } from '@/lib/objecionesNivel';
import { useHrefGrupo } from '@/hooks/useHrefGrupo';

export default function JugadorDetalle({ params }: {params: Promise<{ jugadorId: string }>}) {
  const nowLocalISO: string = nowInLeagueTimezone();
  const router = useRouter();
  const href = useHrefGrupo();
  const [jugadorDetalleResponse, setJugadorDetalleResponse] = useState<SupabaseJugadorDetalleResponse | null>(null);
  const [jugadorAlineacionesResponse, setJugadorAlineacionesResponse] = useState<SupabaseJugadorAlineacionesResponse | null>(null);
  const [accionObjecion, setAccionObjecion] = useState<AccionFichaObjecion>('oculto');
  const [loading, setLoading] = useState<boolean>(true);
  const { jugadorId } = use(params);

  const getJugadorDetalleData = async (id: string) => {
    try {
      const [jugadorResponse, alineacionesResponse, objecionResponse] = await Promise.all([
        fetch(`/api/jugadores/${id}`, { cache: 'no-store' }),
        fetch(`/api/jugadores/${id}/alineaciones`, { cache: 'no-store' }),
        fetch(`/api/jugadores/${id}/objeciones`, { cache: 'no-store' }),
      ]);

      if (!jugadorResponse.ok) {
        throw new Error("Network response was not ok");
      }

      setJugadorDetalleResponse(await jugadorResponse.json());
      setJugadorAlineacionesResponse(await alineacionesResponse.json());

      if (objecionResponse.ok) {
        const estado = await objecionResponse.json() as { accion?: AccionFichaObjecion };
        if (estado.accion) setAccionObjecion(estado.accion);
      }
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
      setLoading(true);
      setAccionObjecion('oculto');
      void getJugadorDetalleData(jugadorId);
    }, [jugadorId]);

  const jugador = jugadorDetalleResponse?.data?.[0];
  const mostrarNivel = jugador != null && Object.prototype.hasOwnProperty.call(jugador, 'nivel');

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4">
      {loading ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 p-6">
            <Skeleton className="size-[72px] rounded-full" />
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-28" />
          </CardContent>
        </Card>
      ) : jugador ? (
        <>
          <Card>
            <CardContent className="flex flex-col items-center gap-1 p-6">
              <div className="mb-2 flex flex-col items-center">
                <EstrellasCampeon total={jugador.titulos?.length ?? 0} />
                <div className="size-[72px] overflow-hidden rounded-full bg-muted ring-2 ring-border">
                  <JugadorImage
                    avatarImage={jugador.avatar_image}
                    alt="User Avatar"
                    width={72}
                    height={72}
                    className="size-full object-cover"
                  />
                </div>
              </div>
              <h1 data-testid="jugador-nombre" className="text-center font-poppins text-xl font-bold text-foreground">{jugador.nombre}</h1>
              <p data-testid="jugador-dorsal" className="scoreboard-num text-sm font-semibold text-muted-foreground">Dorsal #{jugador.dorsal}</p>
              <TitulosCampeon titulos={jugador.titulos ?? []} />
            </CardContent>
          </Card>
          <TarjetaFichaJugador
            key={`${jugador.id}-${accionObjecion}`}
            jugador={jugador}
            mostrarNivel={mostrarNivel}
            accionInicial={accionObjecion}
          />
          {
            jugadorAlineacionesResponse!.data.length === 0 ?
            ( <p className="text-center text-sm text-muted-foreground">No ha jugado partidos.</p> )
            :
            (
              <>
              <h2 data-testid="jugador-partidos-titulo" className="text-center font-poppins text-base font-bold text-foreground">Partidos Jugados</h2>
              <div data-testid="jugador-partidos-table" className="space-y-3">
                {
                  jugadorAlineacionesResponse!.data
                    .filter((alineacion) => dayjs.utc(alineacion.partido.fecha).isBefore(dayjs.utc(nowLocalISO)))
                    .map((alineacion: Alineacion, index: number) => (
                      <Card
                        data-testid="jugador-partido-row"
                        key={alineacion.id}
                        className="cursor-pointer shadow-sm transition-shadow active:shadow-none"
                        onClick={() => router.push(href(`/partidoDetalle/${alineacion.partido.id}`))}
                      >
                        <CardContent className="p-4">
                          <PartidoCard
                            partido={alineacion.partido}
                            showTemporada={false}
                            invert={index % 2 === 0}
                            showPlayerDetails={{
                              puntos: alineacion.puntos,
                              equipo: alineacion.equipo?.nombre ?? 'Sin equipo',
                            }}
                          />
                        </CardContent>
                      </Card>
                    ))
                }
              </div>
              </>
            )
          }
        </>
      ) : (
        <p className="text-center text-sm text-muted-foreground">No se pudo cargar el jugador.</p>
      )}
    </main>
  )

}
