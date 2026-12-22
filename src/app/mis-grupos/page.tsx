'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useGrupo } from '@/components/GrupoContexto';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

export default function MisGrupos() {
  const { listo, grupos, elegirGrupo } = useGrupo();

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4" data-testid="paginaMisGrupos">
      <Card>
        <CardHeader>
          <CardTitle data-testid="tituloMisGrupos" className="font-poppins text-lg">Mis grupos</CardTitle>
        </CardHeader>
        <CardContent>
          {!listo ? (
            <Skeleton className="h-24 w-full" />
          ) : grupos.length === 0 ? (
            <p data-testid="misGruposVacio" className="text-sm text-muted-foreground">
              Todavía no perteneces a ningún grupo. Cuando te inviten, aparecerá aquí.
            </p>
          ) : (
            <ul className="flex flex-col gap-2" data-testid="listaMisGrupos">
              {grupos.map((grupo) => (
                <li key={grupo.slug}>
                  <button
                    type="button"
                    data-testid={`misGrupos-${grupo.slug}`}
                    className="flex min-h-12 w-full items-center gap-3 rounded-lg border border-border px-3 text-left"
                    onClick={() => void elegirGrupo(grupo.slug)}
                  >
                    <Image src={grupo.escudo_url || '/futbolegas-logo.png'} alt="" width={32} height={32} className="rounded-full" />
                    <span className="font-medium">{grupo.nombre}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-center text-sm">
            <Link href="/" data-testid="linkVolverInicioGrupos" className="underline">Volver al inicio</Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
