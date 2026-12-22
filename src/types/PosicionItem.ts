export type PosicionItem = {
  id: number;
  nombre: string;
  puntos: number;
  jugados: number;
  ganados: number;
  empatados: number;
  perdidos: number;
  sancionados: number;
  /** Filename only: "{id}.png" or "litoral-beach-logo.png". */
  avatar_image: string;
}