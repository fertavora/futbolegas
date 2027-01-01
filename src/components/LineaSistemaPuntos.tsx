'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Info } from 'lucide-react';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { hrefGrupo } from '@/lib/grupo';
import {
  CRITERIOS_DESEMPATE_CLASIFICACION,
  ejemploSistemaPuntos,
  textoSistemaPuntos,
  type SistemaPuntos,
} from '@/lib/sistemaPuntos';

export default function LineaSistemaPuntos({
  sistema,
  slug,
  mostrarLinea = true,
}: {
  sistema: SistemaPuntos | null;
  slug?: string | null;
  mostrarLinea?: boolean;
}) {
  const grupoCtx = useGrupoOpcional();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);

  useEffect(() => {
    if (searchParams.get('como-se-puntua') === '1') setAbierto(true);
  }, [searchParams]);

  const cambiarAbierto = (siguiente: boolean) => {
    setAbierto(siguiente);
    if (siguiente || searchParams.get('como-se-puntua') !== '1') return;
    const params = new URLSearchParams(searchParams.toString());
    params.delete('como-se-puntua');
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };
  const ejemplo = sistema ? ejemploSistemaPuntos(sistema) : null;
  const admin = Boolean(grupoCtx?.adminGrupo);
  const destino = slug ?? grupoCtx?.grupo?.slug;
  const hrefConfig = destino ? hrefGrupo(destino, '/administracion/puntos') : '/administracion/puntos';

  return (
    <div
      data-testid="lineaSistemaPuntos"
      className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-muted-foreground lg:justify-start"
    >
      {mostrarLinea && sistema ? (
        <>
          <p data-testid="textoSistemaPuntos">{textoSistemaPuntos(sistema)}</p>
          <button
            type="button"
            data-testid="botonComoSePuntua"
            aria-label="¿Cómo se puntúa?"
            className="inline-flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
            onClick={() => setAbierto(true)}
          >
            <Info className="size-3.5" aria-hidden="true" />
          </button>
          {admin ? (
            <Link
              href={hrefConfig}
              data-testid="enlaceCambiarPuntos"
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              Cambiar
            </Link>
          ) : null}
        </>
      ) : null}
      <Sheet open={abierto} onOpenChange={cambiarAbierto}>
        <SheetContent side="bottom" data-testid="hojaComoSePuntua" className="max-h-[85vh] overflow-y-auto">
          <SheetHeader>
            <SheetTitle data-testid="tituloComoSePuntua">¿Cómo se puntúa?</SheetTitle>
            <SheetDescription>
              Cada titular suma los puntos de su equipo en ese partido. Los goles no suman puntos extra.
            </SheetDescription>
          </SheetHeader>
          <div className="mt-4 space-y-3 text-sm">
            {sistema && ejemplo ? (
              <>
                <p data-testid="hojaTextoSistemaPuntos" className="font-medium text-foreground">
                  {textoSistemaPuntos(sistema)}
                </p>
                <div data-testid="hojaEjemploPuntos" className="space-y-1 text-muted-foreground">
                  <p>{ejemplo.victoria}</p>
                  <p>{ejemplo.empate}</p>
                  <p>{ejemplo.derrota}</p>
                </div>
              </>
            ) : (
              <p data-testid="hojaPuntosDesconocidos" className="text-muted-foreground">
                No se pudieron cargar los puntos de este grupo.
              </p>
            )}
            <div>
              <p className="font-medium text-foreground">Desempate</p>
              <ol data-testid="criteriosDesempate" className="mt-1 list-decimal space-y-1 pl-5 text-muted-foreground">
                {CRITERIOS_DESEMPATE_CLASIFICACION.map((criterio) => (
                  <li key={criterio}>{criterio}</li>
                ))}
              </ol>
            </div>
            {admin ? (
              <Button asChild variant="outline" className="w-full" data-testid="hojaCambiarPuntos">
                <Link href={hrefConfig}>Cambiar</Link>
              </Button>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
