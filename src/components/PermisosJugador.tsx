'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  accionPermisoJugador,
  ETIQUETA_DEJAR_ADMIN,
  ETIQUETA_HACER_ADMIN,
  ETIQUETA_QUITAR_ADMIN,
  NOTA_SIN_CUENTA,
  NOTA_SOLO_PRINCIPAL,
  textoConfirmacionPermiso,
  textoToastPermiso,
  type AccionPermiso,
} from '@/lib/permisosJugador';

type FichaPermiso = {
  id: number;
  nombre: string;
  vinculado: boolean;
  es_admin: boolean;
};

type PermisosJugadorProps = {
  ficha: FichaPermiso;
  esPropio: boolean;
  llamanteSuperAdmin: boolean;
  onCambio: (id: number, esAdmin: boolean) => void;
  onDejarDeSerAdmin: () => Promise<void>;
};

function destinoDe(accion: AccionPermiso): boolean | null {
  if (accion === 'conceder') return true;
  if (accion === 'revocar' || accion === 'revocar-propio') return false;
  return null;
}

export default function PermisosJugador({
  ficha,
  esPropio,
  llamanteSuperAdmin,
  onCambio,
  onDejarDeSerAdmin,
}: PermisosJugadorProps) {
  const [confirmando, setConfirmando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const accion = accionPermisoJugador({
    vinculado: ficha.vinculado,
    esAdmin: ficha.es_admin,
    esPropio,
    llamanteSuperAdmin,
  });
  const siguiente = destinoDe(accion);
  const notaId = `nota-permiso-${ficha.id}`;

  const confirmar = async () => {
    if (siguiente === null || guardando) return;
    setGuardando(true);
    try {
      const response = await fetch(`/api/admin/jugadores/${ficha.id}/admin`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ es_admin: siguiente }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const error = payload && typeof payload.error === 'string' ? payload.error : 'No se pudo cambiar el permiso';
        toast.error(error);
        return;
      }
      if (accion === 'revocar-propio') {
        toast.success(textoToastPermiso('revocar-propio', ficha.nombre));
        await onDejarDeSerAdmin();
        return;
      }
      if (accion === 'conceder' || accion === 'revocar') {
        onCambio(ficha.id, siguiente);
        toast.success(textoToastPermiso(accion, ficha.nombre));
      }
      setConfirmando(false);
    } catch {
      toast.error('No se pudo cambiar el permiso');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <section data-testid="seccionPermisos" className="space-y-3 border-t border-border pt-4" aria-labelledby={`titulo-permisos-${ficha.id}`}>
      <h3 id={`titulo-permisos-${ficha.id}`} className="text-sm font-medium text-foreground">Permisos</h3>
      {accion === 'sin-cuenta' ? (
        <>
          <p id={notaId} data-testid="notaPermisoSinCuenta" className="text-xs text-muted-foreground">
            {NOTA_SIN_CUENTA}
          </p>
          <Button type="button" variant="outline" className="w-full" disabled aria-describedby={notaId} data-testid="buttonHacerAdministrador">
            {ETIQUETA_HACER_ADMIN}
          </Button>
        </>
      ) : null}
      {accion === 'solo-principal' ? (
        <p data-testid="notaSoloPrincipal" className="text-xs text-muted-foreground">{NOTA_SOLO_PRINCIPAL}</p>
      ) : null}
      {siguiente !== null && !confirmando ? (
        <Button
          type="button"
          variant={accion === 'revocar-propio' ? 'destructive' : 'outline'}
          className="w-full"
          data-testid={
            accion === 'conceder'
              ? 'buttonHacerAdministrador'
              : accion === 'revocar'
                ? 'buttonQuitarAdministrador'
                : 'buttonDejarDeSerAdministrador'
          }
          onClick={() => setConfirmando(true)}
        >
          {accion === 'conceder' ? ETIQUETA_HACER_ADMIN : accion === 'revocar' ? ETIQUETA_QUITAR_ADMIN : ETIQUETA_DEJAR_ADMIN}
        </Button>
      ) : null}
      {siguiente !== null && confirmando && (accion === 'conceder' || accion === 'revocar' || accion === 'revocar-propio') ? (
        <div data-testid="confirmacionPermiso" role="group" aria-label="Confirmar permiso" className="space-y-3">
          <p className="text-sm text-foreground">{textoConfirmacionPermiso(accion, ficha.nombre)}</p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 flex-1"
              data-testid="buttonCancelarPermiso"
              disabled={guardando}
              onClick={() => setConfirmando(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant={accion === 'revocar-propio' ? 'destructive' : 'default'}
              className="min-h-11 flex-1"
              data-testid="buttonConfirmarPermiso"
              disabled={guardando}
              onClick={() => void confirmar()}
            >
              Confirmar
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
