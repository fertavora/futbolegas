'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  TEXTO_CONFIRMAR_CREAR,
  TEXTO_CONFIRMAR_REGENERAR,
  TEXTO_ENLACE_DESACTIVADO,
  TEXTO_ENLACE_GRUPO,
  TEXTO_ENLACE_SIN_COPIA,
  textoCompartirGrupo,
} from '@/lib/enlaceGrupo';
import {
  avisarPendientes,
  normalizarInvitacionPendiente,
  textoEstadoInvitacion,
  type InvitacionPendiente,
} from '@/lib/invitacionesAdmin';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

type EstadoEnlace = 'activo' | 'sin_copia' | 'desactivado';

async function copiarTexto(url: string) {
  try {
    await navigator.clipboard.writeText(url);
    toast.success('Enlace copiado');
  } catch {
    toast.error('No se pudo copiar el enlace');
  }
}

export function EnlaceGrupoAdmin({ mostrarPendientes = true }: { mostrarPendientes?: boolean }) {
  const [estado, setEstado] = useState<EstadoEnlace | null>(null);
  const [nombre, setNombre] = useState('');
  const [url, setUrl] = useState<string | null>(null);
  const [pendientes, setPendientes] = useState<InvitacionPendiente[]>([]);
  const [error, setError] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [confirmar, setConfirmar] = useState<'regenerar' | 'crear' | null>(null);
  const [revocandoId, setRevocandoId] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      const [enlaceRes, invitacionesRes] = await Promise.all([
        fetch('/api/admin/enlace-grupo', { cache: 'no-store' }),
        mostrarPendientes
          ? fetch('/api/admin/invitaciones', { cache: 'no-store' })
          : Promise.resolve(null),
      ]);
      if (!enlaceRes.ok) throw new Error('enlace');
      const enlaceJson = await enlaceRes.json() as { estado?: EstadoEnlace; nombre?: string; path?: string | null };
      setEstado(enlaceJson.estado ?? 'desactivado');
      setNombre(typeof enlaceJson.nombre === 'string' ? enlaceJson.nombre : '');
      setUrl(typeof enlaceJson.path === 'string' ? `${window.location.origin}${enlaceJson.path}` : null);
      if (invitacionesRes) {
        if (!invitacionesRes.ok) throw new Error('invitaciones');
        const json = await invitacionesRes.json() as { data?: unknown };
        const filas = Array.isArray(json.data)
          ? json.data.flatMap((fila) => {
            const normal = normalizarInvitacionPendiente(fila);
            return normal?.jugador ? [normal] : [];
          })
          : [];
        setPendientes(filas);
      }
      setError(false);
    } catch (causa) {
      console.error(causa);
      setError(true);
    }
  }, [mostrarPendientes]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const compartir = async () => {
    if (!url) return;
    const texto = textoCompartirGrupo(nombre, url);
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ text: texto });
        return;
      } catch (causa) {
        if (causa instanceof DOMException && causa.name === 'AbortError') return;
      }
    }
    await copiarTexto(url);
  };

  const ejecutar = async (accion: 'regenerar' | 'desactivar' | 'crear') => {
    setOcupado(true);
    try {
      const response = await fetch('/api/admin/enlace-grupo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion }),
      });
      const payload = await response.json().catch(() => ({})) as { error?: unknown };
      if (!response.ok) {
        toast.error(typeof payload.error === 'string' ? payload.error : 'No se pudo actualizar el enlace');
        return;
      }
      await cargar();
    } catch {
      toast.error('No se pudo actualizar el enlace');
    } finally {
      setOcupado(false);
      setConfirmar(null);
    }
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
      await cargar();
      avisarPendientes();
    } catch {
      toast.error('No se pudo revocar la invitación');
    } finally {
      setRevocandoId(null);
    }
  };

  return (
    <section className="rounded-xl border border-border bg-card p-4 shadow-sm" data-testid="bloqueInvitacionesGrupo">
      <h2 data-testid="tituloInvitaciones" className="font-poppins text-base font-bold text-foreground">Invitaciones</h2>
      {error ? (
        <p className="mt-2 text-sm text-destructive">No se pudo cargar el enlace del grupo.</p>
      ) : estado === null ? (
        <p className="mt-2 text-sm text-muted-foreground">Cargando el enlace…</p>
      ) : (
        <div className="mt-2 space-y-3">
          {estado === 'activo' ? (
            <>
              <p data-testid="textoInvitacionesGrupo" className="text-sm text-muted-foreground">{TEXTO_ENLACE_GRUPO}</p>
              <Input data-testid="enlaceInvitacion" readOnly value={url ?? ''} />
              <div className="flex gap-2">
                <Button type="button" className="flex-1" data-testid="compartirEnlaceGrupo" onClick={() => void compartir()}>
                  Compartir enlace
                </Button>
                <Button type="button" variant="outline" className="flex-1" data-testid="copiarEnlaceInvitacion" onClick={() => url && void copiarTexto(url)}>
                  Copiar enlace
                </Button>
              </div>
              <div className="flex flex-col gap-2">
                <Button type="button" variant="outline" data-testid="regenerarEnlaceGrupo" disabled={ocupado} onClick={() => setConfirmar('regenerar')}>
                  Regenerar enlace
                </Button>
                <Button type="button" variant="outline" data-testid="desactivarEnlaceGrupo" disabled={ocupado} onClick={() => void ejecutar('desactivar')}>
                  Desactivar enlace
                </Button>
              </div>
            </>
          ) : (
            <>
              <p data-testid="textoInvitacionesGrupo" className="text-sm text-muted-foreground">
                {estado === 'sin_copia' ? TEXTO_ENLACE_SIN_COPIA : TEXTO_ENLACE_DESACTIVADO}
              </p>
              <Button type="button" className="w-full" data-testid="crearEnlaceGrupo" disabled={ocupado} onClick={() => setConfirmar('crear')}>
                Crear enlace nuevo
              </Button>
            </>
          )}
        </div>
      )}

      {mostrarPendientes && pendientes.length > 0 ? (
        <div className="mt-4 space-y-2" data-testid="invitacionesFichasPendientes">
          <h3 data-testid="tituloInvitacionesFichas" className="text-sm font-semibold text-foreground">
            Invitaciones para fichas sin cuenta
          </h3>
          <ul className="divide-y divide-border">
            {pendientes.map((fila) => (
              <li key={fila.id} data-testid="fila-invitacion" data-invitacion-id={fila.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p data-testid="invitacion-jugador" className="truncate text-sm font-medium">{fila.jugador?.nombre}</p>
                  <p data-testid="invitacion-estado" className="text-xs text-muted-foreground">{textoEstadoInvitacion(fila.expires_at)}</p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  data-testid="revocarInvitacion"
                  disabled={revocandoId === fila.id}
                  onClick={() => void revocar(fila.id)}
                >
                  Revocar
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <Dialog open={confirmar !== null} onOpenChange={(abierto) => { if (!abierto) setConfirmar(null); }}>
        <DialogContent data-testid="dialogoEnlaceGrupo">
          <DialogHeader>
            <DialogTitle>{confirmar === 'crear' ? 'Crear enlace nuevo' : 'Regenerar enlace'}</DialogTitle>
            <DialogDescription data-testid="textoConfirmarEnlaceGrupo">
              {confirmar === 'crear' ? TEXTO_CONFIRMAR_CREAR : TEXTO_CONFIRMAR_REGENERAR}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" data-testid="cancelarEnlaceGrupo" onClick={() => setConfirmar(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              data-testid="confirmarEnlaceGrupo"
              disabled={ocupado}
              onClick={() => confirmar && void ejecutar(confirmar)}
            >
              {confirmar === 'crear' ? 'Crear enlace nuevo' : 'Regenerar enlace'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
