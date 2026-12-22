/* Service worker de Web Push. Fichero estático, sin secretos ni claves.
   Al cambiar este archivo, sube SW_VERSION para que el navegador lo distinga
   del que tenga en caché. install llama a skipWaiting y activate a clients.claim. */
const SW_VERSION = '4';

/* Chrome en Android pinta el badge de la barra de estado solo con el canal
   alfa. El icono a color es opaco y sale como un cuadrado. El badge es la
   silueta blanca del escudo, sobre transparente. */
const ICONO_DEFECTO = '/icons/icon-192.png';
const BADGE_DEFECTO = '/icons/badge-96.png';

self.addEventListener('install', (event) => {
  console.info('[push] service worker instalado', SW_VERSION);
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

function rutaDelPayload(data) {
  const url = data && typeof data.url === 'string' ? data.url : '';
  if (url.startsWith('/') && !url.startsWith('//')) return url;
  return '/proximoPartido';
}

function urlDestino(data) {
  const ruta = rutaDelPayload(data);
  const base = (self.registration && self.registration.scope) || self.location.origin;
  return new URL(ruta, base).href;
}

function recursoDelPayload(valor, defecto) {
  if (typeof valor !== 'string') return defecto;
  const ruta = valor.trim();
  if (ruta.startsWith('/') && !ruta.startsWith('//')) return ruta;
  if (ruta.startsWith('https://')) return ruta;
  return defecto;
}

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === 'string' && data.title.trim() ? data.title.trim() : 'Litoral Beach';
  const body = typeof data.body === 'string' ? data.body : '';
  const url = rutaDelPayload(data);
  console.info('[push] push recibido', { title, url });
  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: recursoDelPayload(data.icon, ICONO_DEFECTO),
    badge: recursoDelPayload(data.badge, BADGE_DEFECTO),
    data: { url },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const destino = urlDestino(event.notification.data);
  console.info('[push] notificationclick', destino);
  event.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const mismoOrigen = ventanas.filter((ventana) => {
      try {
        return new URL(ventana.url).origin === new URL(destino).origin;
      } catch {
        return false;
      }
    });
    const elegida = mismoOrigen.find((ventana) => ventana.focused) || mismoOrigen[0];
    if (elegida) {
      // La PWA restaurada desde memoria no recarga sola. El foco a veces
      // tampoco dispara `focus` si la ventana ya estaba delante.
      elegida.postMessage({ type: 'litoral-refrescar-perfil' });
      let cliente = elegida;
      if ('focus' in cliente) {
        cliente = (await cliente.focus()) || elegida;
      }
      if (cliente && 'navigate' in cliente) {
        await cliente.navigate(destino);
      }
      return;
    }
    if (self.clients.openWindow) {
      await self.clients.openWindow(destino);
    }
  })());
});
