'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  NOTA_COPIAR_ENLACE,
  avisarPendientes,
  enlaceCopiable,
  etiquetaJugadorInvitacion,
  normalizarInvitacionPendiente,
  textoEstadoInvitacion,
  type InvitacionPendiente,
} from '@/lib/invitacionesAdmin';

type Ficha = { id: number; nombre: string; vinculado: boolean };

async function copiarTexto(url: string) {
  try {
    await navigator.clipboard.writeText(url);
    toast.success('Enlace copiado');
    return true;
  } catch {
    toast.error('No se pudo copiar el enlace');
    return false;
  }
}

export default function InvitacionesEscritorio() {
  const [invitaciones, setInvitaciones] = useState<InvitacionPendiente[] | null>(null);
  const [fichas, setFichas] = useState<Ficha[]>([]);
  const [error, setError] = useState(false);
  const [jugadorId, setJugadorId] = useState('nuevo');
  const [generando, setGenerando] = useState(false);
  const [enlace, setEnlace] = useState<string | null>(null);
  const [enlaces, setEnlaces] = useState<Record<string, string>>({});
  const [revocandoId, setRevocandoId] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      const [invitacionesRes, fichasRes] = await Promise.all([
        fetch('/api/admin/invitaciones', { cache: 'no-store' }),
        fetch('/api/admin/jugadores', { cache: 'no-store' }),
      ]);
      if (!invitacionesRes.ok || !fichasRes.ok) throw new Error('invitaciones');
      const invitacionesJson = await invitacionesRes.json() as { data?: unknown };
      const fichasJson = await fichasRes.json() as { data?: Ficha[] };
      const filas = Array.isArray(invitacionesJson.data)
        ? invitacionesJson.data.flatMap((fila) => {
          const normal = normalizarInvitacionPendiente(fila);
          return normal ? [normal] : [];
        })
        : [];
      setInvitaciones(filas);
      setFichas((fichasJson.data ?? []).filter((ficha) => !ficha.vinculado));
      setError(false);
    } catch (causa) {
      console.error(causa);
      setError(true);
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const generar = async () => {
    setGenerando(true);
    try {
      const response = await fetch('/api/admin/invitaciones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jugador_id: jugadorId === 'nuevo' ? null : Number(jugadorId) }),
      });
      const payload = await response.json().catch(() => ({})) as { id?: unknown; path?: unknown; error?: unknown };
      if (!response.ok || typeof payload.path !== 'string' || typeof payload.id !== 'string') {
        toast.error(typeof payload.error === 'string' ? payload.error : 'No se pudo crear el enlace');
        return;
      }
      const url = `${window.location.origin}${payload.path}`;
      setEnlace(url);
      setEnlaces((prev) => ({ ...prev, [payload.id as string]: url }));
      await cargar();
      avisarPendientes();
      try {
        await navigator.clipboard.writeText(url);
        toast.success('Enlace de invitación copiado');
      } catch {
        toast.success('Enlace de invitación listo');
      }
    } catch {
      toast.error('No se pudo crear el enlace');
    } finally {
      setGenerando(false);
    }
  };

  const copiarFila = async (fila: InvitacionPendiente) => {
    const url = enlaces[fila.id];
    if (!enlaceCopiable(url)) return;
    await copiarTexto(url);
  };

  const revocar = async (id: string) => {
    setRevocandoId(id);
    try {
      const response = await fetch(`/api/admin/invitaciones/${id}`, { method: 'DELETE' });
      if (!response.ok) {
        toast.error('No se pudo revocar la invitación');
        return;
      }
      toast.success('Invitación revocada');
      setEnlaces((prev) => {
        const siguiente = { ...prev };
        delete siguiente[id];
        return siguiente;
      });
      await cargar();
      avisarPendientes();
    } catch {
      toast.error('No se pudo revocar la invitación');
    } finally {
      setRevocandoId(null);
    }
  };

  return (
    <>
      <h1 data-testid="titulo-invitaciones" className="font-poppins text-2xl font-bold text-foreground">
        Invitaciones
      </h1>

      <Card className="shadow-sm">
        <CardContent className="space-y-4 p-4">
          <p className="text-sm text-muted-foreground">
            El enlace es de un solo uso y caduca a los 7 días.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <Label htmlFor="selectorJugadorInvitacion" className="mb-2 block text-foreground">Jugador</Label>
              <Select value={jugadorId} onValueChange={setJugadorId}>
                <SelectTrigger
                  id="selectorJugadorInvitacion"
                  data-testid="selector-jugador-invitacion"
                  className="w-full"
                  aria-label="Jugador"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="nuevo" data-testid="opcion-jugador-invitacion" data-jugador-id="nuevo">
                    Jugador nuevo
                  </SelectItem>
                  {fichas.map((ficha) => (
                    <SelectItem
                      key={ficha.id}
                      value={String(ficha.id)}
                      data-testid="opcion-jugador-invitacion"
                      data-jugador-id={ficha.id}
                    >
                      {ficha.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              type="button"
              data-testid="generarInvitacion"
              className="shrink-0"
              disabled={generando}
              onClick={() => void generar()}
            >
              Generar enlace
            </Button>
          </div>
          {enlace ? (
            <div className="space-y-2">
              <Label htmlFor="enlaceInvitacion" className="text-foreground">Enlace</Label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input id="enlaceInvitacion" data-testid="enlaceInvitacion" readOnly value={enlace} />
                <Button
                  type="button"
                  variant="outline"
                  data-testid="copiarEnlaceGenerado"
                  className="shrink-0"
                  onClick={() => void copiarTexto(enlace)}
                >
                  Copiar enlace
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {error ? (
        <p className="text-sm text-destructive">No se pudieron cargar las invitaciones.</p>
      ) : invitaciones === null ? (
        <Skeleton data-testid="invitaciones-cargando" className="h-40 w-full" />
      ) : invitaciones.length === 0 ? (
        <p data-testid="invitaciones-vacio" className="text-sm text-muted-foreground">
          No hay invitaciones pendientes
        </p>
      ) : (
        <>
        <p data-testid="nota-enlace-invitacion" className="text-sm text-muted-foreground">
          {NOTA_COPIAR_ENLACE}
        </p>
        <Card className="shadow-sm">
          <CardContent className="p-2 lg:p-4">
            <Table data-testid="tabla-invitaciones" aria-label="Invitaciones pendientes">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="lg:px-3 lg:py-2.5">Jugador</TableHead>
                  <TableHead className="lg:px-3 lg:py-2.5">Estado</TableHead>
                  <TableHead className="lg:px-3 lg:py-2.5">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invitaciones.map((fila) => (
                  <TableRow key={fila.id} data-testid="fila-invitacion" data-invitacion-id={fila.id} className="text-sm">
                    <TableCell data-testid="invitacion-jugador" className="font-medium text-foreground lg:px-3 lg:py-2.5">
                      {etiquetaJugadorInvitacion(fila.jugador?.nombre)}
                    </TableCell>
                    <TableCell data-testid="invitacion-estado" data-caduca={fila.expires_at} className="text-muted-foreground lg:px-3 lg:py-2.5">
                      {textoEstadoInvitacion(fila.expires_at)}
                    </TableCell>
                    <TableCell className="lg:px-3 lg:py-2.5">
                      <div className="flex flex-nowrap items-center gap-2">
                        {enlaceCopiable(enlaces[fila.id]) ? (
                          <Button
                            type="button"
                            variant="outline"
                            data-testid="copiarEnlaceInvitacion"
                            className="whitespace-nowrap"
                            onClick={() => void copiarFila(fila)}
                          >
                            Copiar enlace
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          variant="outline"
                          data-testid="revocarInvitacion"
                          className="whitespace-nowrap"
                          disabled={revocandoId === fila.id}
                          onClick={() => void revocar(fila.id)}
                        >
                          Revocar
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        </>
      )}
    </>
  );
}
