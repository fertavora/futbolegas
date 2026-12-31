'use client';

import { Suspense, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { UserRound } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import AvatarCuenta from '@/components/AvatarCuenta';
import MenuCuenta from '@/components/MenuCuenta';
import PanelNotificaciones from '@/components/PanelNotificaciones';
import { useSesionCuenta } from '@/components/SesionCuenta';
import { etiquetaCuenta, nombreParaCuenta } from '@/lib/avatarCuenta';
import { QUERY_REGISTRO_CERRADO, ocultarEntrarEnAccesoCerrado } from '@/lib/registroCerrado';
import { useMediaQuery } from '@/hooks/useMediaQuery';

const ESCRITORIO = '(min-width: 768px)';

const clasePildora = 'inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-primary-foreground/15 px-3 text-sm font-semibold text-primary-foreground ring-1 ring-inset ring-primary-foreground/40 hover:bg-primary-foreground/25';

function enfocarPrimerItem(event: Event) {
  const raiz = event.currentTarget;
  if (!(raiz instanceof HTMLElement)) return;
  const primero = raiz.querySelector<HTMLElement>('[data-autofocus-item]');
  if (!primero) return;
  event.preventDefault();
  primero.focus();
}

export default function CuentaHeader() {
  return (
    <Suspense fallback={<span className="ml-auto size-11" aria-hidden="true" />}>
      <CuentaHeaderInner />
    </Suspense>
  );
}

function CuentaHeaderInner() {
  const { listo, session, isAdmin, isPlayer, perfil } = useSesionCuenta();
  const escritorio = useMediaQuery(ESCRITORIO);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const ocultarEntrar = !session && ocultarEntrarEnAccesoCerrado(
    pathname,
    searchParams.get(QUERY_REGISTRO_CERRADO),
  );
  const userId = session?.user.id ?? null;
  const [abierto, setAbierto] = useState(false);
  const [arrastre, setArrastre] = useState(0);
  const [panelNotificaciones, setPanelNotificaciones] = useState(false);
  // Ruta que ya mostraba la barra de direcciones al abrir. usePathname() llega
  // después en una navegación lenta: cerrar al ponerse al día desmonta la hoja
  // recién abierta, a media animación.
  const rutaAlAbrir = useRef<string | null>(null);
  // El header no se desmonta al navegar. Si el menú seguía abierto (o lo estaba
  // antes de cerrar sesión), al llegar a la pantalla siguiente tiene que pintarse cerrado.
  const [cerradoEn, setCerradoEn] = useState({ userId, pathname });
  if (cerradoEn.userId !== userId || cerradoEn.pathname !== pathname) {
    const puestoAlDia = abierto
      && cerradoEn.userId === userId
      && rutaAlAbrir.current === pathname;
    setCerradoEn({ userId, pathname });
    if (!puestoAlDia) {
      setAbierto(false);
      setArrastre(0);
      setPanelNotificaciones(false);
      rutaAlAbrir.current = null;
    }
  }

  useEffect(() => {
    const abrir = () => {
      rutaAlAbrir.current = null;
      setAbierto(false);
      setPanelNotificaciones(true);
    };
    window.addEventListener('litoral-abrir-notificaciones', abrir);
    return () => window.removeEventListener('litoral-abrir-notificaciones', abrir);
  }, []);

  const nombre = nombreParaCuenta(isPlayer ? perfil?.nombre : null, session?.user.email, isAdmin);
  const etiqueta = etiquetaCuenta(nombre);

  const cerrar = () => {
    rutaAlAbrir.current = null;
    setAbierto(false);
  };

  const alCambiarApertura = (open: boolean) => {
    rutaAlAbrir.current = open ? window.location.pathname : null;
    setAbierto(open);
    if (!open) setArrastre(0);
  };

  const abrirNotificaciones = () => {
    rutaAlAbrir.current = null;
    setAbierto(false);
    window.setTimeout(() => setPanelNotificaciones(true), 200);
  };

  const soltarGesto = useRef<(() => void) | null>(null);
  useEffect(() => () => soltarGesto.current?.(), []);

  const alArrastrar = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      soltarGesto.current?.();
      const origen = event.clientY;
      const mover = (ev: globalThis.PointerEvent) => {
        setArrastre(Math.max(0, ev.clientY - origen));
      };
      const soltar = (ev: globalThis.PointerEvent) => {
        limpiar();
        setArrastre(0);
        if (ev.clientY - origen > 72) cerrar();
      };
      const limpiar = () => {
        window.removeEventListener('pointermove', mover);
        window.removeEventListener('pointerup', soltar);
        window.removeEventListener('pointercancel', soltar);
        if (soltarGesto.current === limpiar) soltarGesto.current = null;
      };
      soltarGesto.current = limpiar;
      window.addEventListener('pointermove', mover);
      window.addEventListener('pointerup', soltar);
      window.addEventListener('pointercancel', soltar);
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Si el puntero ya no está activo, el gesto sigue en window.
      }
    },
  };

  const disparadorSesion: ReactNode = (
    <button
      type="button"
      data-testid="botonCuenta"
      aria-label={etiqueta}
      className="inline-flex size-11 items-center justify-center rounded-full hover:bg-primary-foreground/10"
    >
      <AvatarCuenta
        nombre={nombre}
        jugadorId={isPlayer ? perfil?.id : null}
        avatarImage={isPlayer ? perfil?.avatar_image : null}
        className="ring-2 ring-primary-foreground/40"
        testId="fotoCuentaHeader"
      />
    </button>
  );

  const disparadorEntrar: ReactNode = (
    <button
      type="button"
      data-testid="linkEntrar"
      aria-haspopup="menu"
      className={clasePildora}
    >
      <UserRound aria-hidden="true" className="size-4" />
      Entrar
    </button>
  );

  const disparador: ReactNode = session ? disparadorSesion : disparadorEntrar;
  const mostrarMenu = listo && (Boolean(session) || !ocultarEntrar);

  const menu = (
    <MenuCuenta presentacion={escritorio ? 'menu' : 'hoja'} onNavigate={cerrar} onAbrirNotificaciones={abrirNotificaciones} />
  );

  // data-hydrated pasa a true cuando la sesión (y el perfil, si es jugador) ya está
  // resuelta. Los tests no pulsan antes: el primer render aún no sabe si hay avatar.
  return (
    <div
      data-testid="cuentaHeader"
      data-hydrated={listo ? 'true' : 'false'}
      data-es-admin={isAdmin ? 'true' : 'false'}
      className="ml-auto flex shrink-0"
    >
      {!listo ? <span className="size-11" aria-hidden="true" /> : null}
      {mostrarMenu && escritorio ? (
        <DropdownMenu open={abierto} onOpenChange={alCambiarApertura}>
          <DropdownMenuTrigger asChild>
            {disparador}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={8} data-testid="menuCuenta" className="w-72 p-0">
            {menu}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      {mostrarMenu && !escritorio ? (
        <Sheet
          open={abierto}
          onOpenChange={alCambiarApertura}
        >
          <SheetTrigger asChild>
            {disparador}
          </SheetTrigger>
          <SheetContent
            side="bottom"
            data-testid="menuCuenta"
            aria-describedby={undefined}
            hideClose
            className="mx-auto max-w-md rounded-t-2xl p-0"
            style={{
              paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
              // tailwindcss-animate deja `initial` dentro del transform del keyframe.
              // WebKit no da por terminada esa animación: la hoja no se queda quieta
              // y el ítem acaba fuera del DOM. Sin animación, el toque acierta ya;
              // arrastrar el asa sigue cerrándola con translate.
              animation: 'none',
              transform: arrastre > 0 ? `translateY(${arrastre}px)` : undefined,
            }}
            onOpenAutoFocus={enfocarPrimerItem}
          >
            <div
              aria-hidden="true"
              className="flex h-11 touch-none items-center justify-center"
              {...alArrastrar}
            >
              <span className="h-1 w-10 rounded-full bg-muted-foreground/40" />
            </div>
            <SheetHeader className="sr-only">
              <SheetTitle>{session ? etiqueta : 'No has iniciado sesión'}</SheetTitle>
            </SheetHeader>
            {menu}
          </SheetContent>
        </Sheet>
      ) : null}
      {session ? (
        <PanelNotificaciones
          open={panelNotificaciones}
          onOpenChange={(abiertoPanel) => {
            setPanelNotificaciones(abiertoPanel);
            if (!abiertoPanel) {
              window.dispatchEvent(new CustomEvent('litoral-notificaciones-actualizadas'));
            }
          }}
        />
      ) : null}
    </div>
  );
}
