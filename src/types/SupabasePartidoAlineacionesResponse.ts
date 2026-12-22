import { PartidoAlineaciones } from './PartidoAlineaciones';
import { SupabaseResponse } from './SupabaseResponse';

export type SupabasePartidoAlineacionesResponse = SupabaseResponse & {
  data: PartidoAlineaciones;
};