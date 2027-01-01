'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ChevronDown, Settings } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import { hrefGrupo, rutaSinGrupo } from '@/lib/grupo';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

export default function SelectorGrupo({ variante }: { variante: 'movil' | 'escritorio' }) {
  const ctx = useGrupoOpcional();
  const pathname = usePathname();
  const [abierto, setAbierto] = useState(false);

  if (!ctx?.listo || ctx.grupos.length === 0) return null;

  const actual = ctx.grupo;
  const nombre = actual?.nombre ?? 'Elegir grupo';
  const escudo = actual?.escudo_url || '/futbolegas-logo.png';
  const ruta = rutaSinGrupo(pathname);

  const lista = (
    <ul className="flex flex-col gap-1" data-testid="listaGrupos">
      {ctx.grupos.map((grupo) => (
        <li key={grupo.slug}>
          <button
            type="button"
            data-testid={`opcionGrupo-${grupo.slug}`}
            className={cn(
              'flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm',
              grupo.slug === actual?.slug ? 'bg-accent text-primary' : 'hover:bg-accent/60',
            )}
            onClick={() => {
              setAbierto(false);
              void ctx.elegirGrupo(grupo.slug, ruta === '/' ? '/' : ruta);
            }}
          >
            <Image
              src={grupo.escudo_url || '/futbolegas-logo.png'}
              alt=""
              width={28}
              height={28}
              className="rounded-full"
            />
            <span className="truncate font-medium">{grupo.nombre}</span>
          </button>
        </li>
      ))}
      <li>
        <Link
          href="/mis-grupos"
          data-testid="linkMisGrupos"
          className="flex min-h-11 items-center rounded-lg px-3 text-sm text-muted-foreground hover:bg-accent/60"
          onClick={() => setAbierto(false)}
        >
          Mis grupos
        </Link>
      </li>
      {ctx.adminGrupo && actual ? (
        <li>
          <Link
            href={hrefGrupo(actual.slug, '/configuracion')}
            data-testid="linkConfiguracionGrupo"
            className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm text-muted-foreground hover:bg-accent/60"
            onClick={() => setAbierto(false)}
          >
            <Settings className="size-4 shrink-0" aria-hidden="true" />
            Configuración del grupo
          </Link>
        </li>
      ) : null}
    </ul>
  );

  if (variante === 'escritorio') {
    return (
      <div data-testid="selectorGrupoEscritorio" className="border-b border-border px-3 py-3">
        <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Grupo</p>
        {lista}
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        data-testid="selectorGrupoMovil"
        className="flex min-w-0 items-center gap-2 text-primary-foreground"
        onClick={() => setAbierto(true)}
      >
        <Image src={escudo} alt="" width={34} height={34} className="rounded-full ring-2 ring-primary-foreground/30" />
        <span className="truncate font-poppins text-sm font-bold">{nombre}</span>
        <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
      </button>
      <Sheet open={abierto} onOpenChange={setAbierto}>
        <SheetContent side="bottom" data-testid="hojaGrupos" className="rounded-t-2xl">
          <SheetHeader>
            <SheetTitle data-testid="tituloHojaGrupos">Tus grupos</SheetTitle>
          </SheetHeader>
          <div className="mt-4">{lista}</div>
        </SheetContent>
      </Sheet>
    </>
  );
}
