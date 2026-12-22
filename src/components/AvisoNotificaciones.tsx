'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSesionCuenta } from '@/components/SesionCuenta';
import {
  CLAVE_AVISO_NOTIFICACIONES,
  casoNotificaciones,
  debeMostrarAvisoNotificaciones,
  leerEntornoPush,
} from '@/lib/deteccionPush';
import { notificacionesActivasEnEsteNavegador } from '@/lib/pushCliente';

export default function AvisoNotificaciones() {
  const { listo, isPlayer, perfil } = useSesionCuenta();
  const [estado, setEstado] = useState<'comprobando' | 'visible' | 'oculto'>('comprobando');
  const [revision, setRevision] = useState(0);
  const perfilId = perfil?.id ?? null;

  useEffect(() => {
    const actualizar = () => setRevision((valor) => valor + 1);
    window.addEventListener('litoral-notificaciones-actualizadas', actualizar);
    return () => window.removeEventListener('litoral-notificaciones-actualizadas', actualizar);
  }, []);

  useEffect(() => {
    if (!listo) return;
    let activo = true;
    void (async () => {
      if (!isPlayer || perfilId === null) {
        if (activo) setEstado('oculto');
        return;
      }
      const cerrado = window.localStorage.getItem(CLAVE_AVISO_NOTIFICACIONES) === '1';
      let tiene = false;
      try {
        const response = await fetch(`/api/jugadores/${perfilId}/alineaciones`, { cache: 'no-store' });
        if (response.ok) {
          const body = await response.json() as { data?: unknown };
          tiene = Array.isArray(body.data) && body.data.length > 0;
        }
      } catch {
        tiene = false;
      }
      const suscrito = await notificacionesActivasEnEsteNavegador();
      const caso = casoNotificaciones(leerEntornoPush(), suscrito);
      const visible = debeMostrarAvisoNotificaciones({
        esJugador: true,
        tieneAlgunPartido: tiene,
        cerrado,
        caso,
      });
      if (activo) setEstado(visible ? 'visible' : 'oculto');
    })();
    return () => {
      activo = false;
    };
  }, [listo, isPlayer, perfilId, revision]);

  const cerrar = () => {
    window.localStorage.setItem(CLAVE_AVISO_NOTIFICACIONES, '1');
    setEstado('oculto');
  };

  return (
    <>
      <div data-testid="avisoNotificacionesListo" data-listo={estado === 'comprobando' ? 'false' : 'true'} className="contents">
        {estado === 'visible' ? (
          <div
            data-testid="avisoNotificaciones"
            className="flex items-start gap-3 rounded-lg border border-border bg-card px-3 py-3"
          >
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-foreground">¿Quieres avisos de los partidos?</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Te enteras si se crea uno, cambia la hora o hay una baja.
              </p>
              <Button
                data-testid="avisoNotificacionesActivar"
                type="button"
                size="sm"
                className="mt-2 min-h-11"
                onClick={() => window.dispatchEvent(new CustomEvent('litoral-abrir-notificaciones'))}
              >
                Activar
              </Button>
            </div>
            <button
              type="button"
              data-testid="avisoNotificacionesCerrar"
              aria-label="Cerrar aviso"
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
              onClick={cerrar}
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>
    </>
  );
}
