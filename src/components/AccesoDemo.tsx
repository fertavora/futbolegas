'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabaseAuthClient';
import { emailCuentaDemo, passwordCuentaDemoPublica } from '@/lib/demo';
import { mensajeErrorAuth } from '@/lib/mensajeErrorAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function AccesoDemo() {
  const router = useRouter();
  const [email, setEmail] = useState(emailCuentaDemo());
  const [password, setPassword] = useState(passwordCuentaDemoPublica());
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const entrar = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setEnviando(true);
    const supabase = createClient();
    const { error: fallo } = await supabase.auth.signInWithPassword({ email, password });
    if (fallo) {
      setError(mensajeErrorAuth(fallo));
      setEnviando(false);
      return;
    }
    router.replace('/');
    router.refresh();
  };

  return (
    <div data-testid="avisoModoDemo" className="w-full space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-left text-amber-950">
      <p data-testid="textoModoDemo" className="text-sm font-medium">
        Modo demo. Los datos se limpian cada 24 horas.
      </p>
      <p className="text-sm">
        Entra con la cuenta de administrador de ejemplo:
      </p>
      <p data-testid="credencialesDemo" className="text-sm">
        <span className="font-medium">{emailCuentaDemo()}</span>
        {' / '}
        <span className="font-medium">{passwordCuentaDemoPublica()}</span>
      </p>
      <form onSubmit={entrar} className="space-y-3" data-testid="formAccesoDemo">
        <div>
          <Label htmlFor="emailDemo" className="mb-2 block">Correo</Label>
          <Input
            id="emailDemo"
            data-testid="inputEmailDemo"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </div>
        <div>
          <Label htmlFor="passwordDemo" className="mb-2 block">Contraseña</Label>
          <Input
            id="passwordDemo"
            data-testid="inputPasswordDemo"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </div>
        <Button type="submit" data-testid="botonEntrarDemo" className="w-full" disabled={enviando}>
          Entrar en la demo
        </Button>
      </form>
      {error ? (
        <p data-testid="accesoDemoError" className="text-sm text-destructive">{error}</p>
      ) : null}
    </div>
  );
}
