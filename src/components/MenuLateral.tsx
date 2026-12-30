'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  CalendarClock,
  CalendarDays,
  CalendarRange,
  LayoutDashboard,
  Mail,
  Scale,
  Settings,
  Trophy,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useSesionCuenta } from '@/components/SesionCuenta';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import SelectorGrupo from '@/components/SelectorGrupo';
import { EVENTO_PENDIENTES } from '@/lib/invitacionesAdmin';
import { hrefGrupo, rutaSinGrupo } from '@/lib/grupo';
import { cn } from '@/lib/utils';

type Enlace = {
  href: string;
  label: string;
  icon: LucideIcon;
  testId: string;
};

const ENLACES: Enlace[] = [
  { href: '/', label: 'Resumen', icon: LayoutDashboard, testId: 'linkResumen' },
  { href: '/proximoPartido', label: 'Próximo partido', icon: CalendarClock, testId: 'linkProximoPartidoMenu' },
  { href: '/partidos', label: 'Partidos', icon: CalendarDays, testId: 'linkPartidosMenu' },
  { href: '/clasificacion', label: 'Clasificación', icon: Trophy, testId: 'linkClasificacionMenu' },
  { href: '/jugadores', label: 'Plantilla', icon: Users, testId: 'linkPlantillaMenu' },
];

type Pendientes = {
  objeciones: number;
  invitaciones: number;
};

function esPendientes(value: unknown): value is Pendientes {
  if (!value || typeof value !== 'object') return false;
  const fila = value as { objeciones?: unknown; invitaciones?: unknown };
  return Number.isInteger(fila.objeciones)
    && Number.isInteger(fila.invitaciones)
    && (fila.objeciones as number) >= 0
    && (fila.invitaciones as number) >= 0;
}

function activoEn(pathname: string, href: string) {
  const actual = rutaSinGrupo(pathname);
  const destino = rutaSinGrupo(href);
  if (destino === '/') return actual === '/';
  return actual === destino || actual.startsWith(`${destino}/`);
}

function etiquetaPendientes(nombre: string, cantidad: number | null) {
  if (cantidad === null) return nombre;
  const palabra = cantidad === 1 ? 'pendiente' : 'pendientes';
  return `${nombre}, ${cantidad} ${palabra}`;
}

function EnlaceMenu({
  href,
  label,
  icon: Icon,
  testId,
  activo,
  cantidad,
  contadorTestId,
}: Enlace & { activo: boolean; cantidad?: number | null; contadorTestId?: string }) {
  return (
    <Link
      href={href}
      data-testid={testId}
      aria-label={etiquetaPendientes(label, cantidad ?? null)}
      aria-current={activo ? 'page' : undefined}
      onClick={(event) => {
        // Un Link a la ruta actual dispara otra navegación RSC. Si el
        // siguiente clic llega antes de que termine, la URL cambia y el
        // árbol anterior se queda montado.
        if (activo) event.preventDefault();
      }}
      className={cn(
        'flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium',
        activo ? 'bg-accent text-primary' : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
      )}
    >
      <Icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={activo ? 2.5 : 2} />
      <span className="truncate">{label}</span>
      {cantidad != null && contadorTestId ? (
        <span
          aria-hidden="true"
          data-testid={contadorTestId}
          className="ml-auto inline-flex min-w-6 items-center justify-center rounded-full bg-primary/15 px-1.5 text-xs font-semibold tabular-nums text-primary"
        >
          {cantidad}
        </span>
      ) : null}
    </Link>
  );
}

export default function MenuLateral() {
  const pathname = usePathname();
  const { listo, isAdmin, session } = useSesionCuenta();
  const grupoCtx = useGrupoOpcional();
  const slug = grupoCtx?.grupo?.slug ?? null;
  const [pendientes, setPendientes] = useState<Pendientes | null>(null);
  const enlaces = ENLACES.map((enlace) => ({
    ...enlace,
    href: slug ? hrefGrupo(slug, enlace.href) : enlace.href,
  }));

  useEffect(() => {
    if (!listo || !(grupoCtx?.adminGrupo ?? isAdmin)) {
      setPendientes(null);
      return;
    }
    const controlador = new AbortController();
    const cargar = () => {
      fetch('/api/admin/pendientes', { cache: 'no-store', signal: controlador.signal })
        .then(async (respuesta) => (respuesta.ok ? respuesta.json() : null))
        .then((cuerpo: unknown) => {
          if (esPendientes(cuerpo)) setPendientes(cuerpo);
        })
        .catch((error: unknown) => {
          if (error instanceof Error && error.name === 'AbortError') return;
          console.error(error);
        });
    };
    cargar();
    window.addEventListener(EVENTO_PENDIENTES, cargar);
    return () => {
      controlador.abort();
      window.removeEventListener(EVENTO_PENDIENTES, cargar);
    };
  }, [listo, isAdmin, grupoCtx?.adminGrupo, pathname]);

  if (!listo || !session) return null;
  const mostrarAdmin = listo && (grupoCtx?.adminGrupo ?? isAdmin);
  const hrefObjeciones = slug ? hrefGrupo(slug, '/administracion/objeciones') : '/administracion/objeciones';
  const hrefInvitaciones = slug ? hrefGrupo(slug, '/administracion/invitaciones') : '/administracion/invitaciones';
  const hrefTemporadas = slug ? hrefGrupo(slug, '/administracion/temporadas') : '/administracion/temporadas';
  const hrefConfiguracion = slug ? hrefGrupo(slug, '/configuracion') : '/configuracion';

  return (
    <aside
      data-testid="menuLateral"
      aria-label="Menú"
      className="sticky top-0 hidden h-screen w-[240px] shrink-0 flex-col overflow-y-auto border-r border-border bg-card lg:flex"
    >
      <SelectorGrupo variante="escritorio" />
      <nav aria-label="Principal" className="flex flex-col gap-1 px-3 py-4">
        {enlaces.map((enlace) => (
          <EnlaceMenu
            key={enlace.href}
            {...enlace}
            activo={activoEn(pathname, enlace.href)}
          />
        ))}
      </nav>
      {mostrarAdmin ? (
        <nav
          aria-labelledby="etiqueta-administracion"
          data-testid="bloqueAdministracion"
          className="mt-2 flex flex-col gap-1 border-t border-border px-3 py-4"
        >
          <h2
            id="etiqueta-administracion"
            data-testid="etiquetaAdministracion"
            className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
          >
            Administración
          </h2>
          <EnlaceMenu
            href={hrefObjeciones}
            label="Objeciones"
            icon={Scale}
            testId="linkObjeciones"
            activo={activoEn(pathname, hrefObjeciones)}
            cantidad={pendientes?.objeciones ?? null}
            contadorTestId="contadorObjeciones"
          />
          <EnlaceMenu
            href={hrefInvitaciones}
            label="Invitaciones"
            icon={Mail}
            testId="linkInvitaciones"
            activo={activoEn(pathname, hrefInvitaciones)}
            cantidad={pendientes?.invitaciones ?? null}
            contadorTestId="contadorInvitaciones"
          />
          <EnlaceMenu
            href={hrefTemporadas}
            label="Temporadas"
            icon={CalendarRange}
            testId="linkTemporadas"
            activo={activoEn(pathname, hrefTemporadas)}
          />
          <EnlaceMenu
            href={hrefConfiguracion}
            label="Configuración"
            icon={Settings}
            testId="linkConfiguracion"
            activo={activoEn(pathname, hrefConfiguracion)}
          />
        </nav>
      ) : null}
    </aside>
  );
}
