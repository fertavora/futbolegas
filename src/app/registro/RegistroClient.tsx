'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabaseAuthClient';
import { mensajeErrorAuth } from '@/lib/mensajeErrorAuth';
import { esErrorRegistroCerrado } from '@/lib/registroCerrado';
import { AvisoRegistroCerrado } from '@/components/AvisoRegistroCerrado';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export function RegistroClient({
  cerradoInicial,
  nextInicial,
}: {
  cerradoInicial: boolean;
  nextInicial: string | null;
}) {
  const supabase = createClient();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [cerrado, setCerrado] = useState(cerradoInicial);

  useEffect(() => {
    setHydrated(true);
  }, []);

  const registrar = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setEnviando(true);
    const { error: fallo } = await supabase.auth.signUp({ email, password });
    if (fallo) {
      if (esErrorRegistroCerrado(fallo)) {
        setCerrado(true);
        setEnviando(false);
        return;
      }
      setError(mensajeErrorAuth(fallo));
      setEnviando(false);
      return;
    }
    const next = new URLSearchParams(window.location.search).get('next');
    const destino = next && next.startsWith('/') && !next.startsWith('//')
      ? `/completar-perfil?next=${encodeURIComponent(next)}`
      : '/completar-perfil';
    router.push(destino);
  };

  if (cerrado) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4" data-testid="paginaRegistro">
        <AvisoRegistroCerrado next={nextInicial} />
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4" data-testid="paginaRegistro">
      <Card>
        <CardHeader>
          <CardTitle data-testid="tituloRegistro" className="font-poppins text-lg">Crear cuenta</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(event) => void registrar(event)}
            className="space-y-4"
            data-testid="registroForm"
            data-hydrated={hydrated ? 'true' : 'false'}
          >
            <div>
              <Label htmlFor="registroEmail" className="mb-2 block">Correo</Label>
              <Input
                id="registroEmail"
                data-testid="registroEmail"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="registroPassword" className="mb-2 block">Contraseña</Label>
              <Input
                id="registroPassword"
                data-testid="registroPassword"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={6}
                required
              />
            </div>
            <Button data-testid="buttonRegistrarse" type="submit" className="w-full" disabled={enviando}>
              Registrarme
            </Button>
          </form>
          {error ? (
            <p data-testid="registroError" className="mt-4 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>
          ) : null}
          <p className="mt-4 text-center text-sm">
            <Link href="/acceso-jugadores" data-testid="linkYaTengoCuenta" className="underline">Ya tengo cuenta</Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
