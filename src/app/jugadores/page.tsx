'use client';
import { SupabaseJugadorResponse } from '@/types/SupabaseJugadorResponse';
import { Jugador } from '@/types/Jugador';
import JugadorImage from '@/components/JugadorImage';
import PlantillaEscritorio from '@/components/PlantillaEscritorio';
import { useEffect, useMemo, useState } from "react";
import SkeletonJugadores from '@/components/SkeletonJugadores';
import Link from 'next/link';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { useHrefGrupo } from '@/hooks/useHrefGrupo';

type SortKey = 'nombre' | 'total_jugados';
type SortDir = 'asc' | 'desc';

function PlantillaMovil() {
  const href = useHrefGrupo();
  const [apiResponse, setApiResponse] = useState<SupabaseJugadorResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [sortKey, setSortKey] = useState<SortKey>('total_jugados');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  const fetchData = async () => {
    try {
      const response = await fetch('/api/jugadores', { cache: 'no-store'});

      if (!response.ok) {
        throw new Error("Network response was not ok");
      }

      setApiResponse(await response.json());
    } catch (error) {
      console.log(error);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchData();
  }, []);

  const jugadores = useMemo(() => {
    const data = apiResponse?.data ?? [];
    return [...data].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'nombre') {
        cmp = a.nombre.localeCompare(b.nombre, 'es');
      } else {
        cmp = (a.total_jugados ?? 0) - (b.total_jugados ?? 0);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [apiResponse, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'nombre' ? 'asc' : 'desc');
    }
  };

  const SortIcon = ({ column }: { column: SortKey }) => {
    if (sortKey !== column) {
      return <ArrowUpDown className="size-3 opacity-40" aria-hidden />;
    }
    return sortDir === 'asc'
      ? <ArrowUp className="size-3" aria-hidden />
      : <ArrowDown className="size-3" aria-hidden />;
  };

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4">
      { loading ? ( <SkeletonJugadores/>
        ) : (
        <>
          <h1 data-testid="jugadores-heading" className="text-center font-poppins text-xl font-bold text-foreground">Jugadores</h1>
          { jugadores.length > 0 ? (
            <Card className="shadow-sm">
              <CardContent className="p-2">
                <Table data-testid="jugadores-table">
                  <TableHeader>
                    <TableRow data-testid="jugadores-table-header" className="hover:bg-transparent">
                      <TableHead className="w-11"></TableHead>
                      <TableHead aria-sort={sortKey === 'nombre' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                        <button
                          type="button"
                          data-testid="jugadores-header-nombre"
                          onClick={() => toggleSort('nombre')}
                          className="inline-flex items-center gap-1 font-bold text-foreground"
                        >
                          Nombre
                          <SortIcon column="nombre" />
                        </button>
                      </TableHead>
                      <TableHead data-testid="jugadores-header-temporadas" className="w-8 text-center text-xs font-bold text-foreground">
                        T
                      </TableHead>
                      <TableHead
                        className="w-8 text-center"
                        aria-sort={sortKey === 'total_jugados' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                      >
                        <button
                          type="button"
                          data-testid="jugadores-header-total-jugados"
                          onClick={() => toggleSort('total_jugados')}
                          className="inline-flex items-center justify-center gap-1 font-bold text-foreground"
                        >
                          J
                          <SortIcon column="total_jugados" />
                        </button>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {jugadores.map((jugador: Jugador) => (
                      <TableRow data-testid="jugadores-row" key={jugador.id}>
                        <TableCell className="w-11 p-2">
                          <Link href={href(`/jugadorDetalle/${jugador.id}`)} className="block">
                            <div className="size-8 overflow-hidden rounded-full bg-muted ring-1 ring-border">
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
                        <TableCell className="p-2 font-medium text-foreground">
                          <Link href={href(`/jugadorDetalle/${jugador.id}`)} data-testid="jugadores-enlace" className="flex items-center gap-2">
                            <Badge variant="secondary" className="scoreboard-num shrink-0 min-w-[1.75rem] justify-center rounded-full text-xs font-bold">
                              {jugador.dorsal}
                            </Badge>
                            <span className="truncate">{jugador.nombre}</span>
                          </Link>
                        </TableCell>
                        <TableCell data-testid="jugadores-temporadas" className="p-2 text-center text-muted-foreground">
                          <Link href={href(`/jugadorDetalle/${jugador.id}`)} className="block">
                            {jugador.temporadas ?? 0}
                          </Link>
                        </TableCell>
                        <TableCell data-testid="jugadores-total-jugados" className="p-2 text-center font-medium text-foreground">
                          <Link href={href(`/jugadorDetalle/${jugador.id}`)} className="block">
                            {jugador.total_jugados ?? 0}
                          </Link>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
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

export default function Jugadores() {
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col lg:hidden">
        <PlantillaMovil />
      </div>
      <PlantillaEscritorio />
    </>
  );
}
