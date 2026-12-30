'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { Session, User } from '@supabase/supabase-js';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabaseAuthClient';
import { esAdmin, permisosDeCuenta } from '@/lib/roles';
import {
  accionRefrescoPerfil,
  clasificarLecturaPerfil,
  MENSAJE_REFRESCO_PERFIL,
  perfilTrasLectura,
  type LecturaPerfil,
} from '@/lib/refrescoPerfil';
import type { JugadorPerfil } from '@/types/Jugador';

type SesionCuentaValor = {
  listo: boolean;
  session: Session | null;
  isSuperAdmin: boolean;
  isAdmin: boolean;
  isPlayer: boolean;
  jugadorId: number | null;
  perfil: JugadorPerfil | null;
  cerrarSesion: () => Promise<boolean>;
  recargarPerfil: () => Promise<void>;
  refrescarPerfil: (opciones?: { forzar?: boolean }) => Promise<void>;
};

const SesionCuentaContext = createContext<SesionCuentaValor | null>(null);

export function useSesionCuenta() {
  const valor = useContext(SesionCuentaContext);
  if (!valor) {
    throw new Error('useSesionCuenta debe usarse dentro de SesionCuentaProvider');
  }
  return valor;
}

function rutaPrivada(pathname: string) {
  return pathname === '/mi-perfil'
    || pathname === '/login'
    || pathname === '/acceso-jugadores'
    || pathname.startsWith('/administracion')
    || pathname.startsWith('/armarEquipos');
}

export default function SesionCuentaProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [supabase] = useState(() => createClient());
  const [session, setSession] = useState<Session | null>(null);
  const [sesionResuelta, setSesionResuelta] = useState(false);
  const [perfil, setPerfil] = useState<JugadorPerfil | null>(null);
  const [perfilListo, setPerfilListo] = useState(false);
  const [usuario, setUsuario] = useState<User | null>(null);
  const [rolListo, setRolListo] = useState(false);
  const [superadminDb, setSuperadminDb] = useState(false);
  const [superadminListo, setSuperadminListo] = useState(false);

  useEffect(() => {
    let activo = true;
    // getSession() puede resolverse tarde y con null, después de que el
    // listener ya entregó la sesión. En QA ese reemplazo cierra el menú
    // a media pulsación. Si el listener ya habló, esa respuesta se ignora.
    let generacion = 0;
    const alPedirSesion = generacion;

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, siguiente) => {
      if (!activo) return;
      generacion += 1;
      setSession(siguiente);
      setSesionResuelta(true);
    });

    supabase.auth.getSession().then(({ data, error }) => {
      if (!activo || generacion !== alPedirSesion) return;
      if (error) console.error(error.message);
      setSession(data.session);
      setSesionResuelta(true);
    }).catch((error: unknown) => {
      console.error(error);
      if (activo && generacion === alPedirSesion) setSesionResuelta(true);
    });

    return () => {
      activo = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  const userId = session?.user.id ?? null;
  const accessToken = session?.access_token ?? null;
  const perfilCargadoPara = useRef<string | null>(null);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  // La cookie a veces trae el usuario sin app_metadata. El JWT y getUser() sí.
  const adminEnCookie = esAdmin(session?.user, accessToken);
  const isSuperAdmin = adminEnCookie || esAdmin(usuario, accessToken) || superadminDb;
  const rolResuelto = !session || adminEnCookie || rolListo;
  const permisos = permisosDeCuenta({
    superAdmin: isSuperAdmin,
    jugadorId: perfil?.id ?? null,
    esAdminFicha: perfil?.es_admin === true,
  });
  const { isAdmin, isPlayer, jugadorId } = permisos;

  useEffect(() => {
    if (!sesionResuelta) return;
    const actual = sessionRef.current;
    if (!actual) {
      setUsuario(null);
      setRolListo(true);
      return;
    }
    if (esAdmin(actual.user, actual.access_token)) {
      setUsuario(actual.user);
      setRolListo(true);
      return;
    }

    let activo = true;
    supabase.auth.getUser().then(({ data, error }) => {
      if (!activo) return;
      if (error) console.error(error.message);
      setUsuario(data.user ?? sessionRef.current?.user ?? null);
      setRolListo(true);
    }).catch((error: unknown) => {
      console.error(error);
      if (!activo) return;
      setUsuario(sessionRef.current?.user ?? null);
      setRolListo(true);
    });
    return () => {
      activo = false;
    };
  }, [sesionResuelta, accessToken, supabase]);

  const refrescoEnCurso = useRef<Promise<void> | null>(null);
  const ultimoRefresco = useRef(0);

  const aplicarLectura = useCallback((id: string, lectura: LecturaPerfil) => {
    if (sessionRef.current?.user.id !== id) return;
    setPerfil((actual) => perfilTrasLectura(actual, lectura));
    perfilCargadoPara.current = id;
    setPerfilListo(true);
  }, []);

  const leerPerfil = useCallback(async (id: string) => {
    ultimoRefresco.current = Date.now();
    let lectura: LecturaPerfil;
    try {
      const response = await fetch('/api/perfil', { cache: 'no-store' });
      const payload = await response.json().catch(() => null);
      const data = payload && typeof payload === 'object' && 'data' in payload
        ? (payload as { data?: unknown }).data
        : null;
      lectura = clasificarLecturaPerfil({ ok: response.ok, status: response.status, data });
    } catch {
      lectura = { estado: 'transitorio' };
    }
    aplicarLectura(id, lectura);
  }, [aplicarLectura]);

  const refrescarPerfil = useCallback(async (opciones?: { forzar?: boolean }) => {
    const forzar = opciones?.forzar === true;
    const id = sessionRef.current?.user.id ?? null;
    const enCurso = refrescoEnCurso.current;
    if (enCurso) {
      if (!forzar) return enCurso;
      const trabajo = enCurso.then(() => {
        const siguiente = sessionRef.current?.user.id ?? null;
        if (!siguiente) {
          setPerfil(null);
          perfilCargadoPara.current = null;
          setPerfilListo(true);
          return;
        }
        return leerPerfil(siguiente);
      });
      refrescoEnCurso.current = trabajo;
      try {
        await trabajo;
      } finally {
        if (refrescoEnCurso.current === trabajo) refrescoEnCurso.current = null;
      }
      return;
    }

    const decision = accionRefrescoPerfil({
      haySesion: Boolean(id),
      forzar,
      enCurso: false,
      ahora: Date.now(),
      ultimoInicio: ultimoRefresco.current,
    });
    if (decision === 'sin-sesion' || !id) {
      setPerfil(null);
      perfilCargadoPara.current = null;
      setPerfilListo(true);
      return;
    }
    if (decision === 'espera') return;

    const trabajo = leerPerfil(id);
    refrescoEnCurso.current = trabajo;
    try {
      await trabajo;
    } finally {
      if (refrescoEnCurso.current === trabajo) refrescoEnCurso.current = null;
    }
  }, [leerPerfil]);

  const recargarPerfil = useCallback(() => refrescarPerfil({ forzar: true }), [refrescarPerfil]);

  useEffect(() => {
    if (!sesionResuelta || !rolResuelto) return;
    if (!userId) {
      perfilCargadoPara.current = null;
      setPerfil(null);
      setPerfilListo(true);
      setSuperadminDb(false);
      setSuperadminListo(true);
      return;
    }

    setSuperadminListo(false);
    let activo = true;
    void fetch('/api/grupos', { cache: 'no-store' })
      .then(async (response) => (response.ok ? response.json() : null))
      .then((payload: { superadmin?: boolean } | null) => {
        if (!activo || sessionRef.current?.user.id !== userId) return;
        setSuperadminDb(payload?.superadmin === true);
        setSuperadminListo(true);
      })
      .catch(() => {
        if (!activo || sessionRef.current?.user.id !== userId) return;
        setSuperadminDb(false);
        setSuperadminListo(true);
      });

    // Cambiar de cuenta no puede seguir mostrando la ficha anterior.
    // El mismo usuario se refresca sin ocultar el header: listo a false
    // desmonta la hoja del menú.
    if (perfilCargadoPara.current !== userId) {
      setPerfil(null);
      setPerfilListo(false);
    }
    void refrescarPerfil({ forzar: true });
    return () => {
      activo = false;
    };
  }, [sesionResuelta, rolResuelto, userId, refrescarPerfil]);

  useEffect(() => {
    if (!userId) return;
    const alVolver = () => {
      if (document.visibilityState !== 'visible') return;
      void refrescarPerfil();
    };
    const alFoco = () => {
      void refrescarPerfil();
    };
    const alMensaje = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      if ((data as { type?: unknown }).type !== MENSAJE_REFRESCO_PERFIL) return;
      void refrescarPerfil({ forzar: true });
    };
    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener('focus', alFoco);
    navigator.serviceWorker?.addEventListener('message', alMensaje);
    return () => {
      document.removeEventListener('visibilitychange', alVolver);
      window.removeEventListener('focus', alFoco);
      navigator.serviceWorker?.removeEventListener('message', alMensaje);
    };
  }, [userId, refrescarPerfil]);

  const cerrarSesion = useCallback(async () => {
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) {
      console.error(error.message);
      toast.error('No se pudo cerrar la sesión');
      return false;
    }
    if (rutaPrivada(pathname)) router.push('/');
    else router.refresh();
    return true;
  }, [pathname, router, supabase]);

  const listo = sesionResuelta && rolResuelto && perfilListo && superadminListo;

  const valor = useMemo<SesionCuentaValor>(() => ({
    listo,
    session,
    isSuperAdmin,
    isAdmin,
    isPlayer,
    jugadorId,
    perfil,
    cerrarSesion,
    recargarPerfil,
    refrescarPerfil,
  }), [listo, session, isSuperAdmin, isAdmin, isPlayer, jugadorId, perfil, cerrarSesion, recargarPerfil, refrescarPerfil]);

  return (
    <SesionCuentaContext.Provider value={valor}>
      {children}
    </SesionCuentaContext.Provider>
  );
}
