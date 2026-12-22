export type TitularAvisar = {
  jugadorId: number;
  equipoId: number;
};

function esTitular(estado: unknown): boolean {
  return estado !== 'suplente' && estado !== 'baja';
}

/** Titulares con lado que todavía no tienen aviso. Un segundo guardado, con
 * los mismos ids ya registrados, no devuelve a nadie. */
export function titularesParaAvisar(
  candidatos: readonly { jugadorId: number; equipoId: number | null; estado: unknown }[],
  yaAvisados: readonly number[],
): TitularAvisar[] {
  const vistos = new Set(yaAvisados);
  const salida: TitularAvisar[] = [];
  for (const fila of candidatos) {
    if (!Number.isInteger(fila.jugadorId) || !Number.isInteger(fila.equipoId)) continue;
    if (!esTitular(fila.estado) || fila.equipoId == null) continue;
    if (vistos.has(fila.jugadorId)) continue;
    vistos.add(fila.jugadorId);
    salida.push({ jugadorId: fila.jugadorId, equipoId: fila.equipoId });
  }
  return salida;
}

export function avisosPorEquipo(
  nuevos: readonly TitularAvisar[],
  equipos: readonly { id: number; nombre: string }[],
): { equipoId: number; nombre: string; jugadores: number[] }[] {
  return equipos.flatMap((equipo) => {
    const jugadores = nuevos
      .filter((fila) => fila.equipoId === equipo.id)
      .map((fila) => fila.jugadorId);
    if (jugadores.length === 0) return [];
    return [{ equipoId: equipo.id, nombre: equipo.nombre, jugadores }];
  });
}
