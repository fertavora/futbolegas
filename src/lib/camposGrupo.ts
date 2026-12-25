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

/** Extrae lat/lng de un enlace de Google Maps, si el texto las trae. */
export function coordsDesdeMapsUrl(url: string): { lat: number; lng: number } | null {
  const texto = url.trim();
  if (!texto) return null;

  const patrones = [
    new RegExp(`@${COORD},${COORD}`),
    new RegExp(`[?&](?:q|query|destination)=${COORD},${COORD}`),
    new RegExp(`!3d${COORD}!4d${COORD}`),
    new RegExp(`!2d${COORD}!3d${COORD}`),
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

/** Embed clásico de Google Maps: no pide API key. */
export function urlMapaEmbebido(campo: Pick<CampoResumen, 'lat' | 'lng' | 'direccion' | 'google_maps_url' | 'nombre'>): string {
  return `https://maps.google.com/maps?q=${encodeURIComponent(destinoComoLlegar(campo))}&z=16&output=embed`;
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

  if (googleMapsUrl && !/^https?:\/\//i.test(googleMapsUrl)) {
    return { ok: false, error: 'El enlace de Google Maps no es válido' };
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
