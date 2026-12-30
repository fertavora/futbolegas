'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { POSICION_LABEL, POSICIONES, type Posicion } from '@/lib/playerOptions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

const selectClassName = 'flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

export default function CompletarPerfil() {
  const router = useRouter();
  const [nombre, setNombre] = useState('');
  const [posicion, setPosicion] = useState<Posicion | ''>('');
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  const guardar = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      const response = await fetch('/api/perfil/ficha', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nombre,
          posicion_principal: posicion || null,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(typeof payload.error === 'string' ? payload.error : 'No se pudo guardar el perfil');
        setEnviando(false);
        return;
      }
      const next = new URLSearchParams(window.location.search).get('next');
      router.push(next && next.startsWith('/') && !next.startsWith('//') ? next : '/crear-grupo');
    } catch {
      setError('No se pudo guardar el perfil');
      setEnviando(false);
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4" data-testid="paginaCompletarPerfil">
      <Card>
        <CardHeader>
          <CardTitle data-testid="tituloCompletarPerfil" className="font-poppins text-lg">Completa tu perfil</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(event) => void guardar(event)}
            className="space-y-4"
            data-testid="completarPerfilForm"
            data-hydrated={hydrated ? 'true' : 'false'}
          >
            <div>
              <Label htmlFor="completarNombre" className="mb-2 block">Nombre</Label>
              <Input
                id="completarNombre"
                data-testid="completarNombre"
                value={nombre}
                onChange={(event) => setNombre(event.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="completarPosicion" className="mb-2 block">Posición (opcional)</Label>
              <select
                id="completarPosicion"
                data-testid="completarPosicion"
                className={selectClassName}
                value={posicion}
                onChange={(event) => setPosicion(event.target.value as Posicion | '')}
              >
                <option value="">Sin indicar</option>
                {POSICIONES.map((valor) => (
                  <option key={valor} value={valor}>{POSICION_LABEL[valor]}</option>
                ))}
              </select>
            </div>
            <p className="text-xs text-muted-foreground">La foto la puedes añadir después en Mi perfil.</p>
            <Button data-testid="buttonGuardarFicha" type="submit" className="w-full" disabled={enviando}>
              Continuar
            </Button>
          </form>
          {error ? (
            <p data-testid="completarPerfilError" className="mt-4 text-sm text-destructive">{error}</p>
          ) : null}
        </CardContent>
      </Card>
    </main>
  );
}
