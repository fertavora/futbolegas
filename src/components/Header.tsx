'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import CuentaHeader from '@/components/CuentaHeader';
import SelectorGrupo from '@/components/SelectorGrupo';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import { useHrefGrupo } from '@/hooks/useHrefGrupo';

export default function Header() {
  const pathname = usePathname();
  const grupo = useGrupoOpcional();
  const href = useHrefGrupo();
  const superadmin = pathname === '/superadmin' || pathname.startsWith('/superadmin/');

  if (superadmin) {
    return (
      <header
        data-testid="cabeceraSuperadmin"
        className="w-full border-b border-indigo-300/40 bg-slate-800 shadow-sm"
      >
        <div className="mx-auto flex max-w-md items-center gap-2 px-4 py-1.5 lg:max-w-none">
          <Link href="/superadmin" data-testid="logoLink" className="flex min-w-0 items-center gap-2">
            <span className="truncate font-poppins text-sm font-bold uppercase tracking-wide text-white">
              Futbolegas
            </span>
            <span
              data-testid="badgeSuperadmin"
              className="rounded-full bg-indigo-500 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white"
            >
              Superadmin
            </span>
          </Link>
          <CuentaHeader />
        </div>
      </header>
    );
  }

  return (
    <header className="w-full border-b border-primary/20 bg-primary shadow-sm">
      <div className="mx-auto flex max-w-md items-center gap-2 px-4 py-1.5 lg:max-w-none">
        <div className="min-w-0 lg:hidden">
          {grupo?.grupos.length ? (
            <SelectorGrupo variante="movil" />
          ) : (
            <Link href={href('/')} data-testid="logoLink" className="flex min-w-0 items-center gap-2">
              <Image
                src="/futbolegas-logo.png"
                alt="Futbolegas"
                width={34}
                height={34}
                priority
                className="rounded-full ring-2 ring-primary-foreground/30"
              />
              <span className="truncate font-poppins text-sm font-bold uppercase tracking-wide text-primary-foreground">
                Futbolegas
              </span>
            </Link>
          )}
        </div>
        <Link href={href('/')} data-testid="logoLink" className="hidden min-w-0 items-center gap-2 lg:flex">
          <Image
            src="/futbolegas-logo.png"
            alt="Futbolegas"
            width={34}
            height={34}
            priority
            className="rounded-full ring-2 ring-primary-foreground/30"
          />
          <span className="truncate font-poppins text-sm font-bold uppercase tracking-wide text-primary-foreground">
            Futbolegas
          </span>
        </Link>
        <CuentaHeader />
      </div>
    </header>
  );
}
