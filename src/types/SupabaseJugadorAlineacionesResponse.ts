import { Alineacion } from './Alineacion';
import { SupabaseResponse } from './SupabaseResponse';

export type SupabaseJugadorAlineacionesResponse = SupabaseResponse & {
  data: Alineacion[];
};