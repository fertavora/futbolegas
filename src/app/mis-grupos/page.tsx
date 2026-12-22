'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useGrupo } from '@/components/GrupoContexto';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function MisGrupos() {
  const { listo, grupos, elegirGrupo } = useGrupo();
  const router = useRouter();
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [mostrarCodigo, setMostrarCodigo] = useState(false);

  const unirme = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const response = await fetch('/api/unirme/resolver', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ valor: codigo }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || typeof payload.ruta !== 'string') {
      setError(typeof payload.error === 'string' ? payload.error : 'No se pudo leer el código');
      return;
    }
    router.push(payload.ruta);
  };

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
            <div className="space-y-3">
              <p data-testid="misGruposVacio" className="text-sm text-muted-foreground">
                Todavía no perteneces a ningún grupo.
              </p>
              <Button asChild className="w-full">
                <Link href="/crear-grupo" data-testid="botonCrearGrupoVacio">Crear un grupo</Link>
              </Button>
              <Button type="button" variant="outline" className="w-full" data-testid="botonTengoCodigo" onClick={() => setMostrarCodigo(true)}>
                Tengo un código o enlace
              </Button>
            </div>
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
          {listo && grupos.length > 0 ? (
            <div className="mt-4 flex flex-col gap-2">
              <Button asChild variant="outline" className="w-full">
                <Link href="/crear-grupo" data-testid="botonCrearGrupo">Crear un grupo</Link>
              </Button>
              <Button type="button" variant="outline" className="w-full" data-testid="botonTengoCodigo" onClick={() => setMostrarCodigo(true)}>
                Tengo un código o enlace
              </Button>
            </div>
          ) : null}
          {mostrarCodigo ? (
            <form onSubmit={(event) => void unirme(event)} className="mt-4 space-y-3" data-testid="formCodigoGrupo">
              <Label htmlFor="codigoGrupo">Enlace o código</Label>
              <Input
                id="codigoGrupo"
                data-testid="inputCodigoGrupo"
                value={codigo}
                onChange={(event) => setCodigo(event.target.value)}
                placeholder="Pega el enlace /unirme o el código"
              />
              <Button type="submit" className="w-full" data-testid="botonUnirmeCodigo">Unirme</Button>
              {error ? <p data-testid="codigoGrupoError" className="text-sm text-destructive">{error}</p> : null}
            </form>
          ) : null}
          <p className="mt-4 text-center text-sm">
            <Link href="/" data-testid="linkVolverInicioGrupos" className="underline">Volver al inicio</Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
