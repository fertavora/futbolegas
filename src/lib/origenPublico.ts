/**
 * Origen que debe llevar un `Location` absoluto.
 *
 * En el contenedor de QA (`output: 'standalone'` detrás de Caddy),
 * `request.url` usa el host interno (`0.0.0.0:6300`). WebKit rechaza ese
 * puerto al seguir la redirección del callback. Caddy manda el dominio
 * público en `x-forwarded-host` y `x-forwarded-proto`.
 */

const ETIQUETA = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const NOMBRE = `(?:${ETIQUETA}(?:\\.${ETIQUETA})*)`;
const OCTETO = '(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9])';
const IPV4 = `(?:${OCTETO}(?:\\.${OCTETO}){3})`;
const IPV6 = '\\[[0-9a-f:.]+\\]';
const HOST_SEGURO = new RegExp(`^(?:${NOMBRE}|${IPV4}|${IPV6})(?::([1-9][0-9]{0,4}))?$`, 'i');

function primerValor(cabecera: string | null): string | null {
  if (!cabecera) return null;
  const primero = cabecera.split(',')[0]?.trim() ?? '';
  return primero.length > 0 ? primero : null;
}

function protocoloDe(requestUrl: URL, cabecera: string | null): string {
  const declarado = primerValor(cabecera)?.toLowerCase();
  if (declarado === 'http' || declarado === 'https') return declarado;
  return requestUrl.protocol.replace(/:$/, '');
}

function origenDe(proto: string, host: string): string | null {
  if (proto !== 'http' && proto !== 'https') return null;
  const coincidencia = HOST_SEGURO.exec(host);
  if (!coincidencia) return null;
  const puerto = coincidencia[1];
  if (puerto !== undefined && Number(puerto) > 65535) return null;

  let construida: URL;
  try {
    construida = new URL(`${proto}://${host}`);
  } catch {
    return null;
  }
  if (construida.username || construida.password) return null;
  if (construida.pathname !== '/' || construida.search || construida.hash) return null;
  if (construida.origin === 'null') return null;
  return construida.origin;
}

export function origenPublico(request: Request): string {
  const url = new URL(request.url);
  const reenviado = primerValor(request.headers.get('x-forwarded-host'));
  const host = reenviado ?? primerValor(request.headers.get('host'));
  if (!host) return url.origin;

  return origenDe(protocoloDe(url, request.headers.get('x-forwarded-proto')), host) ?? url.origin;
}
