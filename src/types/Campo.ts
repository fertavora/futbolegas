export type CampoGrupo = {
  id: number;
  grupo_id: number;
  nombre: string;
  direccion: string | null;
  lat: number | null;
  lng: number | null;
  google_maps_url: string | null;
  notas: string | null;
};

export type CampoResumen = Pick<CampoGrupo, 'id' | 'nombre' | 'direccion' | 'lat' | 'lng' | 'google_maps_url'>;
