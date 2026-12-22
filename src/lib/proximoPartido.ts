import { tieneResultadoGuardado } from '@/lib/marcadorPartido';

export type PartidoProximo = {
  fecha: string;
  equipo1_goles: unknown;
  equipo2_goles: unknown;
};

/**
 * El próximo partido es el futuro más cercano que aún no tiene resultado.
 * Misma regla que la tarjeta de Inicio: estrictamente posterior a ahora.
 */
export function elegirProximoPartido<T extends PartidoProximo>(partidos: readonly T[], ahora: string): T | null {
  const candidatos = partidos.filter((partido) => (
    typeof partido.fecha === 'string'
    && partido.fecha > ahora
    && !tieneResultadoGuardado(partido.equipo1_goles, partido.equipo2_goles)
  ));
  candidatos.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  return candidatos[0] ?? null;
}
