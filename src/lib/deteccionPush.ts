export type PermisoNotificacion = NotificationPermission | 'unsupported';

export type CasoPush =
  | 'activado'
  | 'activar'
  | 'ios-instalar'
  | 'navegador-integrado'
  | 'permiso-denegado'
  | 'no-soportado';

export type EntornoPush = {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  standalone: boolean;
  pushSoportado: boolean;
  permiso: PermisoNotificacion;
};

const NAVEGADOR_INTEGRADO = /WhatsApp|Instagram|FBAN|FBAV|FB_IAB|FBIOS|FB4A|TikTok|Musical_ly|Line\/|Snapchat|MicroMessenger/i;
const NAVEGADOR_IOS = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA\/|OPT\/|YaBrowser/i;

export const CLAVE_AVISO_NOTIFICACIONES = 'litoral.avisoNotificaciones.cerrado';

export function esIOS(entorno: Pick<EntornoPush, 'userAgent' | 'platform' | 'maxTouchPoints'>): boolean {
  if (/iPad|iPhone|iPod/i.test(entorno.userAgent)) return true;
  return entorno.platform === 'MacIntel' && entorno.maxTouchPoints > 1;
}

export function esNavegadorIntegrado(entorno: Pick<EntornoPush, 'userAgent' | 'platform' | 'maxTouchPoints'>): boolean {
  if (NAVEGADOR_INTEGRADO.test(entorno.userAgent)) return true;
  if (!esIOS(entorno)) return false;
  const safari = /Safari/i.test(entorno.userAgent) && !/CriOS|FxiOS|EdgiOS/i.test(entorno.userAgent);
  return !(safari || NAVEGADOR_IOS.test(entorno.userAgent));
}

export function casoNotificaciones(entorno: EntornoPush, suscrito: boolean): CasoPush {
  if (esNavegadorIntegrado(entorno)) return 'navegador-integrado';
  if (esIOS(entorno) && !entorno.standalone) return 'ios-instalar';
  if (!entorno.pushSoportado) return 'no-soportado';
  if (entorno.permiso === 'denied') return 'permiso-denegado';
  if (suscrito && entorno.permiso === 'granted') return 'activado';
  return 'activar';
}

export function leerEntornoPush(): EntornoPush {
  const navegador = navigator as Navigator & { standalone?: boolean };
  const standalone = window.matchMedia('(display-mode: standalone)').matches
    || window.matchMedia('(display-mode: fullscreen)').matches
    || navegador.standalone === true;
  const pushSoportado = 'serviceWorker' in navigator
    && 'PushManager' in window
    && 'Notification' in window;
  let permiso: PermisoNotificacion = 'unsupported';
  if ('Notification' in window) permiso = Notification.permission;
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    standalone,
    pushSoportado,
    permiso,
  };
}

export function debeMostrarAvisoNotificaciones(input: {
  esJugador: boolean;
  tieneAlgunPartido: boolean;
  cerrado: boolean;
  caso: CasoPush;
}): boolean {
  if (!input.esJugador || !input.tieneAlgunPartido || input.cerrado) return false;
  return input.caso === 'activar' || input.caso === 'ios-instalar';
}
