'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Info } from 'lucide-react';
import { toast } from 'sonner';
import FotoPerfil from '@/components/FotoPerfil';
import { useSesionCuenta } from '@/components/SesionCuenta';
import { faltaPosicionPrincipal } from '@/lib/destinoLogin';
import {
  NIVEL_LABEL,
  NIVELES,
  POSICION_LABEL,
  POSICIONES,
  type Nivel,
  type Posicion,
} from '@/lib/playerOptions';
import type { JugadorPerfil } from '@/types/Jugador';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

const selectClassName = 'flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

function sigueEnPerfil() {
  const path = window.location.pathname;
  return path === '/mi-perfil' || path.endsWith('/mi-perfil');
}

export default function MiPerfil() {
  const router = useRouter();
  const { listo, session, isAdmin, isPlayer } = useSesionCuenta();
  const usuarioId = session?.user.id ?? null;
  const sesionPrevia = useRef<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [perfil, setPerfil] = useState<JugadorPerfil | null>(null);
  const [sinJugador, setSinJugador] = useState(false);
  const [posicionPrincipal, setPosicionPrincipal] = useState<Posicion | ''>('');
  const [posicionAlternativa, setPosicionAlternativa] = useState<Posicion | ''>('');
  const [nivel, setNivel] = useState<Nivel | ''>('');
  const [nombre, setNombre] = useState('');
  const [enGrupo, setEnGrupo] = useState<{ dorsal: number | null; nivel: string | null; rol: string } | null>(null);

  const aplicarPerfil = useCallback((data: JugadorPerfil) => {
    setPerfil(data);
    setNombre(data.nombre ?? '');
    setPosicionPrincipal(data.posicion_principal ?? '');
    setPosicionAlternativa(data.posicion_alternativa ?? '');
    setNivel(data.nivel ?? '');
  }, []);

  useEffect(() => {
    if (!listo) return;
    let activo = true;

    // La sesión ya la resolvió SesionCuenta. getUser() aquí iba a la red y,
    // si el siguiente goto abortaba esa petición, el usuario volvía null
    // aunque la cookie siguiera válida: el replace a /acceso-jugadores
    // cortaba la navegación.
    const salir = (ruta: string) => {
      if (!activo || !sigueEnPerfil()) return;
      router.replace(ruta);
    };

    const cargar = async () => {
      const habiaSesion = Boolean(sesionPrevia.current);
      sesionPrevia.current = usuarioId;
      // Entrar en /mi-perfil sin sesión va a acceso. Cerrar sesión aquí no:
      // SesionCuenta ya navega al inicio, y un replace simultáneo lo pisa.
      if (!usuarioId) {
        if (!habiaSesion) salir('/acceso-jugadores');
        return;
      }
      // Un admin sin ficha no es un jugador a medias: Administración es su sitio.
      // Un jugador-admin sí tiene ficha y se queda en Mi perfil.
      if (isAdmin && !isPlayer) {
        salir('/administracion');
        return;
      }

      let response: Response;
      try {
        response = await fetch('/api/perfil', { cache: 'no-store' });
      } catch {
        return;
      }
      if (!activo || !sigueEnPerfil()) return;

      if (response.status === 401) {
        salir('/acceso-jugadores');
        return;
      }
      if (response.status === 404) {
        setSinJugador(true);
        setLoading(false);
        return;
      }
      if (!response.ok) {
        toast.error('No se pudo cargar el perfil');
        setLoading(false);
        return;
      }
      const payload = await response.json();
      if (!activo || !sigueEnPerfil()) return;
      setSinJugador(false);
      aplicarPerfil(payload.data);
      setEnGrupo(payload.data?.en_grupo ?? null);
      setLoading(false);
    };

    void cargar();
    return () => {
      activo = false;
    };
  }, [aplicarPerfil, isAdmin, isPlayer, listo, router, usuarioId]);

  const nivelBloqueado = perfil?.nivel != null;

  const guardarPerfil = async (event: React.FormEvent) => {
    event.preventDefault();
    setGuardando(true);
    try {
      const response = await fetch('/api/perfil', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nombre: nombre.trim(),
          posicion_principal: posicionPrincipal || null,
          posicion_alternativa: posicionAlternativa || null,
          ...(nivelBloqueado ? {} : { nivel: nivel || null }),
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error(payload.error ?? 'No se pudo guardar el perfil');
        return;
      }
      aplicarPerfil(payload.data);
      toast.success('Perfil actualizado');
    } catch {
      toast.error('No se pudo guardar el perfil');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4">
      <Card>
        <CardHeader className="items-center pb-2">
          <CardTitle data-testid="tituloMiPerfil" className="font-poppins text-lg">Mi perfil</CardTitle>
        </CardHeader>
        <CardContent>
          <h2 data-testid="tituloTuCuenta" className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Tu cuenta</h2>
          {loading ? (
            <Skeleton className="h-40 w-full" />
          ) : sinJugador ? (
            <p data-testid="perfilSinJugador" className="text-center text-sm text-muted-foreground">
              Esta cuenta no tiene un jugador vinculado.
            </p>
          ) : (
            <FotoPerfil
              nombre={nombre}
              avatarImage={perfil?.avatar_image}
              onAvatar={(avatar) => {
                setPerfil((actual) => (actual ? { ...actual, avatar_image: avatar } : actual));
              }}
            >
              {faltaPosicionPrincipal(perfil?.posicion_principal) ? (
                <div
                  role="status"
                  data-testid="bannerPosicionPrincipal"
                  className="mb-4 flex items-start gap-3 rounded-lg border border-accent-foreground/10 bg-accent px-3 py-3 text-sm text-accent-foreground"
                >
                  <Info className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                  <p>Completa tu perfil para que el equipo sepa dónde juegas</p>
                </div>
              ) : null}
              <form onSubmit={guardarPerfil} className="space-y-4">
              <div>
                <Label htmlFor="perfilNombre" className="mb-2 block text-foreground">Nombre</Label>
                <Input
                  id="perfilNombre"
                  data-testid="perfilNombre"
                  value={nombre}
                  onChange={(event) => setNombre(event.target.value)}
                  required
                />
              </div>
              <div>
                <Label htmlFor="posicionPrincipal" className="mb-2 block text-foreground">Posición principal</Label>
                <select
                  id="posicionPrincipal"
                  data-testid="selectPosicionPrincipal"
                  className={selectClassName}
                  value={posicionPrincipal}
                  onChange={(event) => setPosicionPrincipal(event.target.value as Posicion | '')}
                >
                  <option value="">Sin indicar</option>
                  {POSICIONES.map((value) => (
                    <option key={value} value={value}>{POSICION_LABEL[value]}</option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="posicionAlternativa" className="mb-2 block text-foreground">Posición alternativa</Label>
                <select
                  id="posicionAlternativa"
                  data-testid="selectPosicionAlternativa"
                  className={selectClassName}
                  value={posicionAlternativa}
                  onChange={(event) => setPosicionAlternativa(event.target.value as Posicion | '')}
                >
                  <option value="">Ninguna</option>
                  {POSICIONES.map((value) => (
                    <option key={value} value={value}>{POSICION_LABEL[value]}</option>
                  ))}
                </select>
              </div>
              <Button data-testid="buttonGuardarPerfil" type="submit" className="w-full" disabled={guardando}>
                Guardar perfil
              </Button>
            </form>
            </FotoPerfil>
          )}
        </CardContent>
      </Card>
      {!loading && !sinJugador ? (
        <Card>
          <CardHeader>
            <CardTitle data-testid="tituloEnEsteGrupo" className="font-poppins text-base">En este grupo</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <p className="text-xs text-muted-foreground">Dorsal</p>
              <p data-testid="perfilDorsal" className="font-medium text-foreground">{enGrupo?.dorsal ?? perfil?.dorsal}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Rol</p>
              <p data-testid="perfilRolGrupo" className="font-medium text-foreground">{enGrupo?.rol === 'admin' ? 'Administrador' : 'Jugador'}</p>
            </div>
            {(enGrupo?.nivel || perfil?.nivel) ? (
              <div>
                <p className="mb-2 text-sm font-medium text-foreground">Nivel</p>
                <Badge variant="secondary" data-testid="nivelSoloLectura">{NIVEL_LABEL[(enGrupo?.nivel ?? perfil?.nivel) as Nivel]}</Badge>
                <p data-testid="notaNivelAdmin" className="mt-2 text-xs text-muted-foreground">
                  El nivel lo ajusta el administrador.
                </p>
              </div>
            ) : (
              <div>
                <Label htmlFor="nivel" className="mb-2 block text-foreground">Nivel</Label>
                <select
                  id="nivel"
                  data-testid="selectNivel"
                  className={selectClassName}
                  value={nivel}
                  onChange={(event) => setNivel(event.target.value as Nivel | '')}
                >
                  <option value="">Sin indicar</option>
                  {NIVELES.map((value) => (
                    <option key={value} value={value}>{NIVEL_LABEL[value]}</option>
                  ))}
                </select>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}
    </main>
  );
}
