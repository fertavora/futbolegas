import dayjs from '@/lib/dayjsConfig';
import { LEAGUE_TIMEZONE } from '@/lib/dateUtils';

export const CUPO_TITULARES = 16;

export const ESTADOS_INSCRIPCION = ['titular', 'suplente', 'baja'] as const;

export type EstadoInscripcion = (typeof ESTADOS_INSCRIPCION)[number];

export const ETIQUETA_ESTADO: Record<EstadoInscripcion, string> = {
  titular: 'Titular',
  suplente: 'Suplente',
  baja: 'Baja',
};

export const ETIQUETA_INSCRIPCION_CERRADA = 'Inscripción cerrada';

export function rotuloProximoPartido(temporada?: string | null): string {
  const nombre = typeof temporada === 'string' ? temporada.trim() : '';
  return nombre ? `Próximo partido · ${nombre}` : 'Próximo partido';
}

function capitalizar(texto: string): string {
  if (!texto) return texto;
  return texto.charAt(0).toLocaleUpperCase('es') + texto.slice(1);
}

export type EncabezadoInscripcion = {
  dia: string;
  fechaTexto: string;
  cuando: string;
  hora: string;
  etiqueta: string;
  abierta: boolean;
};

/** Día, fecha y hora de pared. Sin el año si coincide con el año en curso en Madrid. */
export function encabezadoInscripcion(fecha: string, ahora = new Date()): EncabezadoInscripcion | null {
  const reloj = dayjs.utc(fecha);
  if (!fecha || !reloj.isValid()) return null;
  const local = reloj.locale('es');
  const dia = local.format('dddd');
  const anio = local.format('YYYY');
  const anioActual = dayjs(ahora).tz(LEAGUE_TIMEZONE).format('YYYY');
  const fechaTexto = anio === anioActual
    ? `${local.format('D')} de ${local.format('MMMM')}`
    : `${local.format('D')} de ${local.format('MMMM')} de ${anio}`;
  const hora = local.format('HH:mm');
  const abierta = inscripcionAbierta(fecha, ahora);
  const titulo = `${capitalizar(dia)} ${fechaTexto}`;
  return {
    dia,
    fechaTexto: titulo,
    hora,
    cuando: `${titulo} · ${hora}`,
    etiqueta: abierta ? `Inscripción abierta · Cierra el ${dia}` : ETIQUETA_INSCRIPCION_CERRADA,
    abierta,
  };
}

/** Día de pared del partido: los componentes UTC de `fecha`, igual que en pantalla. */
export function diaPartido(fecha: string): string | null {
  const reloj = dayjs.utc(fecha);
  if (!fecha || !reloj.isValid()) return null;
  return reloj.format('YYYY-MM-DD');
}

/**
 * Abierta desde que existe el partido hasta el día anterior en Europe/Madrid.
 * El día del partido ya no admite cambios.
 */
export function inscripcionAbiertaEn(fecha: string, ahoraMadrid: string): boolean {
  const dia = diaPartido(fecha);
  const hoy = ahoraMadrid.slice(0, 10);
  if (!dia || !/^\d{4}-\d{2}-\d{2}$/.test(hoy)) return false;
  return hoy < dia;
}

export function inscripcionAbierta(fecha: string, ahora = new Date()): boolean {
  const ahoraMadrid = dayjs(ahora).tz(LEAGUE_TIMEZONE).format('YYYY-MM-DDTHH:mm:ss');
  return inscripcionAbiertaEn(fecha, ahoraMadrid);
}

export function parseEstadoInscripcion(value: unknown): EstadoInscripcion | null {
  if (typeof value !== 'string') return null;
  return ESTADOS_INSCRIPCION.includes(value as EstadoInscripcion)
    ? value as EstadoInscripcion
    : null;
}

export type TonoPillProximo = EstadoInscripcion | 'abierta' | 'completo' | 'cerrada';

export type MarcaPillProximo = 'check' | 'punto';

export type PillProximoPartido = {
  texto: string;
  tono: TonoPillProximo;
  marca: MarcaPillProximo | null;
};

/** Un estado vacío o desconocido cuenta como titular, igual que en la ficha del partido. */
export function resumenInscripcionPartido(
  filas: readonly { estado?: unknown; jugadorId?: number | null }[],
  jugadorId: number | null,
): { titulares: number; miEstado: EstadoInscripcion | null } {
  let titulares = 0;
  let miEstado: EstadoInscripcion | null = null;
  for (const fila of filas) {
    const estado = parseEstadoInscripcion(fila.estado) ?? 'titular';
    if (estado === 'titular') titulares += 1;
    if (jugadorId !== null && fila.jugadorId === jugadorId) miEstado = estado;
  }
  return { titulares, miEstado };
}

/**
 * Tercera línea del home. Si el jugador ya eligió estado, ese manda.
 * Si no, el cupo y si la inscripción sigue abierta.
 */
export function pillProximoPartido({
  fecha,
  titulares,
  miEstado,
  ahora = new Date(),
  cupoTitulares = CUPO_TITULARES,
}: {
  fecha: string;
  titulares: number;
  miEstado: EstadoInscripcion | null;
  ahora?: Date;
  cupoTitulares?: number;
}): PillProximoPartido {
  const cupoMax = Number.isInteger(cupoTitulares) && cupoTitulares > 0 ? cupoTitulares : CUPO_TITULARES;
  const cupo = `${titulares}/${cupoMax}`;
  if (miEstado) {
    return {
      texto: `${ETIQUETA_ESTADO[miEstado]} · ${cupo}`,
      tono: miEstado,
      marca: miEstado === 'titular' ? 'check' : null,
    };
  }
  if (!inscripcionAbierta(fecha, ahora)) {
    return { texto: ETIQUETA_INSCRIPCION_CERRADA, tono: 'cerrada', marca: null };
  }
  if (titulares >= cupoMax) {
    return { texto: 'Completo · Lista de espera', tono: 'completo', marca: 'punto' };
  }
  return { texto: `Inscripción abierta · ${cupo}`, tono: 'abierta', marca: 'punto' };
}
