'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MapPin } from 'lucide-react';
import { hrefGrupo, slugDesdeRuta } from '@/lib/grupo';
import { campoDeRelacion, urlComoLlegar } from '@/lib/camposGrupo';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import type { CampoResumen } from '@/types/Campo';

export default function FilaCampoPartido({
  campo,
}: {
  campo: CampoResumen | CampoResumen[] | null | undefined;
}) {
  const pathname = usePathname();
  const slug = useGrupoOpcional()?.grupo?.slug ?? slugDesdeRuta(pathname) ?? null;
  const fila = campoDeRelacion(campo);
  if (!fila || !slug) return null;

  const href = hrefGrupo(slug, `/campos/${fila.id}`);
  const llegar = urlComoLlegar(fila);

  return (
    <div
      data-testid="fila-campo-partido"
      className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2"
    >
      <Link
        href={href}
        data-testid="enlace-campo-partido"
        className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium text-foreground"
      >
        <MapPin className="size-4 shrink-0" aria-hidden />
        <span data-testid="nombre-campo-partido" className="truncate">{fila.nombre}</span>
      </Link>
      <a
        href={llegar}
        target="_blank"
        rel="noreferrer"
        data-testid="como-llegar-partido"
        className="shrink-0 text-sm font-medium text-primary underline-offset-2 hover:underline"
      >
        Cómo llegar
      </a>
    </div>
  );
}
