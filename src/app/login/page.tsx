'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff } from 'lucide-react';
import { createClient } from '@/lib/supabaseAuthClient';
import { destinoTrasLogin, nextPidePerfil } from '@/lib/destinoLogin';
import { ERROR_LOGIN_GENERICO } from '@/lib/accesoCuenta';
import { mensajeErrorAuth } from '@/lib/mensajeErrorAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

async function cuentaEsSuperadmin(
  supabase: ReturnType<typeof createClient>,
): Promise<boolean> {
  const rpc = await supabase.rpc('es_superadmin');
  return rpc.data === true;
}

export default function Login() {
  const supabase = createClient();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();

    const { data, error: fallo } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (fallo) {
      setError(mensajeErrorAuth(fallo));
      return;
    }

    setError(null);
    const { data: { user } } = await supabase.auth.getUser();
    const autenticado = user ?? data.user;
    if (!autenticado || !(await cuentaEsSuperadmin(supabase))) {
      await supabase.auth.signOut();
      setError(ERROR_LOGIN_GENERICO);
      return;
    }

    const next = new URLSearchParams(window.location.search).get('next');
    let sinJugador = true;
    if (nextPidePerfil(next)) {
      const perfil = await fetch('/api/perfil', { cache: 'no-store' });
      sinJugador = !perfil.ok;
    }
    router.push(destinoTrasLogin({
      esAdmin: true,
      primerAcceso: false,
      faltaPosicion: false,
      sinJugador,
      next,
    }));
  };

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4">
      <Card>
        <CardHeader className="items-center">
          <CardTitle className="font-poppins text-lg">Administración</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleLogin}
            className="space-y-4"
            data-testid="loginForm"
            data-hydrated={hydrated ? 'true' : 'false'}
          >
            <div>
              <Label htmlFor="email" className="mb-2 block text-foreground">Usuario</Label>
              <Input
                data-testid="userField"
                type="email"
                id="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Escribir usuario"
                required
              />
            </div>
            <div>
              <Label htmlFor="password" className="mb-2 block text-foreground">Contraseña</Label>
              <div className="relative">
                <Input
                  data-testid="passwordField"
                  type={showPassword ? 'text' : 'password'}
                  id="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Escribir contraseña"
                  required
                  className="pr-10"
                />
                <button
                  type="button"
                  data-testid="togglePasswordVisibility"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="absolute right-0 top-0 flex h-9 w-9 items-center justify-center text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>
            <Button
              data-testid="buttonLogIn"
              type="submit"
              className="w-full"
            >
              Ingresar
            </Button>
          </form>
          {error && (
            <p data-testid="loginError" className="mt-4 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>
          )}
        </CardContent>
      </Card>
      <p className="text-center text-sm text-muted-foreground">
        <Link href="/acceso-jugadores" data-testid="linkAccesoJugadores" className="underline">
          Acceso jugadores
        </Link>
      </p>
    </main>
  )
}
