'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { NotaSoloLectura } from '@/components/NotaSoloLectura';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  nombreTemporadaPorDefecto,
  rangoFechasTemporada,
  temporadaEstaActiva,
  type TemporadaGrupo,
} from '@/lib/temporadas';

type Confirmacion =
  | { tipo: 'cerrar'; temporada: TemporadaGrupo }
  | { tipo: 'abrir'; nombre: string; anterior: string }
  | null;

export default function TemporadasAdmin({ puedeEditar }: { puedeEditar: boolean }) {
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [temporadas, setTemporadas] = useState<TemporadaGrupo[]>([]);
  const [activaId, setActivaId] = useState<number | null>(null);
  const [nombre, setNombre] = useState(nombreTemporadaPorDefecto());
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [nombreEdicion, setNombreEdicion] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [confirmacion, setConfirmacion] = useState<Confirmacion>(null);

  const cargar = useCallback(async () => {
    const url = puedeEditar ? '/api/admin/temporadas' : '/api/temporadas?todas=1';
    const response = await fetch(url, { cache: 'no-store' });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError('No se pudieron cargar las temporadas');
      setCargando(false);
      return;
    }
    const filas = Array.isArray(payload.data) ? payload.data as TemporadaGrupo[] : [];
    setTemporadas(filas);
    const activa = typeof payload.activaId === 'number'
      ? payload.activaId
      : typeof payload.currentTemporadaId === 'number'
        ? payload.currentTemporadaId
        : null;
    setActivaId(activa);
    if (puedeEditar && typeof payload.nombrePorDefecto === 'string' && payload.nombrePorDefecto) {
      setNombre(payload.nombrePorDefecto);
    }
    setError(null);
    setCargando(false);
  }, [puedeEditar]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const mostrarError = (payload: { error?: unknown }, fallback: string) => {
    const texto = typeof payload.error === 'string' ? payload.error : fallback;
    setError(texto);
    toast.error(texto);
  };

  const abrir = async (confirmarCierre: boolean) => {
    if (!puedeEditar) return;
    setGuardando(true);
    setError(null);
    try {
      const response = await fetch('/api/admin/temporadas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre, confirmar_cierre: confirmarCierre }),
      });
      const payload = await response.json().catch(() => ({}));
      if (response.status === 409 && payload.codigo === 'confirmar_cierre_anterior') {
        const activa = temporadas.find((fila) => fila.id === activaId);
        setConfirmacion({
          tipo: 'abrir',
          nombre,
          anterior: activa?.nombre ?? 'la temporada activa',
        });
        return;
      }
      if (!response.ok) {
        mostrarError(payload, 'No se pudo abrir la temporada');
        return;
      }
      toast.success('Temporada abierta');
      setConfirmacion(null);
      await cargar();
    } catch {
      mostrarError({}, 'No se pudo abrir la temporada');
    } finally {
      setGuardando(false);
    }
  };

  const cerrar = async (temporada: TemporadaGrupo) => {
    if (!puedeEditar) return;
    setGuardando(true);
    setError(null);
    try {
      const response = await fetch('/api/admin/temporadas', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: temporada.id, accion: 'cerrar', confirmar: true }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        mostrarError(payload, 'No se pudo cerrar la temporada');
        setConfirmacion(null);
        return;
      }
      toast.success('Temporada cerrada');
      setConfirmacion(null);
      await cargar();
    } catch {
      mostrarError({}, 'No se pudo cerrar la temporada');
    } finally {
      setGuardando(false);
    }
  };

  const renombrar = async (temporadaId: number) => {
    if (!puedeEditar) return;
    setGuardando(true);
    setError(null);
    try {
      const response = await fetch('/api/admin/temporadas', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: temporadaId, accion: 'renombrar', nombre: nombreEdicion }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        mostrarError(payload, 'No se pudo renombrar la temporada');
        return;
      }
      toast.success('Temporada renombrada');
      setEditandoId(null);
      await cargar();
    } catch {
      mostrarError({}, 'No se pudo renombrar la temporada');
    } finally {
      setGuardando(false);
    }
  };

  if (cargando) {
    return <Skeleton className="h-40 w-full" />;
  }

  const hayActiva = activaId != null;

  return (
    <div className="space-y-4">
      <h1 data-testid="titulo-temporadas" className="font-poppins text-2xl font-bold text-foreground">
        Temporadas
      </h1>
      {error ? <p data-testid="temporadasError" className="text-sm text-destructive">{error}</p> : null}

      {!hayActiva ? (
        <div data-testid="avisoSinTemporadaActiva" className="space-y-3 rounded-xl border border-border bg-card p-4">
          <p className="text-sm text-foreground">
            {puedeEditar
              ? 'No hay ninguna temporada activa.'
              : 'Todavía no hay ninguna temporada activa. La abrirá el administrador del grupo.'}
          </p>
        </div>
      ) : null}

      <ul className="space-y-2" data-testid="listaTemporadasAdmin">
        {[...temporadas]
          .sort((a, b) => Number(temporadaEstaActiva(b)) - Number(temporadaEstaActiva(a)))
          .map((temporada) => {
            const activa = temporadaEstaActiva(temporada);
            return (
              <li
                key={temporada.id}
                data-testid={`temporadaAdmin-${temporada.id}`}
                className="space-y-2 rounded-xl border border-border bg-card p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span data-testid={`nombreTemporada-${temporada.id}`} className="text-sm font-medium">
                      {temporada.nombre}
                    </span>
                    <p
                      data-testid={`fechasTemporada-${temporada.id}`}
                      className="text-xs text-muted-foreground"
                    >
                      {rangoFechasTemporada(temporada)}
                    </p>
                  </div>
                  <Badge
                    data-testid={`badgeTemporada-${temporada.id}`}
                    variant={activa ? 'default' : 'secondary'}
                  >
                    {activa ? 'Activa' : 'Cerrada'}
                  </Badge>
                </div>
                {puedeEditar ? (
                  editandoId === temporada.id ? (
                    <div className="flex gap-2">
                      <Input
                        data-testid={`inputRenombrarTemporada-${temporada.id}`}
                        value={nombreEdicion}
                        onChange={(event) => setNombreEdicion(event.target.value)}
                      />
                      <Button
                        type="button"
                        data-testid={`guardarNombreTemporada-${temporada.id}`}
                        disabled={guardando}
                        onClick={() => void renombrar(temporada.id)}
                      >
                        Guardar
                      </Button>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-testid={`renombrarTemporada-${temporada.id}`}
                        onClick={() => {
                          setEditandoId(temporada.id);
                          setNombreEdicion(temporada.nombre);
                        }}
                      >
                        Renombrar
                      </Button>
                      {activa ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          data-testid={`cerrarTemporada-${temporada.id}`}
                          onClick={() => setConfirmacion({ tipo: 'cerrar', temporada })}
                        >
                          Cerrar
                        </Button>
                      ) : null}
                    </div>
                  )
                ) : null}
              </li>
            );
          })}
      </ul>

      {puedeEditar ? (
        <div className="space-y-2 rounded-xl border border-border bg-card p-4">
          <Label htmlFor="nombreNuevaTemporada">Nombre</Label>
          <Input
            id="nombreNuevaTemporada"
            data-testid="nombreNuevaTemporada"
            value={nombre}
            onChange={(event) => setNombre(event.target.value)}
          />
          <Button
            type="button"
            className="w-full"
            data-testid="abrirTemporada"
            disabled={guardando}
            onClick={() => void abrir(false)}
          >
            Abrir temporada
          </Button>
        </div>
      ) : (
        <NotaSoloLectura testId="notaSoloLecturaTemporadas">
          Solo el administrador del grupo puede abrir o cerrar temporadas.
        </NotaSoloLectura>
      )}

      {puedeEditar ? (
        <Dialog open={confirmacion != null} onOpenChange={(abierto) => { if (!abierto) setConfirmacion(null); }}>
          <DialogContent data-testid="dialogoConfirmarTemporada">
            <DialogHeader>
              <DialogTitle>
                {confirmacion?.tipo === 'cerrar' ? 'Cerrar temporada' : 'Abrir temporada nueva'}
              </DialogTitle>
              <DialogDescription>
                {confirmacion?.tipo === 'cerrar'
                  ? `¿Cerrar «${confirmacion.temporada.nombre}»? Dejará de ser la temporada activa.`
                  : confirmacion?.tipo === 'abrir'
                    ? `Al abrir «${confirmacion.nombre || nombreTemporadaPorDefecto()}» se cerrará «${confirmacion.anterior}».`
                    : ''}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="outline" data-testid="cancelarConfirmacionTemporada" onClick={() => setConfirmacion(null)}>
                Volver
              </Button>
              <Button
                type="button"
                data-testid="confirmarAccionTemporada"
                disabled={guardando}
                onClick={() => {
                  if (confirmacion?.tipo === 'cerrar') void cerrar(confirmacion.temporada);
                  if (confirmacion?.tipo === 'abrir') void abrir(true);
                }}
              >
                Confirmar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}
