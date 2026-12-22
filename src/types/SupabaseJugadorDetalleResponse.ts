import type { TituloCampeon } from '@/lib/titulosCampeon';
import { Jugador } from './Jugador';
import { SupabaseResponse } from './SupabaseResponse';

export type JugadorDetalle = Jugador & {
  titulos: TituloCampeon[];
};

export type SupabaseJugadorDetalleResponse = SupabaseResponse & {
  data: JugadorDetalle[];
};