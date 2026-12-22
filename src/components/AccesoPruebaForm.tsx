'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function AccesoPruebaForm({ token, next }: { token?: string; next?: string | null }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  const entrar = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      const nextActual = next ?? new URLSearchParams(window.location.search).get('next');
      const response = await fetch('/api/auth/prueba', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, token, next: nextActual }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || typeof payload.redirect !== 'string') {
        setError(payload.error ?? 'No se pudo entrar');
        setEnviando(false);
        return;
      }
      window.location.assign(payload.redirect);
    } catch {
      setError('No se pudo entrar');
      setEnviando(false);
    }
  };

  return (
    <form
      onSubmit={entrar}
      data-testid="accesoPruebaForm"
      data-hydrated={hydrated ? 'true' : 'false'}
      className="space-y-3 rounded-lg border border-dashed border-border p-3"
    >
      <p className="text-xs text-muted-foreground">Acceso de prueba (local y QA)</p>
      <div>
        <Label htmlFor="emailPrueba" className="mb-2 block text-foreground">Correo</Label>
        <Input
          id="emailPrueba"
          data-testid="inputEmailPrueba"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
      </div>
      <div>
        <Label htmlFor="passwordPrueba" className="mb-2 block text-foreground">Contraseña</Label>
        <Input
          id="passwordPrueba"
          data-testid="inputPasswordPrueba"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
      </div>
      <Button data-testid="buttonEntrarPrueba" type="submit" variant="outline" className="w-full" disabled={enviando}>
        Entrar con cuenta de prueba
      </Button>
      {error ? (
        <p data-testid="accesoPruebaError" className="text-sm text-destructive">{error}</p>
      ) : null}
    </form>
  );
}
