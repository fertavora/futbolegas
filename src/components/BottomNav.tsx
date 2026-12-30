'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, CalendarDays, Trophy, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import { useSesionCuenta } from '@/components/SesionCuenta';
import { hrefGrupo, rutaSinGrupo } from '@/lib/grupo';

const TABS = [
  { href: '/', label: 'Inicio', icon: Home, testId: 'linkInicio' },
  { href: '/partidos', label: 'Partidos', icon: CalendarDays, testId: 'linkPartidos' },
  { href: '/clasificacion', label: 'Clasificación', icon: Trophy, testId: 'linkClasificacion' },
  { href: '/jugadores', label: 'Plantilla', icon: Users, testId: 'linkJugadores' },
];

export default function BottomNav() {
  const pathname = usePathname();
  const { listo, session } = useSesionCuenta();
  const grupo = useGrupoOpcional();
  const slug = grupo?.grupo?.slug ?? null;
  const actual = rutaSinGrupo(pathname);

  if (!listo || !session || !grupo?.listo || !slug) {
    return null;
  }

  if (
    pathname === '/superadmin'
    || pathname.startsWith('/superadmin/')
    || pathname === '/mis-grupos'
    || pathname === '/crear-grupo'
    || pathname === '/registro'
    || pathname === '/completar-perfil'
    || pathname === '/acceso-jugadores'
    || pathname.startsWith('/unirme/')
  ) {
    return null;
  }

  return (
    <nav
      data-testid="barraInferior"
      className="sticky bottom-0 left-0 z-20 w-full border-t border-border bg-card/95 backdrop-blur-sm pb-safe lg:hidden"
    >
      <div className="mx-auto flex max-w-md items-stretch justify-between px-1">
        {TABS.map(({ href, label, icon: Icon, testId }) => {
          const destino = slug ? hrefGrupo(slug, href) : href;
          const active = href === '/' ? actual === '/' : actual.startsWith(href);
          return (
            <Link
              key={href}
              href={destino}
              data-testid={testId}
              className="flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium"
            >
              <Icon
                className={cn('size-5 transition-colors', active ? 'text-primary' : 'text-muted-foreground')}
                strokeWidth={active ? 2.5 : 2}
              />
              <span className={cn(active ? 'text-primary' : 'text-muted-foreground')}>{label}</span>
              <span className={cn('mt-0.5 h-0.5 w-6 rounded-full', active ? 'bg-primary' : 'bg-transparent')} />
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
