import { slugGrupoValido } from '@/lib/grupo';
import { slugCandidatoDesdeNombre } from '@/lib/onboarding';
import { esColorHex } from '@/lib/colorEquipo';
import { PUNTOS_POR_DEFECTO, parseSistemaPuntos, type SistemaPuntos } from '@/lib/sistemaPuntos';

export const PRESETS_CUPO = [
  { id: '5', etiqueta: 'Fútbol 5', cupo: 10 },
  { id: '7', etiqueta: 'Fútbol 7', cupo: 14 },
  { id: '8', etiqueta: 'Fútbol 8', cupo: 16 },
  { id: '11', etiqueta: 'Fútbol 11', cupo: 22 },
] as const;

export const PARES_CAMISETAS = [
  {
    id: 'negro-blanco',
    etiqueta: 'Negro / Blanco',
    camisetas: [
      { nombre: 'Negro', color: '#18181B' },
      { nombre: 'Blanco', color: '#FFFFFF' },
    ],
  },
  {
    id: 'blanco-naranja',
    etiqueta: 'Blanco / Naranja',
    camisetas: [
      { nombre: 'Blanco', color: '#FFFFFF' },
      { nombre: 'Naranja', color: '#F97316' },
    ],
  },
  {
    id: 'amarillo-rosa',
    etiqueta: 'Amarillo / Rosa',
    camisetas: [
      { nombre: 'Amarillo', color: '#B2CF01' },
      { nombre: 'Rosa', color: '#CC379B' },
    ],
  },
  {
    id: 'azul-rojo',
    etiqueta: 'Azul / Rojo',
    camisetas: [
      { nombre: 'Azul', color: '#2563EB' },
      { nombre: 'Rojo', color: '#DC2626' },
    ],
  },
] as const;

export const DIAS_SEMANA = [
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
  'domingo',
] as const;

export function cupoTitularesValido(valor: unknown): valor is number {
  return typeof valor === 'number' && Number.isInteger(valor) && valor >= 4 && valor <= 22 && valor % 2 === 0;
}

export function parseCupoTitulares(valor: unknown): number | null {
  const n = typeof valor === 'number' ? valor : typeof valor === 'string' ? Number(valor) : NaN;
  return cupoTitularesValido(n) ? n : null;
}

export function slugUnico(base: string, ocupados: readonly string[]): string {
  const raiz = slugGrupoValido(base) ? base : slugCandidatoDesdeNombre(base);
  if (!ocupados.includes(raiz)) return raiz;
  for (let i = 2; i < 1000; i += 1) {
    const candidato = `${raiz.slice(0, 60)}-${i}`;
    if (slugGrupoValido(candidato) && !ocupados.includes(candidato)) return candidato;
  }
  return `${raiz.slice(0, 50)}-${Date.now().toString(36)}`;
}

export type CamisetaAlta = { nombre: string; color: string };

export function parseCamisetasAlta(valor: unknown): CamisetaAlta[] | null {
  if (!Array.isArray(valor) || valor.length < 2) return null;
  const camisetas: CamisetaAlta[] = [];
  for (const fila of valor) {
    if (!fila || typeof fila !== 'object') return null;
    const nombre = typeof (fila as { nombre?: unknown }).nombre === 'string'
      ? (fila as { nombre: string }).nombre.trim()
      : '';
    const color = (fila as { color?: unknown }).color;
    if (!nombre || nombre.length > 40 || !esColorHex(color)) return null;
    camisetas.push({ nombre, color: color.toUpperCase() });
  }
  return camisetas;
}

export type AltaGrupo = {
  nombre: string;
  slug: string;
  escudo_url: string | null;
  dia_semana: string | null;
  hora_habitual: string | null;
  cupo_titulares: number;
  camisetas: CamisetaAlta[];
} & SistemaPuntos;

export function parseAltaGrupo(body: unknown): { ok: true; value: AltaGrupo } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Datos no válidos' };
  const fila = body as Record<string, unknown>;
  const nombre = typeof fila.nombre === 'string' ? fila.nombre.trim() : '';
  if (nombre.length < 2 || nombre.length > 80) {
    return { ok: false, error: 'El nombre del grupo tiene que tener entre 2 y 80 caracteres' };
  }
  const slugPedido = typeof fila.slug === 'string' && fila.slug.trim()
    ? fila.slug.trim()
    : slugCandidatoDesdeNombre(nombre);
  if (!slugGrupoValido(slugPedido) && slugPedido !== slugCandidatoDesdeNombre(nombre)) {
    return { ok: false, error: 'El identificador del grupo no es válido' };
  }
  const slug = slugGrupoValido(slugPedido) ? slugPedido : slugCandidatoDesdeNombre(nombre);
  const cupo = parseCupoTitulares(fila.cupo_titulares);
  if (cupo == null) {
    return { ok: false, error: 'El cupo de titulares tiene que ser un número par entre 4 y 22' };
  }
  const camisetas = parseCamisetasAlta(fila.camisetas);
  if (!camisetas) {
    return { ok: false, error: 'Elige al menos dos camisetas con nombre y color' };
  }
  const dia = typeof fila.dia_semana === 'string' ? fila.dia_semana.trim().toLocaleLowerCase('es') : '';
  const hora = typeof fila.hora_habitual === 'string' ? fila.hora_habitual.trim() : '';
  if (hora && !/^\d{2}:\d{2}(?::\d{2})?$/.test(hora)) {
    return { ok: false, error: 'La hora habitual no es válida' };
  }
  const escudo = typeof fila.escudo_url === 'string' && fila.escudo_url.trim()
    ? fila.escudo_url.trim()
    : null;
  if (escudo && escudo.length > 500) {
    return { ok: false, error: 'La URL del escudo es demasiado larga' };
  }
  const puntosPedidos = fila.puntos_victoria != null || fila.puntos_empate != null || fila.puntos_derrota != null;
  const puntos = puntosPedidos ? parseSistemaPuntos(fila) : { ok: true as const, value: PUNTOS_POR_DEFECTO };
  if (!puntos.ok) {
    return { ok: false, error: puntos.error };
  }
  return {
    ok: true,
    value: {
      nombre,
      slug,
      escudo_url: escudo,
      dia_semana: dia || null,
      hora_habitual: hora ? hora.slice(0, 5) : null,
      cupo_titulares: cupo,
      camisetas,
      ...puntos.value,
    },
  };
}

export function horaParaInput(valor: string | null | undefined): string {
  if (!valor) return '21:30';
  return valor.slice(0, 5);
}

/** Si el grupo no tiene hora, el formulario sigue en 21:30. */
export function horaCrearPartido(valor: string | null | undefined): string {
  return horaParaInput(valor);
}

const DIA_A_JS: Record<string, number> = {
  domingo: 0,
  lunes: 1,
  martes: 2,
  miércoles: 3,
  miercoles: 3,
  jueves: 4,
  viernes: 5,
  sábado: 6,
  sabado: 6,
};

/** Próxima fecha (hoy incluido) que cae en el día habitual del grupo. */
export function proximaFechaHabitual(diaSemana: string | null | undefined, ahora = new Date()): Date | null {
  if (!diaSemana) return null;
  const objetivo = DIA_A_JS[diaSemana.trim().toLocaleLowerCase('es')];
  if (objetivo == null) return null;
  const fecha = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  const delta = (objetivo - fecha.getDay() + 7) % 7;
  fecha.setDate(fecha.getDate() + delta);
  return fecha;
}
