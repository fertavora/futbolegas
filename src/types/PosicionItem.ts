export type PosicionItem = {
  id: number;
  nombre: string;
  puntos: number;
  jugados: number;
  ganados: number;
  empatados: number;
  perdidos: number;
  /** Filename only: "{id}.png" or "futbolegas-logo.png". */
  avatar_image: string;
}