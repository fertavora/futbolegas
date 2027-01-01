'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSesionCuenta } from '@/components/SesionCuenta';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import { puedeEditarGrupo } from '@/lib/grupo';
import { useHrefGrupo } from '@/hooks/useHrefGrupo';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import FilaAdministracion from '@/components/FilaAdministracion';
import { BannerObjeciones } from '@/components/ObjecionesNivelAdmin';
import {
  resumenAdministradores,
  resumenCampo,
  resumenHorario,
  resumenInvitaciones,
  resumenJugadores,
  resumenObjeciones,
  resumenPartido,
  resumenPuntos,
  resumenTemporada,
} from '@/lib/resumenAdministracion';
import { temporadaEstaActiva } from '@/lib/temporadas';
import type { CamisetaGrupo } from '@/lib/camisetasGrupo';
import type { CampoGrupo } from '@/types/Campo';
import dayjs from '@/lib/dayjsConfig';

type Miembro = { rol: string };

export default function Administracion() {
  const { listo, session } = useSesionCuenta();
  const router = useRouter();
  const href = useHrefGrupo();
  const grupoCtx = useGrupoOpcional();
  const grupoListo = Boolean(grupoCtx?.listo);
  const autorizado = puedeEditarGrupo(grupoCtx);

  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nombreGrupo, setNombreGrupo] = useState('');
  const [dia, setDia] = useState<string | null>(null);
  const [hora, setHora] = useState<string | null>(null);
  const [campoNombre, setCampoNombre] = useState<string | null>(null);
  const [camisetas, setCamisetas] = useState<CamisetaGrupo[]>([]);
  const [puntos, setPuntos] = useState({ victoria: 3, empate: 2, derrota: 1 });
  const [admins, setAdmins] = useState(0);
  const [jugadores, setJugadores] = useState(0);
  const [objeciones, setObjeciones] = useState(0);
  const [invitaciones, setInvitaciones] = useState(0);
  const [temporada, setTemporada] = useState<string | null>(null);
  const [partidoResumen, setPartidoResumen] = useState<string | null>(null);
  const [confirmarArchivo, setConfirmarArchivo] = useState('');
  const [archivando, setArchivando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const [config, pendientes, fichas, partido] = await Promise.all([
        fetch('/api/grupos/configuracion', { cache: 'no-store' }),
        fetch('/api/admin/pendientes', { cache: 'no-store' }),
        fetch('/api/admin/jugadores', { cache: 'no-store' }),
        fetch('/api/partidos?filter=next', { cache: 'no-store' }),
      ]);
      if (config.status === 403) {
        router.replace(href('/mi-perfil'));
        return;
      }
      if (!config.ok) {
        setError('No se pudo cargar la administración');
        setCargando(false);
        return;
      }
      const payload = await config.json();
      const g = payload.grupo;
      setNombreGrupo(g.nombre ?? '');
      setDia(g.dia_semana ?? null);
      setHora(g.hora_habitual ? String(g.hora_habitual).slice(0, 5) : null);
      const campos = Array.isArray(payload.campos) ? payload.campos as CampoGrupo[] : [];
      const campoId = g.campo_defecto_id != null ? Number(g.campo_defecto_id) : null;
      setCampoNombre(campos.find((campo) => campo.id === campoId)?.nombre ?? null);
      setCamisetas(Array.isArray(payload.camisetas) ? payload.camisetas as CamisetaGrupo[] : []);
      setPuntos({
        victoria: Number(g.puntos_victoria ?? 3),
        empate: Number(g.puntos_empate ?? 2),
        derrota: Number(g.puntos_derrota ?? 1),
      });
      const miembros = Array.isArray(payload.miembros) ? payload.miembros as Miembro[] : [];
      setAdmins(miembros.filter((fila) => fila.rol === 'admin').length);
      const temporadas = Array.isArray(payload.temporadas) ? payload.temporadas as { nombre: string; fecha_fin: string | null }[] : [];
      setTemporada(temporadas.find((fila) => temporadaEstaActiva(fila))?.nombre ?? null);

      if (pendientes.ok) {
        const cuerpo = await pendientes.json() as { objeciones?: number; invitaciones?: number };
        setObjeciones(Number(cuerpo.objeciones ?? 0));
        setInvitaciones(Number(cuerpo.invitaciones ?? 0));
      }
      if (fichas.ok) {
        const cuerpo = await fichas.json() as { data?: unknown[] };
        setJugadores(Array.isArray(cuerpo.data) ? cuerpo.data.length : 0);
      }
      if (partido.ok) {
        const cuerpo = await partido.json() as { data?: { fecha?: string }[] };
        const fecha = cuerpo.data?.[0]?.fecha;
        setPartidoResumen(fecha ? dayjs.utc(fecha).format('D MMM YYYY · H:mm') : null);
      }
      setCargando(false);
    } catch {
      setError('No se pudo cargar la administración');
      setCargando(false);
    }
  }, [router, href]);

  useEffect(() => {
    if (!listo || !grupoListo) return;
    if (!session) {
      router.push('/acceso-jugadores');
      return;
    }
    if (!autorizado) {
      router.push(href('/mi-perfil'));
      return;
    }
    void cargar();
  }, [listo, grupoListo, session, autorizado, router, href, cargar]);

  const revisarObjeciones = () => {
    router.push(href('/administracion/jugadores'));
  };

  const archivar = async () => {
    setArchivando(true);
    setError(null);
    try {
      const response = await fetch('/api/grupos/configuracion', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seccion: 'archivar', confirmacion: confirmarArchivo }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        setError(typeof payload.error === 'string' ? payload.error : 'No se pudo archivar');
        return;
      }
      router.push('/mis-grupos');
    } finally {
      setArchivando(false);
    }
  };

  if (!listo || !grupoListo || cargando) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4 lg:max-w-xl" data-testid="paginaAdministracion">
        <Skeleton className="h-40 w-full" />
      </main>
    );
  }

  const camisetasResumen = camisetas.slice(0, 2);

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4 lg:max-w-xl" data-testid="paginaAdministracion">
      <header className="px-1">
        <h1 data-testid="tituloAdministracion" className="font-poppins text-lg font-bold leading-tight text-foreground">
          Administración
        </h1>
        <p data-testid="emailAdministracion" className="truncate text-xs text-muted-foreground">{session?.user.email}</p>
      </header>

      {error ? <p data-testid="configuracionError" className="text-sm text-destructive">{error}</p> : null}

      <BannerObjeciones cantidad={objeciones} onRevisar={revisarObjeciones} />

      <section data-testid="bloqueAdminGrupo" className="overflow-hidden rounded-xl border border-border bg-card">
        <h2 className="px-4 pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Grupo</h2>
        <div className="divide-y divide-border">
          <FilaAdministracion href={href('/administracion/general')} titulo="General y horario" resumen={resumenHorario(dia, hora)} testId="filaAdminGeneral" />
          <FilaAdministracion href={href('/administracion/campo')} titulo="Campo habitual" resumen={resumenCampo(campoNombre)} testId="filaAdminCampo" />
          <FilaAdministracion
            href={href('/administracion/camisetas')}
            titulo="Camisetas"
            testId="filaAdminCamisetas"
            resumen={(
              <span className="flex flex-wrap items-center gap-2">
                {camisetasResumen.map((camiseta) => (
                  <span key={camiseta.id} className="inline-flex items-center gap-1">
                    <span className="size-2.5 rounded-full border border-border" style={{ backgroundColor: camiseta.color }} aria-hidden="true" />
                    {camiseta.nombre}
                  </span>
                ))}
              </span>
            )}
          />
          <FilaAdministracion href={href('/administracion/puntos')} titulo="Sistema de puntos" resumen={resumenPuntos(puntos.victoria, puntos.empate, puntos.derrota)} testId="filaAdminPuntos" />
          <FilaAdministracion href={href('/administracion/admins')} titulo="Administradores" resumen={resumenAdministradores(admins)} testId="filaAdminAdmins" />
        </div>
      </section>

      <section data-testid="bloqueAdminGestion" className="overflow-hidden rounded-xl border border-border bg-card">
        <h2 className="px-4 pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Gestión</h2>
        <div className="divide-y divide-border">
          <FilaAdministracion href={href('/administracion/partido')} titulo="Partido" resumen={resumenPartido(partidoResumen)} testId="filaAdminPartido" />
          <FilaAdministracion href={href('/administracion/jugadores')} titulo="Jugadores" resumen={resumenJugadores(jugadores)} testId="filaAdminJugadores" />
          <FilaAdministracion href={href('/administracion/invitaciones')} titulo="Invitaciones" resumen={resumenInvitaciones(invitaciones)} testId="filaAdminInvitaciones" />
          <FilaAdministracion
            href={href('/administracion/objeciones')}
            titulo="Objeciones"
            resumen={resumenObjeciones(objeciones)}
            testId="filaAdminObjeciones"
            extra={objeciones > 0 ? (
              <span data-testid="contadorFilaObjeciones" data-count={objeciones} className="inline-flex min-w-6 items-center justify-center rounded-full bg-primary/15 px-1.5 text-xs font-semibold tabular-nums text-primary">
                {objeciones}
              </span>
            ) : (
              <span data-testid="contadorFilaObjeciones" data-count={0} className="sr-only">0</span>
            )}
          />
          <FilaAdministracion href={href('/administracion/temporadas')} titulo="Temporadas" resumen={resumenTemporada(temporada)} testId="filaAdminTemporadas" />
        </div>
      </section>

      <section data-testid="zonaPeligroAdmin" className="mt-2 space-y-3 rounded-xl border border-destructive/40 bg-card p-4">
        <h2 className="font-poppins text-base font-semibold text-destructive">Archivar grupo</h2>
        <p className="text-sm text-muted-foreground">El grupo deja de verse. Escribe {nombreGrupo} para confirmar.</p>
        <Input
          data-testid="confirmarArchivarGrupo"
          value={confirmarArchivo}
          onChange={(e) => setConfirmarArchivo(e.target.value)}
          placeholder="Escribe el nombre del grupo para archivarlo"
        />
        <Button
          type="button"
          variant="destructive"
          className="w-full"
          data-testid="archivarGrupo"
          disabled={archivando}
          onClick={() => void archivar()}
        >
          Archivar grupo
        </Button>
      </section>
    </main>
  );
}
