import type { CampoResumen } from './Campo';

export type Partido = {
  id: number;
  fecha: string;
  equipo1_goles:number,
  equipo2_goles: number,
  equipo1: { id: number; nombre: string; color?: string | null; camiseta?: string | null },
  equipo2: { id: number; nombre: string; color?: string | null; camiseta?: string | null },
  temporada_id?: number
  temporada?: { nombre: string }
  campo_id?: number | null
  campo?: CampoResumen | CampoResumen[] | null
}