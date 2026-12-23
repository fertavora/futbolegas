export const COLOR_EQUIPO_NEUTRO = '#6b7280';

const HEX = /^#[0-9A-Fa-f]{6}$/;

export function esColorHex(valor: unknown): valor is string {
  return typeof valor === 'string' && HEX.test(valor);
}

export function colorEquipo(valor: unknown): string {
  return esColorHex(valor) ? valor.toLowerCase() : COLOR_EQUIPO_NEUTRO;
}

function canal(valor: number): number {
  const s = valor / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** Negro o blanco, el que contraste más sobre el fondo. */
export function colorTextoSobre(fondo: string): '#111111' | '#ffffff' {
  const hex = colorEquipo(fondo);
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  const luminancia = 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
  const sobreNegro = (luminancia + 0.05) / 0.05;
  const sobreBlanco = 1.05 / (luminancia + 0.05);
  return sobreNegro >= sobreBlanco ? '#111111' : '#ffffff';
}

const CONTRASTE_AA = 4.5;

function rgbDe(hex: string): [number, number, number] {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

function luminancia(hex: string): number {
  const [r, g, b] = rgbDe(hex);
  return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
}

/** Contraste WCAG del color sobre blanco. */
export function contrasteSobreBlanco(valor: unknown): number {
  return 1.05 / (luminancia(colorEquipo(valor)) + 0.05);
}

function mezclarConNegro(hex: string, negro: number): string {
  const queda = 1 - negro;
  const [r, g, b] = rgbDe(hex);
  const canalHex = (n: number) => Math.round(Math.min(255, Math.max(0, n * queda))).toString(16).padStart(2, '0');
  return `#${canalHex(r)}${canalHex(g)}${canalHex(b)}`;
}

/** Oscurece un hex mezclándolo con negro. 0.35 deja el 65 % del color. */
export function oscurecerColor(valor: unknown, negro = 0.35): string {
  const parte = Number.isFinite(negro) ? Math.min(1, Math.max(0, negro)) : 0.35;
  return mezclarConNegro(colorEquipo(valor), parte);
}

/** El blanco no se oscurece: su contorno es un gris que se ve en claro y en oscuro. */
export const BORDE_CAMISETA_BLANCO = '#9CA3AF';

/** El negro y los colores muy oscuros llevan un borde claro para no perderse en modo oscuro. */
export const BORDE_CAMISETA_OSCURO = '#D4D4D8';

export function bordeCamiseta(valor: unknown): string {
  const relleno = colorEquipo(valor);
  const luz = luminancia(relleno);
  if (relleno === '#ffffff' || luz >= 0.8) return BORDE_CAMISETA_BLANCO;
  if (luz <= 0.08) return BORDE_CAMISETA_OSCURO;
  return oscurecerColor(relleno, 0.35);
}

/**
 * Oscurece el hex mezclándolo con negro lo mínimo para llegar a 4,5:1 sobre blanco.
 * Si ya cumple, lo devuelve igual. No se guarda en la base.
 */
export function colorTexto(valor: unknown): string {
  const hex = colorEquipo(valor);
  if (contrasteSobreBlanco(hex) >= CONTRASTE_AA) return hex;
  let bajo = 0;
  let alto = 1;
  let mejor = '#000000';
  for (let paso = 0; paso < 32; paso += 1) {
    const medio = (bajo + alto) / 2;
    const mezcla = mezclarConNegro(hex, medio);
    if (contrasteSobreBlanco(mezcla) >= CONTRASTE_AA) {
      mejor = mezcla;
      alto = medio;
    } else {
      bajo = medio;
    }
  }
  return mejor;
}

/** Fondo de cabecera: 10 % del color del equipo sobre blanco. */
export function fondoSuaveEquipo(valor: unknown): string {
  return `color-mix(in srgb, ${colorEquipo(valor)} 10%, white)`;
}

export function rutaCamiseta(valor: unknown): string | null {
  if (typeof valor !== 'string') return null;
  const ruta = valor.trim();
  if (!/^\/[A-Za-z0-9._-]+$/.test(ruta)) return null;
  return ruta;
}

export type EquipoConColor = { id: number; nombre: string; color: string; camiseta?: string | null };

export function ordenarEquiposPorId<T extends { id: number }>(equipos: readonly T[]): T[] {
  return [...equipos].sort((a, b) => a.id - b.id);
}
