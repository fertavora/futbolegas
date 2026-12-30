'use client';
import { useEffect, useState } from "react";
import { useRouter } from 'next/navigation';
import { Partido } from '@/types/Partido';
import dayjs from '@/lib/dayjsConfig';
import { nowInLeagueTimezone } from '@/lib/dateUtils';
import { SupabasePartidoResponse } from "@/types/SupabasePartidoResponse";
import SkeletonPartidos from '@/components/SkeletonPartidos';
import PartidoCard from "@/components/PartidoCard";
import SeasonSelector from "@/components/SeasonSelector";
import { useTemporadas } from '@/hooks/useTemporadas';
import { Card, CardContent } from "@/components/ui/card";
import { useHrefGrupo } from '@/hooks/useHrefGrupo';

export default function Partidos() {
  const nowLocalISO: string = nowInLeagueTimezone();
  const router = useRouter();
  const href = useHrefGrupo();
  const [apiResponse, setApiResponse] = useState<SupabasePartidoResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const { temporadas, selectedTemporadaId, setSelectedTemporadaId, loadTemporadas } = useTemporadas();

  const fetchPartidos = async (temporadaId: number) => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/partidos?temporadaId=${temporadaId}`, { cache: 'no-store' });
      if (!response.ok) throw new Error("Network response was not ok");
      setApiResponse(await response.json());
    } catch (err) {
      console.error(err);
      setError('Error al cargar los partidos.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const init = async () => {
      setLoading(true);
      setError(null);
      try {
        // Fetch season list and partidos in parallel.
        // Both use getTemporadaActualId server-side, so they always agree on the active season.
        const [, partidosRes] = await Promise.all([
          loadTemporadas(),
          fetch('/api/partidos', { cache: 'no-store' }),
        ]);
        if (!partidosRes.ok) throw new Error("Network response was not ok");
        setApiResponse(await partidosRes.json());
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

  const seasonName = temporadas.find(t => t.id === selectedTemporadaId)?.nombre;

  return (
    <main data-testid="pagina-partidos" className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4 lg:max-w-6xl lg:p-6">
      { loading ? ( <SkeletonPartidos/>
        ) : error ? (
        <Card className="border-destructive/30">
          <CardContent className="p-6">
            <p className="text-center text-sm text-destructive">{error}</p>
          </CardContent>
        </Card>
        ) : (
        <>
          <div data-testid="cabecera-partidos" className="text-center lg:flex lg:items-center lg:justify-between lg:gap-4 lg:text-left">
            <h1 data-testid="partidos-heading" className="font-poppins text-xl font-bold text-foreground lg:text-2xl">{seasonName}</h1>
            {temporadas.length > 0 && (
              <SeasonSelector
                temporadas={temporadas}
                selectedId={selectedTemporadaId}
                onChange={(id) => {
                  setSelectedTemporadaId(id);
                  fetchPartidos(id);
                }}
                className="lg:mb-0 lg:shrink-0 lg:justify-end"
              />
            )}
          </div>
          { apiResponse?.data && apiResponse.data.length > 0 ? (
            <div data-testid="rejilla-partidos" className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0 2xl:grid-cols-3">
              {apiResponse.data
                .filter((partido) => dayjs.utc(partido.fecha).isBefore(dayjs.utc(nowLocalISO)))
                .map((partido: Partido, index: number) => (
                <Card
                  key={partido.id}
                  data-testid="partido-card-item"
                  data-partido-id={partido.id}
                  className="cursor-pointer shadow-sm transition-shadow active:shadow-none lg:hover:shadow-md"
                  onClick={() => router.push(href(`/partidoDetalle/${partido.id}`))}
                >
                  <CardContent className="p-4">
                    {index % 2 === 0 ? (
                      <PartidoCard partido={partido} showTemporada={false} invert={true} />
                    ) : (
                      <PartidoCard partido={partido} showTemporada={false} invert={false} />
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
            ) : (
              <p className="text-center text-sm text-muted-foreground">No hay datos.</p>
            )
          }
        </>
        )
      }
    </main>
  );
}
