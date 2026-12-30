import {
  continuarDesdeConsentimiento,
  coordsDesdeMapsUrl,
  coordsDesdePreviewMaps,
  ERROR_ENLACE_MAPS,
  ERROR_UBICACION_MAPS,
  idLugarMaps,
  urlMapsParaPedir,
  urlMapsPermitida,
  urlPreviewLugarMaps,
  type CampoEntrada,
} from '@/lib/camposGrupo';

export const MAX_SALTOS_MAPS = 5;
export const TIMEOUT_MAPS_MS = 5000;

export type FetchMaps = (
  url: string,
  init: {
    method: 'GET';
    redirect: 'manual';
    signal: AbortSignal;
    headers: Record<string, string>;
  },
) => Promise<Response>;

const CABECERAS_MAPS = {
  Accept: 'text/html',
  'User-Agent': 'Mozilla/5.0 (compatible; Futbolegas/1.0)',
};

function esRedireccion(status: number): boolean {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308;
}

function destinoSalto(actual: string, location: string | null): string | null {
  if (!location?.trim()) return null;
  try {
    return new URL(location.trim(), actual).href;
  } catch {
    return null;
  }
}

function siguientePermitido(actual: string, location: string | null): string | null {
  const bruto = destinoSalto(actual, location);
  if (!bruto) return null;
  const desdeConsent = continuarDesdeConsentimiento(bruto);
  const siguiente = desdeConsent ?? bruto;
  return urlMapsPermitida(siguiente) ? siguiente : null;
}

async function leerTexto(response: Response): Promise<string> {
  try {
    return await response.text();
  } catch {
    return '';
  }
}

async function pedirMaps(
  url: string,
  fetchImpl: FetchMaps,
  signal: AbortSignal,
): Promise<Response> {
  return fetchImpl(urlMapsParaPedir(url), {
    method: 'GET',
    redirect: 'manual',
    signal,
    headers: CABECERAS_MAPS,
  });
}

async function coordsDesdeFicha(
  url: string,
  cuerpo: string,
  fetchImpl: FetchMaps,
  signal: AbortSignal,
): Promise<{ lat: number; lng: number } | null> {
  const enUrl = coordsDesdeMapsUrl(url);
  if (enUrl) return enUrl;

  const idLugar = idLugarMaps(url) ?? idLugarMaps(cuerpo);
  if (!idLugar) return coordsDesdePreviewMaps(cuerpo);

  const preview = urlPreviewLugarMaps(idLugar);
  if (!preview || !urlMapsPermitida(preview)) return null;

  const response = await pedirMaps(preview, fetchImpl, signal);
  const texto = await leerTexto(response);
  if (esRedireccion(response.status)) {
    const siguiente = siguientePermitido(preview, response.headers.get('location'));
    if (!siguiente) return null;
    const otra = await pedirMaps(siguiente, fetchImpl, signal);
    return coordsDesdePreviewMaps(await leerTexto(otra)) ?? coordsDesdeMapsUrl(siguiente);
  }
  return coordsDesdePreviewMaps(texto);
}

/**
 * Sigue redirecciones de un enlace de Google Maps y extrae lat/lng.
 * Cada URL (inicial y cada Location) tiene que pasar la lista blanca
 * antes de pedirla. consent.google.com solo se lee para sacar `continue`;
 * nunca se pide ese host. Nunca se llama a un host fuera de esa lista.
 */
export async function resolverCoordsMapsUrl(
  urlInicial: string,
  fetchImpl: FetchMaps = fetch,
): Promise<{ lat: number; lng: number } | null> {
  const inicio = urlInicial.trim();
  if (!urlMapsPermitida(inicio)) return null;

  const directo = coordsDesdeMapsUrl(inicio);
  if (directo) return directo;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MAPS_MS);
  let actual = inicio;

  try {
    for (let salto = 0; salto <= MAX_SALTOS_MAPS; salto += 1) {
      if (!urlMapsPermitida(actual)) return null;

      const enUrl = coordsDesdeMapsUrl(actual);
      if (enUrl) return enUrl;

      const response = await pedirMaps(actual, fetchImpl, controller.signal);
      const cuerpo = await leerTexto(response);

      if (esRedireccion(response.status)) {
        if (salto === MAX_SALTOS_MAPS) return null;
        const siguiente = siguientePermitido(actual, response.headers.get('location'));
        if (!siguiente) return null;
        actual = siguiente;
        continue;
      }

      return coordsDesdeFicha(actual, cuerpo, fetchImpl, controller.signal);
    }
    return coordsDesdeFicha(actual, '', fetchImpl, controller.signal);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function completarUbicacionCampo(
  entrada: CampoEntrada,
  fetchImpl: FetchMaps = fetch,
): Promise<{ ok: true; value: CampoEntrada } | { ok: false; error: string }> {
  const maps = entrada.google_maps_url?.trim() ?? '';
  if (!maps) {
    return {
      ok: true,
      value: { ...entrada, lat: null, lng: null },
    };
  }
  if (!urlMapsPermitida(maps)) {
    return { ok: false, error: ERROR_ENLACE_MAPS };
  }

  const coords = await resolverCoordsMapsUrl(maps, fetchImpl);
  if (!coords) {
    return { ok: false, error: ERROR_UBICACION_MAPS };
  }

  return {
    ok: true,
    value: {
      ...entrada,
      lat: coords.lat,
      lng: coords.lng,
      google_maps_url: maps,
    },
  };
}
