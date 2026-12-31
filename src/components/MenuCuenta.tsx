'use client';

import { Suspense, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Bell, BookOpen, LogOut, Shield, ShieldCheck, UserRound } from 'lucide-react';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { buttonVariants } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import AvatarCuenta from '@/components/AvatarCuenta';
import ConfirmacionCerrarSesion from '@/components/ConfirmacionCerrarSesion';
import SelectorTema from '@/components/SelectorTema';
import { useSesionCuenta } from '@/components/SesionCuenta';
import { useGrupoOpcional } from '@/components/GrupoContexto';
import { hrefGrupo } from '@/lib/grupo';
import { detalleCuenta, nombreParaCuenta } from '@/lib/avatarCuenta';
import { hrefEntrar } from '@/lib/destinoLogin';
import { notificacionesActivasEnEsteNavegador } from '@/lib/pushCliente';
import { cn } from '@/lib/utils';

type Presentacion = 'hoja' | 'menu';

type MenuCuentaProps = {
  presentacion: Presentacion;
  onNavigate: () => void;
  onAbrirNotificaciones: () => void;
};

const filaClassName = 'flex min-h-[48px] w-full items-center gap-3 px-4 text-left text-sm font-medium outline-none hover:bg-accent focus-visible:bg-accent';

function FilaCuenta({
  presentacion,
  href,
  testId,
  onSelect,
  destructive,
  autoFocusItem,
  children,
}: {
  presentacion: Presentacion;
  href?: string;
  testId: string;
  onSelect?: () => void;
  destructive?: boolean;
  autoFocusItem?: boolean;
  children: ReactNode;
}) {
  const className = cn(filaClassName, destructive ? 'text-destructive' : 'text-foreground');
  const marca = autoFocusItem ? '' : undefined;

  if (presentacion === 'menu') {
    if (href) {
      return (
        <DropdownMenuItem asChild className="rounded-none p-0">
          <Link
            href={href}
            data-testid={testId}
            data-autofocus-item={marca}
            className={className}
            onClick={onSelect}
          >
            {children}
          </Link>
        </DropdownMenuItem>
      );
    }
    return (
      <DropdownMenuItem
        className={cn(className, 'cursor-pointer rounded-none')}
        data-testid={testId}
        data-autofocus-item={marca}
        onSelect={(event) => {
          event.preventDefault();
          onSelect?.();
        }}
      >
        {children}
      </DropdownMenuItem>
    );
  }

  if (href) {
    return (
      <Link
        href={href}
        data-testid={testId}
        data-autofocus-item={marca}
        className={className}
        onClick={onSelect}
      >
        {children}
      </Link>
    );
  }

  return (
    <button
      type="button"
      data-testid={testId}
      data-autofocus-item={marca}
      className={className}
      onClick={onSelect}
    >
      {children}
    </button>
  );
}

function BotonEntrarMenu({ presentacion, onNavigate }: { presentacion: Presentacion; onNavigate: () => void }) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const href = hrefEntrar(pathname, search);
  const enlace = (
    <Link
      href={href}
      data-testid="botonEntrarMenu"
      data-autofocus-item=""
      className={cn(buttonVariants(), 'h-11 w-full')}
      onClick={onNavigate}
    >
      Entrar
    </Link>
  );

  if (presentacion === 'menu') {
    return (
      <DropdownMenuItem asChild className="rounded-none p-0 focus:bg-primary focus:text-primary-foreground">
        {enlace}
      </DropdownMenuItem>
    );
  }

  return enlace;
}

function MenuSinSesion({ presentacion, onNavigate }: { presentacion: Presentacion; onNavigate: () => void }) {
  return (
    <div className="flex flex-col pb-2">
      <div data-testid="cabeceraCuenta" className="flex flex-col gap-3 px-4 pb-3 pt-1">
        <p data-testid="textoSinSesion" className="font-semibold text-foreground">No has iniciado sesión</p>
        <Suspense fallback={<span className="inline-flex h-11 w-full" aria-hidden="true" />}>
          <BotonEntrarMenu presentacion={presentacion} onNavigate={onNavigate} />
        </Suspense>
      </div>
      <FilaCuenta
        presentacion={presentacion}
        href="/reglas"
        testId="menuReglas"
        onSelect={onNavigate}
      >
        <BookOpen className="size-5 text-muted-foreground" />
        Reglas
      </FilaCuenta>
      <SelectorTema />
    </div>
  );
}

function MenuConSesion({ presentacion, onNavigate, onAbrirNotificaciones }: MenuCuentaProps) {
  const { session, isAdmin, isPlayer, isSuperAdmin, perfil, cerrarSesion, refrescarPerfil } = useSesionCuenta();
  const grupoCtx = useGrupoOpcional();
  const slug = grupoCtx?.grupo?.slug ?? null;
  const adminGrupo = Boolean(grupoCtx?.adminGrupo);
  const hrefPerfil = slug ? hrefGrupo(slug, '/mi-perfil') : '/mi-perfil';
  const hrefAdmin = slug ? hrefGrupo(slug, '/administracion') : '/administracion';
  const [confirmando, setConfirmando] = useState(false);
  const [saliendo, setSaliendo] = useState(false);
  const [notificaciones, setNotificaciones] = useState<'Activadas' | 'Desactivadas'>('Desactivadas');

  useEffect(() => {
    // El contenido se monta al abrir el menú. Forzar ignora el throttle de
    // primer plano para que Administración aparezca o desaparezca al momento.
    void refrescarPerfil({ forzar: true });
  }, [refrescarPerfil]);

  useEffect(() => {
    let activo = true;
    void notificacionesActivasEnEsteNavegador().then((activas) => {
      if (activo) setNotificaciones(activas ? 'Activadas' : 'Desactivadas');
    });
    return () => {
      activo = false;
    };
  }, []);

  const nombre = nombreParaCuenta(isPlayer ? perfil?.nombre : null, session?.user.email, isAdmin);
  const detalle = isPlayer ? detalleCuenta(perfil?.dorsal, perfil?.posicion_principal) : '';
  const titulo = nombre || 'Cuenta';

  const confirmarSalida = async () => {
    setSaliendo(true);
    const ok = await cerrarSesion();
    if (!ok) setSaliendo(false);
  };

  return (
    <div className="flex flex-col pb-2">
      <div data-testid="cabeceraCuenta" className="flex items-center gap-3 px-4 pb-3 pt-1">
        <AvatarCuenta
          nombre={nombre}
          jugadorId={isPlayer ? perfil?.id : null}
          avatarImage={isPlayer ? perfil?.avatar_image : null}
        />
        <div className="min-w-0">
          <p data-testid="cabeceraCuentaNombre" className="truncate font-semibold text-foreground">{titulo}</p>
          {detalle ? (
            <p data-testid="cabeceraCuentaDetalle" className="truncate text-sm text-muted-foreground">{detalle}</p>
          ) : null}
        </div>
      </div>
      <FilaCuenta
        presentacion={presentacion}
        href="/reglas"
        testId="menuReglas"
        autoFocusItem
        onSelect={onNavigate}
      >
        <BookOpen className="size-5 text-muted-foreground" />
        Reglas
      </FilaCuenta>
      {isPlayer && (
        <FilaCuenta
          presentacion={presentacion}
          href={hrefPerfil}
          testId="menuMiPerfil"
          onSelect={onNavigate}
        >
          <UserRound className="size-5 text-muted-foreground" />
          Mi perfil
        </FilaCuenta>
      )}
      {adminGrupo && (
        <FilaCuenta
          presentacion={presentacion}
          href={hrefAdmin}
          testId="menuAdministracion"
          onSelect={onNavigate}
        >
          <ShieldCheck className="size-5 text-muted-foreground" />
          Administración
        </FilaCuenta>
      )}
      <FilaCuenta
        presentacion={presentacion}
        testId="menuNotificaciones"
        onSelect={onAbrirNotificaciones}
      >
        <Bell className="size-5 shrink-0 text-muted-foreground" />
        <span className="flex-1">Notificaciones</span>
        <span data-testid="estadoNotificaciones" className="shrink-0 text-xs font-normal text-muted-foreground">
          {notificaciones}
        </span>
      </FilaCuenta>
      <SelectorTema />
      <Separator className="my-1" />
      {(isSuperAdmin || grupoCtx?.superadmin) && (
        <FilaCuenta
          presentacion={presentacion}
          href="/superadmin"
          testId="menuSuperadmin"
          onSelect={onNavigate}
        >
          <Shield className="size-5 text-muted-foreground" />
          Panel superadmin
        </FilaCuenta>
      )}
      {confirmando ? (
        <ConfirmacionCerrarSesion
          pendiente={saliendo}
          onCancelar={() => setConfirmando(false)}
          onConfirmar={() => void confirmarSalida()}
        />
      ) : (
        <FilaCuenta
          presentacion={presentacion}
          testId="menuCerrarSesion"
          destructive
          onSelect={() => setConfirmando(true)}
        >
          <LogOut className="size-5" />
          Cerrar sesión
        </FilaCuenta>
      )}
    </div>
  );
}

export default function MenuCuenta(props: MenuCuentaProps) {
  const { session } = useSesionCuenta();
  if (!session) return <MenuSinSesion presentacion={props.presentacion} onNavigate={props.onNavigate} />;
  return <MenuConSesion {...props} />;
}
