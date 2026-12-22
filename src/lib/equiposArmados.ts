import { colorEquipo, type EquipoConColor } from '@/lib/colorEquipo';

export type FilaEquipo = {
  estado?: unknown;
  equipoId: number | null;
  jugadorId?: number | null;
};

export type AvisoEquipo = {
  texto: string;
  tono: 'equipo' | 'suplente';
  color: string | null;
};

export type PillEquipoArmado = {
  texto: string;
  tono: 'armados' | 'equipo';
  color: string | null;
};

function estadoDe(estado: unknown): 'titular' | 'suplente' | 'baja' {
  if (estado === 'suplente' || estado === 'baja' || estado === 'titular') return estado;
  return 'titular';
}

/** Los equipos están guardados cuando cada titular ya tiene lado. */
export function equiposEstanArmados(filas: readonly FilaEquipo[]): boolean {
  const titulares = filas.filter((fila) => estadoDe(fila.estado) === 'titular');
  return titulares.length > 0 && titulares.every((fila) => fila.equipoId != null);
}

/** Por debajo no se ofrecía armar equipos en próximo partido. El cupo de generar sigue en la pantalla de armado. */
export const MINIMO_TITULARES_ARMAR_EQUIPOS = 14;

export type AccionesAdminProximoPartido = {
  editarFecha: boolean;
  armarEquipos: boolean;
  anadirJugador: boolean;
};

/**
 * En /proximoPartido el admin edita la fecha y añade jugadores mientras los
 * equipos no estén armados, aunque el cupo de 16 titulares ya esté lleno.
 * Arma equipos si además hay al menos 14 titulares. La comprobación de lados
 * es `equiposEstanArmados`. Un jugador no admin no ve ninguna.
 */
export function accionesAdminProximoPartido(
  esAdminUsuario: boolean,
  filas: readonly FilaEquipo[],
): AccionesAdminProximoPartido {
  if (!esAdminUsuario || equiposEstanArmados(filas)) {
    return { editarFecha: false, armarEquipos: false, anadirJugador: false };
  }
  const titulares = filas.filter((fila) => estadoDe(fila.estado) === 'titular').length;
  return {
    editarFecha: true,
    armarEquipos: titulares >= MINIMO_TITULARES_ARMAR_EQUIPOS,
    anadirJugador: true,
  };
}

export function avisoDeEquipo(input: {
  guardados: boolean;
  estado: unknown;
  equipoId: number | null;
  equipos: readonly EquipoConColor[];
}): AvisoEquipo | null {
  if (!input.guardados) return null;
  const estado = estadoDe(input.estado);
  if (estado === 'suplente') return { texto: 'Estás de suplente', tono: 'suplente', color: null };
  if (estado !== 'titular' || input.equipoId == null) return null;
  const equipo = input.equipos.find((candidato) => candidato.id === input.equipoId);
  if (!equipo || !equipo.nombre.trim()) return null;
  return {
    texto: `Juegas en ${equipo.nombre.trim()}`,
    tono: 'equipo',
    color: colorEquipo(equipo.color),
  };
}

export function pillsInicioEquipos(input: {
  guardados: boolean;
  estado: unknown;
  equipoId: number | null;
  equipos: readonly EquipoConColor[];
}): PillEquipoArmado[] {
  if (!input.guardados) return [];
  const pills: PillEquipoArmado[] = [{ texto: 'Equipos armados', tono: 'armados', color: null }];
  const aviso = avisoDeEquipo(input);
  if (aviso?.tono === 'equipo') {
    pills.push({ texto: aviso.texto, tono: 'equipo', color: aviso.color });
  }
  return pills;
}
