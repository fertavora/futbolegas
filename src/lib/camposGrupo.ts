import type { CampoGrupo, CampoResumen } from '@/types/Campo';

const COORD = '(-?\\d+(?:\\.\\d+)?)';

export function parseNumeroCoord(valor: unknown): number | null {
  if (typeof valor === 'number' && Number.isFinite(valor)) return valor;
  if (typeof valor === 'string' && valor.trim()) {
    const n = Number(valor.trim().replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export function coordsValidas(lat: number | null, lng: number | null): boolean {
  if (lat == null && lng == null) return true;
  if (lat == null || lng == null) return false;
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export const ERROR_ENLACE_MAPS = 'El enlace de Google Maps no es válido';
export const ERROR_UBICACION_MAPS = 'No encontramos la ubicación en este enlace. En Google Maps, abre el campo, pulsa Compartir y pega aquí el enlace';

const HOSTS_MAPS_CUALQUIER_RUTA = new Set(['maps.app.goo.gl', 'goo.gl', 'maps.google.com']);
const HOSTS_MAPS_RUTA_MAPS = new Set(['google.com', 'www.google.com']);

function rutaGoogleMaps(pathname: string): boolean {
  return pathname === '/maps' || pathname.startsWith('/maps/');
}

/** Solo HTTPS de Google Maps. google.com y www.google.com exigen ruta /maps. */
export function urlMapsPermitida(valor: string): boolean {
  let url: URL;
  try {
    url = new URL(valor.trim());
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  if (url.username || url.password) return false;
  if (url.port && url.port !== '443') return false;
  const host = url.hostname.toLowerCase();
  if (HOSTS_MAPS_CUALQUIER_RUTA.has(host)) return true;
  if (HOSTS_MAPS_RUTA_MAPS.has(host)) return rutaGoogleMaps(url.pathname);
  return false;
}

const ID_LUGAR_MAPS = /0x[0-9a-fA-F]+:0x[0-9a-fA-F]+/;

export function idLugarMaps(url: string): string | null {
  const match = textoMapsDecodificado(url).match(ID_LUGAR_MAPS);
  return match ? match[0] : null;
}

/** El preview de Maps devuelve lng,lat en el primer triple. */
export function coordsDesdePreviewMaps(texto: string): { lat: number; lng: number } | null {
  const match = texto.match(/\[\[(?:-?\d+(?:\.\d+)?),(-?\d+\.\d+),(-?\d+\.\d+)\]/);
  if (!match) return coordsDesdeMapsUrl(texto);
  const lng = Number(match[1]);
  const lat = Number(match[2]);
  if (!coordsValidas(lat, lng) || lat == null || lng == null) return null;
  return { lat, lng };
}

export function urlPreviewLugarMaps(idLugar: string): string | null {
  if (!ID_LUGAR_MAPS.test(idLugar)) return null;
  const pb = `!1m14!1s${idLugar}!3m12!1m3!1d1000!2d0!3d0!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1`;
  return `https://www.google.com/maps/preview/place?authuser=0&hl=en&gl=us&q=${encodeURIComponent(idLugar)}&pb=${encodeURIComponent(pb)}&ucbcb=1`;
}

/** Lee el continue de consent.google.com sin pedir ese host. */
export function continuarDesdeConsentimiento(valor: string): string | null {
  let url: URL;
  try {
    url = new URL(valor.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  if (url.hostname.toLowerCase() !== 'consent.google.com') return null;
  const destino = url.searchParams.get('continue')?.trim();
  return destino || null;
}

export function urlMapsParaPedir(valor: string): string {
  const url = new URL(valor);
  const host = url.hostname.toLowerCase();
  if ((host === 'google.com' || host === 'www.google.com' || host === 'maps.google.com') && !url.searchParams.has('ucbcb')) {
    url.searchParams.set('ucbcb', '1');
  }
  return url.href;
}

function textoMapsDecodificado(url: string): string {
  const texto = url.trim();
  try {
    return decodeURIComponent(texto);
  } catch {
    return texto;
  }
}

/** Extrae lat/lng de un enlace de Google Maps, si el texto las trae. */
export function coordsDesdeMapsUrl(url: string): { lat: number; lng: number } | null {
  const texto = textoMapsDecodificado(url);
  if (!texto) return null;

  const patrones = [
    new RegExp(`@${COORD},${COORD}`),
    new RegExp(`[?&](?:q|query|destination)=${COORD},${COORD}`),
    new RegExp(`!3d${COORD}!4d${COORD}`),
    new RegExp(`!2d${COORD}!3d${COORD}`),
    new RegExp(`[?&]ll=${COORD},${COORD}`),
  ];

  for (const patron of patrones) {
    const match = texto.match(patron);
    if (!match) continue;
    const primero = Number(match[1]);
    const segundo = Number(match[2]);
    if (!Number.isFinite(primero) || !Number.isFinite(segundo)) continue;
    // !2d es longitud y !3d latitud.
    const lat = patron.source.startsWith('!2d') ? segundo : primero;
    const lng = patron.source.startsWith('!2d') ? primero : segundo;
    if (coordsValidas(lat, lng)) return { lat, lng };
  }
  return null;
}

export function destinoComoLlegar(campo: Pick<CampoResumen, 'lat' | 'lng' | 'direccion' | 'google_maps_url' | 'nombre'>): string {
  if (campo.lat != null && campo.lng != null) return `${campo.lat},${campo.lng}`;
  const direccion = campo.direccion?.trim();
  if (direccion) return direccion;
  const maps = campo.google_maps_url?.trim();
  if (maps) return maps;
  return campo.nombre.trim();
}

export function urlComoLlegar(campo: Pick<CampoResumen, 'lat' | 'lng' | 'direccion' | 'google_maps_url' | 'nombre'>): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destinoComoLlegar(campo))}`;
}

export function campoTieneCoords(campo: Pick<CampoResumen, 'lat' | 'lng'>): boolean {
  return campo.lat != null && campo.lng != null && coordsValidas(campo.lat, campo.lng);
}

/**
 * Mapa embebido con coordenadas. Con NEXT_PUBLIC_GOOGLE_MAPS_EMBED_KEY usa la Maps Embed API
 * oficial, que llena la caja. Sin key (CI, entornos sin configurar) cae al embed clásico.
 */
export function urlMapaEmbebido(
  campo: Pick<CampoResumen, 'lat' | 'lng'>,
  apiKey: string | undefined = process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_KEY,
): string | null {
  if (!campoTieneCoords(campo) || campo.lat == null || campo.lng == null) return null;
  const coords = encodeURIComponent(`${campo.lat},${campo.lng}`);
  const key = apiKey?.trim();
  if (key) {
    return `https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(key)}&q=${coords}&zoom=16&language=es`;
  }
  return `https://maps.google.com/maps?q=${coords}&z=16&output=embed`;
}

export function urlMapsBusqueda(campo: Pick<CampoResumen, 'lat' | 'lng' | 'direccion' | 'nombre'>): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destinoComoLlegar({ ...campo, google_maps_url: null }))}`;
}

export type CampoEntrada = {
  nombre: string;
  direccion: string | null;
  lat: number | null;
  lng: number | null;
  google_maps_url: string | null;
  notas: string | null;
};

export function parseCampoEntrada(body: unknown): { ok: true; value: CampoEntrada } | { ok: false; error: string } {
  const fila = body && typeof body === 'object' ? body as Record<string, unknown> : {};
  const nombre = typeof fila.nombre === 'string' ? fila.nombre.trim() : '';
  if (nombre.length < 2) {
    return { ok: false, error: 'El nombre del campo no es válido' };
  }

  const direccion = typeof fila.direccion === 'string' && fila.direccion.trim()
    ? fila.direccion.trim()
    : null;
  const notas = typeof fila.notas === 'string' && fila.notas.trim()
    ? fila.notas.trim()
    : null;
  const googleMapsUrl = typeof fila.google_maps_url === 'string' && fila.google_maps_url.trim()
    ? fila.google_maps_url.trim()
    : null;

  if (googleMapsUrl && !urlMapsPermitida(googleMapsUrl)) {
    return { ok: false, error: ERROR_ENLACE_MAPS };
  }

  let lat = parseNumeroCoord(fila.lat);
  let lng = parseNumeroCoord(fila.lng);
  if ((lat == null) !== (lng == null)) {
    return { ok: false, error: 'Latitud y longitud van juntas' };
  }
  if (lat == null && lng == null && googleMapsUrl) {
    const extraidas = coordsDesdeMapsUrl(googleMapsUrl);
    if (extraidas) {
      lat = extraidas.lat;
      lng = extraidas.lng;
    }
  }
  if (!coordsValidas(lat, lng)) {
    return { ok: false, error: 'Las coordenadas no son válidas' };
  }

  return {
    ok: true,
    value: {
      nombre,
      direccion,
      lat,
      lng,
      google_maps_url: googleMapsUrl,
      notas,
    },
  };
}

export function parseCampoId(valor: unknown): number | null | undefined {
  if (valor === undefined) return undefined;
  if (valor === null || valor === '') return null;
  const id = typeof valor === 'number' ? valor : Number(valor);
  if (!Number.isInteger(id) || id <= 0) return undefined;
  return id;
}

export function campoDeRelacion(valor: unknown): CampoGrupo | null {
  if (!valor) return null;
  if (Array.isArray(valor)) return campoDesdeFila(valor[0] as Record<string, unknown> | undefined);
  if (typeof valor === 'object') return campoDesdeFila(valor as Record<string, unknown>);
  return null;
}

export function campoDesdeFila(fila: Record<string, unknown> | null | undefined): CampoGrupo | null {
  if (!fila) return null;
  const id = Number(fila.id);
  const grupoId = Number(fila.grupo_id);
  if (!Number.isInteger(id) || id <= 0) return null;
  return {
    id,
    grupo_id: Number.isInteger(grupoId) ? grupoId : 0,
    nombre: String(fila.nombre ?? ''),
    direccion: typeof fila.direccion === 'string' ? fila.direccion : null,
    lat: parseNumeroCoord(fila.lat),
    lng: parseNumeroCoord(fila.lng),
    google_maps_url: typeof fila.google_maps_url === 'string' ? fila.google_maps_url : null,
    notas: typeof fila.notas === 'string' ? fila.notas : null,
  };
}
