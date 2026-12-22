import { SupabaseResponse } from './SupabaseResponse';
import { Jugador } from './Jugador';

export type SupabaseJugadorResponse = SupabaseResponse & {
  data: Jugador[];
};