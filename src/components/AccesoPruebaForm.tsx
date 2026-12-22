'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { mensajeErrorAuth } from '@/lib/mensajeErrorAuth';

const CUENTAS_JUGADOR_SEED = [
  'superadmin@futbolegas.com',
  ...Array.from({ length: 20 }, (_, indice) => {
    const n = indice + 1;
    return `jugador${n}@futbolegas.com`;
  }),
];
const PASSWORD_PRUEBA = 'password123';

export function AccesoPruebaForm({ token, next }: { token?: string; next?: string | null }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  const elegirCuenta = (valor: string) => {
    setEmail(valor);
    if (valor) setPassword(PASSWORD_PRUEBA);
  };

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
        setError(mensajeErrorAuth(payload.error ?? 'No se pudo entrar'));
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
        <Label htmlFor="cuentaPrueba" className="mb-2 block text-foreground">Jugador del seed</Label>
        <select
          id="cuentaPrueba"
          data-testid="selectCuentaPrueba"
          className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
          value={CUENTAS_JUGADOR_SEED.includes(email) ? email : ''}
          onChange={(event) => elegirCuenta(event.target.value)}
        >
          <option value="">Elegir superadmin o jugador1 … jugador20</option>
          {CUENTAS_JUGADOR_SEED.map((cuenta) => (
            <option key={cuenta} value={cuenta}>{cuenta}</option>
          ))}
        </select>
      </div>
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
