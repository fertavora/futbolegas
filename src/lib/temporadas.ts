import dayjs from '@/lib/dayjsConfig';
import { LEAGUE_TIMEZONE } from '@/lib/dateUtils';

export const AVISO_PARTIDO_PENDIENTE =
  'Cierra o cancela primero el partido pendiente antes de terminar la temporada';

export type TemporadaGrupo = {
  id: number;
  nombre: string;
  fecha_inicio: string;
  fecha_fin: string | null;
};

export function hoyLigaISO(): string {
  return dayjs().tz(LEAGUE_TIMEZONE).format('YYYY-MM-DD');
}

/** Nombre por defecto: Temporada AA/(AA+1), p. ej. 2026 → Temporada 26/27. */
export function nombreTemporadaPorDefecto(fechaISO = hoyLigaISO()): string {
  const anio = Number(fechaISO.slice(0, 4));
  const aa = String(anio % 100).padStart(2, '0');
  const siguiente = String((anio + 1) % 100).padStart(2, '0');
  return `Temporada ${aa}/${siguiente}`;
}

export function temporadaEstaActiva(temporada: { fecha_fin: string | null }): boolean {
  return temporada.fecha_fin == null;
}

/** YYYY-MM-DD → DD/MM/AAAA, sin interpretar zona horaria. */
function fechaDiaMesAnio(fechaISO: string): string {
  const [anio, mes, dia] = fechaISO.slice(0, 10).split('-');
  return `${dia}/${mes}/${anio}`;
}

/** Activa: «Desde el DD/MM/AAAA». Cerrada: «DD/MM/AAAA – DD/MM/AAAA». */
export function rangoFechasTemporada(temporada: {
  fecha_inicio: string;
  fecha_fin: string | null;
}): string {
  const inicio = fechaDiaMesAnio(temporada.fecha_inicio);
  if (temporada.fecha_fin == null) return `Desde el ${inicio}`;
  return `${inicio} – ${fechaDiaMesAnio(temporada.fecha_fin)}`;
}

export function parseNombreTemporada(valor: unknown, fallback = true): string | null {
  if (typeof valor === 'string' && valor.trim()) return valor.trim();
  if (fallback && (valor == null || valor === '')) return nombreTemporadaPorDefecto();
  return null;
}
