'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSesionCuenta } from '@/components/SesionCuenta';
import { confirmacionEliminarGrupo } from '@/lib/grupo';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';

type Metricas = { grupos: number; usuarios: number; partidos: number };
type GrupoFila = {
  id: number;
  slug: string;
  nombre: string;
  archivado_at: string | null;
  miembros: number;
  admins: number;
};
type UsuarioFila = {
  user_id: string;
  email: string;
  nombre: string | null;
  es_superadmin: boolean;
  grupos: { slug: string; nombre: string; rol: string; activo: boolean }[];
};
type Miembro = {
  jugador_id: number;
  rol: string;
  jugadores: { id: number; nombre: string } | { id: number; nombre: string }[];
};

export default function SuperadminPage() {
  const router = useRouter();
  const { listo, session, isSuperAdmin } = useSesionCuenta();
  const [metricas, setMetricas] = useState<Metricas | null>(null);
  const [grupos, setGrupos] = useState<GrupoFila[]>([]);
  const [usuarios, setUsuarios] = useState<UsuarioFila[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [grupoAbierto, setGrupoAbierto] = useState<number | null>(null);
  const [miembros, setMiembros] = useState<Miembro[]>([]);
  const [borrarNombre, setBorrarNombre] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async (q = '') => {
    const [panel, users] = await Promise.all([
      fetch('/api/superadmin', { cache: 'no-store' }),
      fetch(`/api/superadmin/usuarios?q=${encodeURIComponent(q)}`, { cache: 'no-store' }),
    ]);
    if (panel.status === 401 || panel.status === 403) {
      router.replace('/');
      return;
    }
    if (!panel.ok) {
      setError('No se pudo cargar el panel');
      return;
    }
    const payload = await panel.json();
    setMetricas(payload.metricas ?? null);
    setGrupos(payload.grupos ?? []);
    if (users.ok) {
      const lista = await users.json();
      setUsuarios(lista.data ?? []);
    }
  }, [router]);

  useEffect(() => {
    if (!listo) return;
    if (!session) {
      router.replace('/login');
      return;
    }
    if (!isSuperAdmin) {
      router.replace('/');
      return;
    }
    void cargar();
  }, [listo, session, isSuperAdmin, router, cargar]);

  const abrirGrupo = async (id: number, nombre: string) => {
    setGrupoAbierto(id);
    setBorrarNombre(nombre);
    setConfirmacion('');
    const response = await fetch(`/api/superadmin/grupos/${id}`, { cache: 'no-store' });
    if (!response.ok) return;
    const payload = await response.json();
    setMiembros(payload.miembros ?? []);
  };

  const cambiarRol = async (jugadorId: number, rol: 'admin' | 'jugador') => {
    if (grupoAbierto == null) return;
    await fetch(`/api/superadmin/grupos/${grupoAbierto}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jugador_id: jugadorId, rol }),
    });
    await abrirGrupo(grupoAbierto, borrarNombre);
    await cargar(busqueda);
  };

  const archivar = async (id: number, archivarGrupo: boolean) => {
    await fetch(`/api/superadmin/grupos/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ archivar: archivarGrupo }),
    });
    await cargar(busqueda);
  };

  const eliminar = async () => {
    if (grupoAbierto == null) return;
    if (!confirmacionEliminarGrupo(borrarNombre, confirmacion)) return;
    const response = await fetch(`/api/superadmin/grupos/${grupoAbierto}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmacion }),
    });
    if (response.ok) {
      setGrupoAbierto(null);
      await cargar(busqueda);
    }
  };

  if (!listo || !isSuperAdmin) {
    return <Skeleton className="m-4 h-40" data-testid="superadminCargando" />;
  }

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 overflow-y-auto p-4" data-testid="paginaSuperadmin">
      <h1 data-testid="tituloSuperadmin" className="font-poppins text-xl font-semibold">Panel Superadmin</h1>
      <p>
        <a href="/superadmin/encuesta" data-testid="enlaceSuperadminEncuesta" className="text-sm underline">
          Resultados de la encuesta
        </a>
      </p>
      {error ? <p data-testid="superadminError" className="text-sm text-destructive">{error}</p> : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardHeader><CardTitle data-testid="metricaGrupos">Grupos</CardTitle></CardHeader>
          <CardContent data-testid="valorMetricaGrupos">{metricas?.grupos ?? '—'}</CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle data-testid="metricaUsuarios">Usuarios</CardTitle></CardHeader>
          <CardContent data-testid="valorMetricaUsuarios">{metricas?.usuarios ?? '—'}</CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle data-testid="metricaPartidos">Partidos</CardTitle></CardHeader>
          <CardContent data-testid="valorMetricaPartidos">{metricas?.partidos ?? '—'}</CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle data-testid="tituloListaGrupos">Grupos</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-2">
          {grupos.map((grupo) => (
            <div key={grupo.id} data-testid={`filaGrupo-${grupo.slug}`} className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{grupo.nombre}</p>
                <p className="text-xs text-muted-foreground">{grupo.slug} · {grupo.miembros} miembros · {grupo.admins} admins</p>
              </div>
              <Button type="button" variant="outline" data-testid={`verGrupo-${grupo.slug}`} onClick={() => void abrirGrupo(grupo.id, grupo.nombre)}>
                Ver
              </Button>
              <Button type="button" variant="outline" data-testid={`archivarGrupo-${grupo.slug}`} onClick={() => void archivar(grupo.id, !grupo.archivado_at)}>
                {grupo.archivado_at ? 'Desarchivar' : 'Archivar'}
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>

      {grupoAbierto != null ? (
        <Card data-testid="detalleGrupoSuperadmin">
          <CardHeader><CardTitle>Administrar grupo</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-3">
            {miembros.map((miembro) => {
              const jugador = Array.isArray(miembro.jugadores) ? miembro.jugadores[0] : miembro.jugadores;
              return (
                <div key={miembro.jugador_id} className="flex items-center justify-between gap-2">
                  <span>{jugador?.nombre ?? miembro.jugador_id}</span>
                  {miembro.rol === 'admin' ? (
                    <Button type="button" variant="outline" data-testid={`quitarAdmin-${miembro.jugador_id}`} onClick={() => void cambiarRol(miembro.jugador_id, 'jugador')}>
                      Quitar admin
                    </Button>
                  ) : (
                    <Button type="button" variant="outline" data-testid={`hacerAdmin-${miembro.jugador_id}`} onClick={() => void cambiarRol(miembro.jugador_id, 'admin')}>
                      Hacer admin
                    </Button>
                  )}
                </div>
              );
            })}
            <Input
              data-testid="inputConfirmarBorrarGrupo"
              value={confirmacion}
              onChange={(event) => setConfirmacion(event.target.value)}
              placeholder="Escribe el nombre del grupo"
            />
            <Button
              type="button"
              variant="destructive"
              data-testid="botonEliminarGrupo"
              disabled={!confirmacionEliminarGrupo(borrarNombre, confirmacion)}
              onClick={() => void eliminar()}
            >
              Eliminar grupo
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader><CardTitle data-testid="tituloListaUsuarios">Usuarios</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-3">
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void cargar(busqueda);
            }}
          >
            <Input
              data-testid="inputBuscarUsuario"
              value={busqueda}
              onChange={(event) => setBusqueda(event.target.value)}
              placeholder="Buscar por correo o nombre"
            />
            <Button type="submit" data-testid="botonBuscarUsuario">Buscar</Button>
          </form>
          {usuarios.map((usuario) => (
            <div key={usuario.user_id} data-testid={`filaUsuario-${usuario.user_id}`} className="rounded-lg border border-border p-3 text-sm">
              <p className="font-medium">{usuario.email}</p>
              <p className="text-muted-foreground">{usuario.nombre ?? 'Sin ficha'} · {usuario.es_superadmin ? 'Superadmin' : 'Cuenta'}</p>
              <p className="text-xs text-muted-foreground">
                {(usuario.grupos ?? []).map((grupo) => `${grupo.nombre} (${grupo.rol})`).join(', ') || 'Sin grupos'}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>
    </main>
  );
}
