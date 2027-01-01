'use client';

import MarcoSubpaginaAdmin from '@/components/MarcoSubpaginaAdmin';
import VolverAdministracion from '@/components/VolverAdministracion';
import { nombreMiembroConfig, useConfiguracionGrupo } from '@/hooks/useConfiguracionGrupo';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

export default function AdminAdmins() {
  const { listo, cargando, error, setError, datos, cargar } = useConfiguracionGrupo();

  if (!listo || cargando) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4" data-testid="paginaAdminAdmins">
        <Skeleton className="h-40 w-full" />
      </main>
    );
  }

  if (!datos) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4" data-testid="paginaAdminAdmins">
        <VolverAdministracion />
        <p data-testid="configuracionError" className="text-sm text-destructive">{error ?? 'No se pudo cargar la configuración'}</p>
      </main>
    );
  }

  return (
    <MarcoSubpaginaAdmin
      titulo="Administradores"
      tituloTestId="tituloConfigGestion"
      paginaTestId="paginaAdminAdmins"
      error={error}
    >
      <ul className="space-y-2" data-testid="listaAdminsGrupo">
        {datos.miembros.map((miembro) => (
          <li key={miembro.jugador_id} className="flex items-center justify-between gap-2 text-sm" data-testid={`miembroConfig-${miembro.jugador_id}`}>
            <span>{nombreMiembroConfig(miembro)}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid={`cambiarRol-${miembro.jugador_id}`}
              onClick={() => {
                void fetch('/api/grupos/configuracion', {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    seccion: 'admin',
                    jugador_id: miembro.jugador_id,
                    rol: miembro.rol === 'admin' ? 'jugador' : 'admin',
                  }),
                }).then(async (response) => {
                  if (!response.ok) {
                    const payload = await response.json().catch(() => ({}));
                    setError(typeof payload.error === 'string' ? payload.error : 'No se pudo cambiar el rol');
                    return;
                  }
                  await cargar();
                });
              }}
            >
              {miembro.rol === 'admin' ? 'Quitar admin' : 'Hacer admin'}
            </Button>
          </li>
        ))}
      </ul>
    </MarcoSubpaginaAdmin>
  );
}
