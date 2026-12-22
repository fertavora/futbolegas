import type { RolGrupo } from '@/lib/grupo';

export type Grupo = {
  id: number;
  slug: string;
  nombre: string;
  escudo_url: string | null;
  dia_semana: string | null;
  hora_habitual: string | null;
  cupo_titulares: number;
  puntos_victoria: number;
  puntos_empate: number;
  puntos_derrota: number;
  archivado_at: string | null;
};

export type MembresiaGrupo = {
  grupo_id: number;
  jugador_id: number;
  rol: RolGrupo;
  dorsal: number | null;
  nivel: string | null;
  activo: boolean;
};
