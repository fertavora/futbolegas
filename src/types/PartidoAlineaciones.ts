import { Alineacion } from "./Alineacion";
import { Partido } from "./Partido"

export type PartidoAlineaciones = {
  partido: Partido;
  alineaciones: Alineacion[]
}