const DEMO_LOCAL = 'http://localhost:6300/demo';
const INICIO_LOCAL = 'http://localhost:6300/acceso-jugadores';

function urlHttp(valor: string | undefined, fallback: string): string {
  const candidato = (valor || fallback).trim();
  try {
    const url = new URL(candidato);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return fallback;
    return url.toString();
  } catch {
    return fallback;
  }
}

export function urlDemoApp(): string {
  return urlHttp(process.env.DEMO_URL, DEMO_LOCAL);
}

export function urlInicioApp(): string {
  return urlHttp(process.env.APP_INICIO_URL, INICIO_LOCAL);
}
