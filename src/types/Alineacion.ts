import { Partido } from "./Partido";
import { Equipo } from "./Equipo";
import { Jugador } from "./Jugador";

import type { EstadoInscripcion } from '@/lib/inscripcionPartido';

export type Alineacion = {
  id: number;
  /** Null mientras el jugador está apuntado al partido y aún no tiene lado. */
  equipo: Equipo | null;
  puntos: number;
  partido: Partido;
  jugador: Jugador;
  estado?: EstadoInscripcion;
  orden_llegada?: number | null;
  pendiente_confirmacion?: boolean;
}