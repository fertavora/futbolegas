'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import IconoCompartir from '@/components/IconoCompartir';
import {
  casoNotificaciones,
  leerEntornoPush,
  type CasoPush,
  type EntornoPush,
  type PermisoNotificacion,
} from '@/lib/deteccionPush';
import {
  borrarSuscripcion,
  clavePublicaABuffer,
  guardarSuscripcion,
  leerClavePublicaVapid,
  notificacionesActivasEnEsteNavegador,
} from '@/lib/pushCliente';

type CasoVisible = CasoPush | 'comprobando' | 'sin-configurar' | 'error';

function IconoEnTexto() {
  return (
    <span
      data-testid="iconoCompartir"
      className="mx-1 inline-flex size-7 items-center justify-center rounded-md bg-muted align-middle text-foreground"
    >
      <IconoCompartir className="size-4" />
    </span>
  );
}

export default function PanelNotificaciones({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [entorno, setEntorno] = useState<EntornoPush | null>(null);
  const [permiso, setPermiso] = useState<PermisoNotificacion>('unsupported');
  const [suscrito, setSuscrito] = useState(false);
  const [clave, setClave] = useState<string | null | undefined>(undefined);
  const [errorClave, setErrorClave] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [enviandoPrueba, setEnviandoPrueba] = useState(false);
  const [notaPrueba, setNotaPrueba] = useState(false);
  const [errorPrueba, setErrorPrueba] = useState<string | null>(null);
  const [avisoComentarios, setAvisoComentarios] = useState(true);
  const [guardandoAviso, setGuardandoAviso] = useState(false);

  useEffect(() => {
    if (!open) return;
    let activo = true;
    setClave(undefined);
    setErrorClave(false);
    void (async () => {
      try {
        const actual = leerEntornoPush();
        const yaSuscrito = await notificacionesActivasEnEsteNavegador();
        if (!activo) return;
        setEntorno(actual);
        setPermiso(actual.permiso);
        setSuscrito(yaSuscrito);
        try {
          const avisos = await fetch('/api/perfil/avisos', { cache: 'no-store' });
          const avisosJson = avisos.ok
            ? await avisos.json() as { data?: { aviso_comentarios?: boolean } }
            : null;
          if (activo) setAvisoComentarios(avisosJson?.data?.aviso_comentarios !== false);
        } catch {
          if (activo) setAvisoComentarios(true);
        }
      } catch {
        if (!activo) return;
        setEntorno({
          userAgent: '',
          platform: '',
          maxTouchPoints: 0,
          standalone: false,
          pushSoportado: false,
          permiso: 'unsupported',
        });
      }
    })();
    return () => {
      activo = false;
    };
  }, [open]);

  const casoBase: CasoPush | 'comprobando' = entorno
    ? casoNotificaciones({ ...entorno, permiso }, suscrito)
    : 'comprobando';

  useEffect(() => {
    if (!open || casoBase !== 'activar' || clave !== undefined || errorClave) return;
    let activo = true;
    void leerClavePublicaVapid()
      .then((publica) => {
        if (activo) setClave(publica);
      })
      .catch(() => {
        if (activo) setErrorClave(true);
      });
    return () => {
      activo = false;
    };
  }, [open, casoBase, clave, errorClave]);

  const caso: CasoVisible = casoBase === 'activar' && errorClave
    ? 'error'
    : casoBase === 'activar' && clave === undefined
      ? 'comprobando'
      : casoBase === 'activar' && clave === null
        ? 'sin-configurar'
        : casoBase;

  const activar = () => {
    if (!clave || ocupado || typeof Notification === 'undefined') return;
    const peticion = Notification.requestPermission();
    void terminarActivacion(peticion, clave);
  };

  const terminarActivacion = async (peticion: Promise<NotificationPermission>, clavePublica: string) => {
    setOcupado(true);
    try {
      const resultado = await peticion;
      console.info(`[push] permiso=${resultado}`);
      setPermiso(resultado);
      if (resultado !== 'granted') {
        setSuscrito(false);
        return;
      }
      const registro = await navigator.serviceWorker.register('/sw.js');
      const sub = await registro.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: clavePublicaABuffer(clavePublica) as BufferSource,
      });
      console.info('[push] suscripción del navegador creada');
      await guardarSuscripcion(sub);
      setSuscrito(true);
      toast.success('Notificaciones activadas');
    } catch {
      toast.error('No se pudieron activar las notificaciones');
    } finally {
      setOcupado(false);
    }
  };

  const enviarPrueba = async () => {
    setEnviandoPrueba(true);
    setNotaPrueba(false);
    setErrorPrueba(null);
    try {
      const response = await fetch('/api/push/test', { method: 'POST' });
      const payload = await response.json().catch(() => ({})) as { error?: string };
      console.info(`[push] POST prueba status=${response.status}`);
      if (response.status === 429) {
        setErrorPrueba(payload.error ?? 'Espera 30 segundos antes de enviar otra prueba');
        return;
      }
      if (!response.ok) {
        setErrorPrueba(payload.error ?? 'No se ha podido enviar la prueba');
        return;
      }
      setNotaPrueba(true);
    } catch {
      setErrorPrueba('No se ha podido enviar la prueba');
    } finally {
      setEnviandoPrueba(false);
    }
  };

  const desactivar = async () => {
    setOcupado(true);
    try {
      const registro = await navigator.serviceWorker.getRegistration('/');
      const sub = await registro?.pushManager.getSubscription();
      const endpoint = sub?.endpoint;
      await sub?.unsubscribe();
      if (endpoint) await borrarSuscripcion(endpoint);
      setSuscrito(false);
      setPermiso('granted');
      toast.success('Notificaciones desactivadas');
    } catch {
      toast.error('No se pudieron desactivar las notificaciones');
    } finally {
      setOcupado(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        data-testid="panelNotificaciones"
        data-caso={caso}
        className="mx-auto max-h-[85vh] max-w-md overflow-y-auto rounded-t-2xl"
        style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}
      >
        <SheetHeader className="text-left">
          <SheetTitle data-testid="tituloPanelNotificaciones">Notificaciones</SheetTitle>
          <SheetDescription data-testid="textoPanelNotificaciones">
            {textoDelCaso(caso)}
          </SheetDescription>
        </SheetHeader>
        {caso === 'ios-instalar' ? <InstruccionesIos /> : null}
        {caso === 'navegador-integrado' ? (
          <p data-testid="instruccionesNavegadorIntegrado" className="text-sm text-foreground">
            Has abierto la página dentro de otra aplicación, por ejemplo WhatsApp o Instagram. Ábrela en Safari o en Chrome para poder activar las notificaciones.
          </p>
        ) : null}
        {caso === 'permiso-denegado' ? (
          <p data-testid="instruccionesPermisoDenegado" className="text-sm text-foreground">
            Has bloqueado las notificaciones. Para volver a activarlas, permite las de Futbolegas en los ajustes del navegador o del sistema. Desde aquí no se puede volver a pedir el permiso.
          </p>
        ) : null}
        {caso === 'sin-configurar' || caso === 'error' ? (
          <p data-testid="notificacionesSinConfigurar" className="text-sm text-foreground">
            {caso === 'error'
              ? 'No se han podido comprobar las notificaciones. Inténtalo de nuevo.'
              : 'Las notificaciones no están disponibles en este momento.'}
          </p>
        ) : null}
        {caso === 'activar' ? (
          <Button
            data-testid="buttonActivarNotificaciones"
            type="button"
            className="mt-4 min-h-12 w-full"
            disabled={ocupado}
            onClick={activar}
          >
            Activar
          </Button>
        ) : null}
        <label className="mt-4 flex items-start gap-2 text-sm text-foreground">
          <input
            data-testid="avisoComentariosToggle"
            type="checkbox"
            className="mt-1"
            checked={avisoComentarios}
            disabled={guardandoAviso}
            onChange={(evento) => {
              const activo = evento.target.checked;
              setAvisoComentarios(activo);
              setGuardandoAviso(true);
              void fetch('/api/perfil/avisos', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ aviso_comentarios: activo }),
              }).then((response) => {
                if (!response.ok) {
                  setAvisoComentarios(!activo);
                  toast.error('No se pudo guardar el aviso de comentarios');
                }
              }).finally(() => setGuardandoAviso(false));
            }}
          />
          <span>Avisarme cuando haya comentarios nuevos en un partido</span>
        </label>
        {caso === 'activado' ? (
          <div className="mt-4 flex flex-col gap-2">
            <Button
              data-testid="buttonDesactivarNotificaciones"
              type="button"
              variant="outline"
              className="min-h-12 w-full"
              disabled={ocupado || enviandoPrueba}
              onClick={() => void desactivar()}
            >
              Desactivar
            </Button>
            <Button
              data-testid="buttonNotificacionPrueba"
              type="button"
              variant="secondary"
              className="min-h-12 w-full"
              disabled={enviandoPrueba || ocupado}
              onClick={() => void enviarPrueba()}
            >
              {enviandoPrueba ? 'Enviando…' : 'Enviar notificación de prueba'}
            </Button>
            {notaPrueba ? (
              <p data-testid="notaNotificacionPrueba" className="text-sm text-muted-foreground">
                ¿No te ha llegado? Revisa que las notificaciones de tu navegador estén permitidas en los ajustes del móvil o del ordenador.
              </p>
            ) : null}
            {errorPrueba ? (
              <p data-testid="errorNotificacionPrueba" role="alert" className="text-sm text-destructive">
                {errorPrueba}
              </p>
            ) : null}
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function textoDelCaso(caso: CasoVisible): string {
  switch (caso) {
    case 'activado':
      return 'Las notificaciones están activadas en este dispositivo.';
    case 'activar':
    case 'comprobando':
      return 'Te avisamos cuando haya un partido nuevo, cambie la hora o un jugador se dé de baja.';
    case 'ios-instalar':
      return 'En el iPhone y el iPad las notificaciones solo funcionan si añades Futbolegas a la pantalla de inicio y la abres desde el icono.';
    case 'navegador-integrado':
      return 'Este navegador no puede recibir notificaciones.';
    case 'permiso-denegado':
      return 'El permiso de notificaciones está denegado.';
    case 'sin-configurar':
    case 'error':
      return 'No se pueden activar las notificaciones ahora mismo.';
    default:
      return 'Este navegador no permite notificaciones.';
  }
}

function InstruccionesIos() {
  return (
    <div className="space-y-4 text-sm text-foreground">
      <div data-testid="instruccionesIosSafari" className="space-y-2">
        <p className="font-medium">En Safari</p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Pulsa el botón Compartir <IconoEnTexto />.</li>
          <li>Elige «Añadir a pantalla de inicio».</li>
          <li>Abre Futbolegas desde el icono.</li>
          <li>Vuelve a Notificaciones y pulsa Activar.</li>
        </ol>
      </div>
      <div data-testid="instruccionesIosOtros" className="space-y-2">
        <p className="font-medium">En Chrome y otros navegadores de iOS</p>
        <p>Desde iOS 16.4 también puedes añadir la página desde Chrome u otro navegador, no solo desde Safari.</p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Pulsa el botón Compartir <IconoEnTexto />.</li>
          <li>Elige «Añadir a pantalla de inicio».</li>
          <li>Abre la app desde el icono y pulsa Activar.</li>
        </ol>
      </div>
    </div>
  );
}
