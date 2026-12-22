import type { Nivel, Posicion } from '@/lib/playerOptions';

export type Jugador = {
  id: number;
  dorsal: number;
  nombre: string;
  /** "{id}.png", "litoral-beach-logo.png", or "avatares/{id}/{timestamp}.webp". */
  avatar_image: string;
  temporadas?: number;
  total_jugados?: number;
  posicion_principal?: Posicion | null;
  posicion_alternativa?: Posicion | null;
  nivel?: Nivel | null;
}

export type JugadorPerfil = Jugador & {
  es_admin?: boolean;
};