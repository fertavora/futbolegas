'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import JugadorImage from '@/components/JugadorImage';
import { type ObjecionAdmin } from '@/components/ObjecionesNivelAdmin';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { avisarPendientes } from '@/lib/invitacionesAdmin';
import { etiquetaNivel, presentacionObjecionAdmin } from '@/lib/objecionesNivel';

export default function ObjecionesEscritorio() {
  const [objeciones, setObjeciones] = useState<ObjecionAdmin[] | null>(null);
  const [error, setError] = useState(false);
  const [resolviendoId, setResolviendoId] = useState<number | null>(null);

  const cargar = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/objeciones-nivel', { cache: 'no-store' });
      if (!response.ok) throw new Error('objeciones');
      const payload = await response.json() as { data?: ObjecionAdmin[] };
      setObjeciones(payload.data ?? []);
      setError(false);
    } catch (causa) {
      console.error(causa);
      setError(true);
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const resolver = async (objecion: ObjecionAdmin, accion: 'aceptar' | 'rechazar') => {
    setResolviendoId(objecion.id);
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
      toast.success(
        accion === 'aceptar'
          ? `Nivel de ${objecion.objetado.nombre} actualizado a ${etiquetaNivel(objecion.nivel_sugerido)}`
          : 'Objeción rechazada',
      );
      await cargar();
      avisarPendientes();
    } catch {
      toast.error(accion === 'aceptar' ? 'No se pudo cambiar el nivel' : 'No se pudo rechazar la objeción');
    } finally {
      setResolviendoId(null);
    }
  };

  return (
    <>
      <h1 data-testid="titulo-objeciones" className="flex items-center gap-3 font-poppins text-2xl font-bold text-foreground">
        Objeciones
        {objeciones ? (
          <span
            data-testid="contador-objeciones-pagina"
            className="inline-flex min-w-7 items-center justify-center rounded-full bg-primary/15 px-2 py-0.5 text-sm font-semibold tabular-nums text-primary"
          >
            {objeciones.length}
          </span>
        ) : null}
      </h1>

      {error ? (
        <p className="text-sm text-destructive">No se pudieron cargar las objeciones.</p>
      ) : objeciones === null ? (
        <Skeleton data-testid="objeciones-cargando" className="h-40 w-full" />
      ) : objeciones.length === 0 ? (
        <p data-testid="objeciones-vacio" className="text-sm text-muted-foreground">
          No hay objeciones pendientes
        </p>
      ) : (
        <Card className="shadow-sm">
          <CardContent className="p-2 lg:p-4">
            <Table data-testid="tabla-objeciones" aria-label="Objeciones pendientes">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="lg:px-3 lg:py-2.5">Jugador</TableHead>
                  <TableHead className="whitespace-nowrap lg:px-3 lg:py-2.5">Nivel actual</TableHead>
                  <TableHead className="whitespace-nowrap lg:px-3 lg:py-2.5">Nivel propuesto</TableHead>
                  <TableHead className="lg:px-3 lg:py-2.5">Motivo</TableHead>
                  <TableHead className="lg:px-3 lg:py-2.5">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {objeciones.map((objecion) => {
                  const vista = presentacionObjecionAdmin({
                    nivelActual: objecion.nivel_actual,
                    nivelSugerido: objecion.nivel_sugerido,
                    nivelJugador: objecion.nivel_jugador,
                  });
                  const ocupado = resolviendoId === objecion.id;
                  return (
                    <TableRow
                      key={objecion.id}
                      data-testid="fila-objecion"
                      data-objetado-id={objecion.objetado.id}
                      className="text-sm"
                    >
                      <TableCell className="lg:px-3 lg:py-2.5">
                        <div className="flex items-center gap-3">
                          <div className="size-8 shrink-0 overflow-hidden rounded-full bg-muted ring-1 ring-border">
                            <JugadorImage
                              avatarImage={objecion.objetado.avatar_image ?? ''}
                              alt=""
                              width={32}
                              height={32}
                              className="object-cover"
                            />
                          </div>
                          <div className="min-w-0">
                            <p data-testid="objecion-nombre-objetado" className="truncate font-medium text-foreground">
                              {objecion.objetado.nombre}
                            </p>
                            {vista.aviso ? (
                              <p data-testid="objecion-aviso-nivel" className="text-xs text-amber-800 dark:text-amber-200">
                                {vista.aviso}
                              </p>
                            ) : null}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="lg:px-3 lg:py-2.5">
                        <Badge variant="secondary" data-testid="objecion-nivel-desde">
                          {etiquetaNivel(objecion.nivel_actual)}
                        </Badge>
                      </TableCell>
                      <TableCell className="lg:px-3 lg:py-2.5">
                        <Badge data-testid="objecion-nivel-hasta">
                          {etiquetaNivel(objecion.nivel_sugerido)}
                        </Badge>
                      </TableCell>
                      <TableCell data-testid="objecion-motivo-admin" className="max-w-xs text-muted-foreground lg:px-3 lg:py-2.5">
                        {objecion.motivo ?? '—'}
                      </TableCell>
                      <TableCell className="lg:px-3 lg:py-2.5">
                        <div className="flex flex-nowrap items-center gap-2">
                          {vista.mostrarCambiar ? (
                            <Button
                              type="button"
                              data-testid="objecion-aceptar"
                              className="whitespace-nowrap"
                              disabled={ocupado}
                              onClick={() => void resolver(objecion, 'aceptar')}
                            >
                              Cambiar a {etiquetaNivel(objecion.nivel_sugerido)}
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            variant="outline"
                            data-testid="objecion-rechazar"
                            className="whitespace-nowrap"
                            disabled={ocupado}
                            onClick={() => void resolver(objecion, 'rechazar')}
                          >
                            Rechazar
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </>
  );
}
