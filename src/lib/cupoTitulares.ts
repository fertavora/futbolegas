import { CUPO_TITULARES } from '@/lib/inscripcionPartido';

export function cupoTitularesDeGrupo(valor: unknown): number {
  const n = typeof valor === 'number' ? valor : typeof valor === 'string' ? Number(valor) : NaN;
  if (Number.isInteger(n) && n >= 4 && n <= 22) return n;
  return CUPO_TITULARES;
}

export function textoCupoLleno(cupo: number): string {
  return `Las ${cupo} plazas de titular están cubiertas`;
}

export function toastCupoLleno(cupo: number): string {
  return `Las ${cupo} plazas de titular ya están cubiertas`;
}
