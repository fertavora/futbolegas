import { SupabaseResponse } from './SupabaseResponse';
import { Partido } from './Partido';

export type SupabasePartidoResponse = SupabaseResponse & {
  data: Partido[];
};