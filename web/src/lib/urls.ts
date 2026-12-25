const APP_LOCAL = 'http://localhost:6300';
const DEMO_LOCAL = 'http://localhost:6300/demo';

function urlHttp(valor: string | undefined, fallback: string): string {
  const candidato = (valor || fallback).trim();
  try {
    const url = new URL(candidato);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return fallback;
    return url.toString().replace(/\/$/, '');
  } catch {
    return fallback;
  }
}

export function urlApp(): string {
  return urlHttp(
    process.env.NEXT_PUBLIC_APP_URL || process.env.APP_INICIO_URL,
    APP_LOCAL,
  );
}

export function urlDemoApp(): string {
  return urlHttp(
    process.env.NEXT_PUBLIC_DEMO_URL || process.env.DEMO_URL,
    DEMO_LOCAL,
  );
}

export function urlInicioApp(): string {
  return urlApp();
}
