'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import CuentaHeader from '@/components/CuentaHeader';
import SelectorGrupo from '@/components/SelectorGrupo';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import { useHrefGrupo } from '@/hooks/useHrefGrupo';

function totalEncuestaValido(valor: unknown): valor is number {
  return typeof valor === 'number' && Number.isInteger(valor) && valor >= 0;
}

export default function Header() {
  const pathname = usePathname();
  const grupo = useGrupoOpcional();
  const href = useHrefGrupo();
  const superadmin = pathname === '/superadmin' || pathname.startsWith('/superadmin/');
  const [totalEncuesta, setTotalEncuesta] = useState<number | null>(null);

  useEffect(() => {
    if (!superadmin) {
      setTotalEncuesta(null);
      return;
    }
    let activo = true;
    fetch('/api/superadmin/encuesta?formato=conteo', { cache: 'no-store' })
      .then(async (respuesta) => {
        if (!respuesta.ok) return null;
        const cuerpo = await respuesta.json() as { total?: unknown };
        return totalEncuestaValido(cuerpo.total) ? cuerpo.total : null;
      })
      .then((total) => {
        if (activo) setTotalEncuesta(total);
      })
      .catch(() => {
        if (activo) setTotalEncuesta(null);
      });
    return () => {
      activo = false;
    };
  }, [superadmin, pathname]);

  if (superadmin) {
    const textoEncuesta = totalEncuesta == null ? 'Encuesta' : `Encuesta · ${totalEncuesta}`;
    return (
      <header
        data-testid="cabeceraSuperadmin"
        className="w-full border-b border-indigo-300/40 bg-slate-800 shadow-sm"
      >
        <div className="mx-auto flex max-w-md flex-col gap-1 px-4 py-1.5 lg:max-w-none">
          <div className="flex min-w-0 items-center gap-2">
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
            <Link
              href="/superadmin/encuesta"
              data-testid="enlaceCabeceraEncuesta"
              className="shrink-0 truncate text-xs font-medium text-white/90 underline-offset-2 hover:underline"
            >
              {textoEncuesta}
            </Link>
            <CuentaHeader />
          </div>
          <Link
            href="/"
            data-testid="enlaceVolverApp"
            className="w-fit text-xs font-medium text-white/80 underline-offset-2 hover:underline"
          >
            ← Volver a la app
          </Link>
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
