import { POSICION_LABEL, type Posicion } from '@/lib/playerOptions';

export type ColorAvatar = {
  background: string;
  foreground: string;
};

// Pares medidos por encima de 4.5:1 (AA) con el texto en blanco.
const PALETA: readonly ColorAvatar[] = [
  { background: '#0F4C5C', foreground: '#FFFFFF' },
  { background: '#1D4E89', foreground: '#FFFFFF' },
  { background: '#3D348B', foreground: '#FFFFFF' },
  { background: '#7F1D1D', foreground: '#FFFFFF' },
  { background: '#7A3E09', foreground: '#FFFFFF' },
  { background: '#1B4332', foreground: '#FFFFFF' },
  { background: '#5B2C6F', foreground: '#FFFFFF' },
  { background: '#9A3412', foreground: '#FFFFFF' },
];

const NEUTRO: ColorAvatar = { background: '#334155', foreground: '#FFFFFF' };

export function colorAvatar(id: number | null | undefined): ColorAvatar {
  if (id == null || !Number.isFinite(id)) return NEUTRO;
  const indice = Math.abs(Math.trunc(id)) % PALETA.length;
  return PALETA[indice];
}

function letras(palabra: string): string[] {
  return Array.from(palabra).filter((caracter) => /\p{L}/u.test(caracter));
}

/** 1–2 letras: dos palabras usan la inicial de la primera y de la última. */
export function inicialesDeNombre(nombre: string): string {
  const palabras = nombre
    .trim()
    .split(/\s+/)
    .map((parte) => letras(parte))
    .filter((caracteres) => caracteres.length > 0);

  if (palabras.length === 0) return '';

  const mayuscula = (caracter: string) => caracter.toLocaleUpperCase('es-ES');
  if (palabras.length === 1) {
    return palabras[0].slice(0, 2).map(mayuscula).join('');
  }
  return `${mayuscula(palabras[0][0])}${mayuscula(palabras[palabras.length - 1][0])}`;
}

export function nombreParaCuenta(
  nombreJugador: string | null | undefined,
  email: string | null | undefined,
  esAdmin: boolean,
): string {
  const nombre = nombreJugador?.trim();
  if (nombre) return nombre;
  if (esAdmin) return email?.trim() || 'Administración';
  return '';
}

export function etiquetaCuenta(nombre: string): string {
  return nombre ? `Cuenta de ${nombre}` : 'Cuenta';
}

export function detalleCuenta(
  dorsal: number | null | undefined,
  posicion: Posicion | null | undefined,
): string {
  const partes: string[] = [];
  if (typeof dorsal === 'number' && Number.isFinite(dorsal)) {
    partes.push(String(dorsal));
  }
  if (posicion && Object.prototype.hasOwnProperty.call(POSICION_LABEL, posicion)) {
    partes.push(POSICION_LABEL[posicion]);
  }
  return partes.join(' · ');
}
