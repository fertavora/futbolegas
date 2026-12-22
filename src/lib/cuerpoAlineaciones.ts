export type EquipoEnviado = { id: number; jugadores: { id: number }[] };

export function parseCuerpoAlineaciones(
  body: unknown,
): { equipo1: EquipoEnviado; equipo2: EquipoEnviado } | null {
  if (!body || typeof body !== 'object') return null;
  const raw = body as Record<string, unknown>;
  const equipo1 = parseEquipo(raw.equipo1);
  const equipo2 = parseEquipo(raw.equipo2);
  if (!equipo1 || !equipo2) return null;
  return { equipo1, equipo2 };
}

function parseEquipo(value: unknown): EquipoEnviado | null {
  if (!value || typeof value !== 'object') return null;
  const equipo = value as Record<string, unknown>;
  if (typeof equipo.id !== 'number' || !Number.isInteger(equipo.id)) return null;
  if (!Array.isArray(equipo.jugadores)) return null;

  const jugadores: { id: number }[] = [];
  for (const jugador of equipo.jugadores) {
    if (!jugador || typeof jugador !== 'object') return null;
    const id = (jugador as { id?: unknown }).id;
    if (typeof id !== 'number' || !Number.isInteger(id)) return null;
    jugadores.push({ id });
  }
  return { id: equipo.id, jugadores };
}
