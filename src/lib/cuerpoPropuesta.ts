import { colorEquipo, rutaCamiseta } from '@/lib/colorEquipo';

export type LadoParseado = {
  id: number;
  nombre: string;
  color: string;
  camiseta: string | null;
  jugadores: number[];
};

export type PropuestaParseada = {
  semilla: number;
  indice: number;
  total: number;
  historialDisponible: boolean;
  equipos: LadoParseado[];
  notas: string[];
  avisos: string[];
  companeros: { a: number; b: number; juntos: number; racha: number }[] | null;
};

function entero(valor: unknown): number | null {
  if (typeof valor === 'number' && Number.isInteger(valor)) return valor;
  if (typeof valor === 'string' && /^\d+$/.test(valor)) return Number(valor);
  return null;
}

function enteros(valor: unknown): number[] | null {
  if (!Array.isArray(valor)) return null;
  const ids: number[] = [];
  for (const item of valor) {
    if (item && typeof item === 'object' && 'id' in item) {
      const id = entero((item as { id?: unknown }).id);
      if (id == null) return null;
      ids.push(id);
      continue;
    }
    const id = entero(item);
    if (id == null) return null;
    ids.push(id);
  }
  return ids;
}

function ladoDe(valor: unknown, indice: number): { lado: LadoParseado | null; motivo: string | null } {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) {
    return { lado: null, motivo: `equipos[${indice}] no es un objeto` };
  }
  const registro = valor as Record<string, unknown>;
  const id = entero(registro.id);
  const jugadores = enteros(registro.jugadores);
  if (id == null) return { lado: null, motivo: `equipos[${indice}].id no es un entero` };
  if (!jugadores) return { lado: null, motivo: `equipos[${indice}].jugadores no es una lista de ids` };
  const nombre = typeof registro.nombre === 'string' && registro.nombre.trim()
    ? registro.nombre.trim()
    : `Equipo ${id}`;
  return {
    lado: {
      id,
      nombre,
      color: colorEquipo(registro.color),
      camiseta: rutaCamiseta(registro.camiseta),
      jugadores,
    },
    motivo: null,
  };
}

function cuerpoDe(json: unknown): { cuerpo: Record<string, unknown> | null; motivo: string | null } {
  let valor = json;
  if (typeof valor === 'string') {
    try {
      valor = JSON.parse(valor);
    } catch {
      return { cuerpo: null, motivo: 'el cuerpo no es JSON' };
    }
  }
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) {
    return { cuerpo: null, motivo: 'el cuerpo no es un objeto' };
  }
  const raiz = valor as Record<string, unknown>;
  const candidato = raiz.equipos ? raiz : raiz.data;
  if (!candidato || typeof candidato !== 'object' || Array.isArray(candidato)) {
    const claves = Object.keys(raiz).join(', ') || '(vacío)';
    return { cuerpo: null, motivo: `no está la propuesta (claves: ${claves})` };
  }
  return { cuerpo: candidato as Record<string, unknown>, motivo: null };
}

/** null si el 200 se puede aplicar. Si no, el motivo concreto. */
export function explicarRechazoPropuesta(json: unknown): string | null {
  const { cuerpo, motivo } = cuerpoDe(json);
  if (!cuerpo) return motivo;
  if (!Array.isArray(cuerpo.equipos) || cuerpo.equipos.length !== 2) {
    return `hacen falta 2 equipos y hay ${Array.isArray(cuerpo.equipos) ? cuerpo.equipos.length : 'ninguno'}`;
  }
  for (let indice = 0; indice < cuerpo.equipos.length; indice += 1) {
    const lado = ladoDe(cuerpo.equipos[indice], indice);
    if (lado.motivo) return lado.motivo;
  }
  if (entero(cuerpo.indice) == null) return 'indice no es un entero';
  if (entero(cuerpo.total) == null) return 'total no es un entero';
  if (entero(cuerpo.semilla) == null) return 'semilla no es un entero';
  if (typeof cuerpo.historialDisponible !== 'boolean') return 'historialDisponible no es booleano';
  return null;
}

function companerosDe(valor: unknown): PropuestaParseada['companeros'] {
  if (valor == null) return null;
  if (!Array.isArray(valor)) return null;
  const filas: NonNullable<PropuestaParseada['companeros']> = [];
  for (const item of valor) {
    if (!item || typeof item !== 'object') continue;
    const fila = item as Record<string, unknown>;
    const a = entero(fila.a);
    const b = entero(fila.b);
    const juntos = entero(fila.juntos);
    const racha = entero(fila.racha);
    if (a == null || b == null || juntos == null || racha == null) continue;
    filas.push({ a, b, juntos, racha });
  }
  return filas;
}

function textosDe(valor: unknown): string[] {
  if (!Array.isArray(valor)) return [];
  return valor.filter((item): item is string => typeof item === 'string');
}

export function parseCuerpoPropuesta(json: unknown): PropuestaParseada | null {
  if (explicarRechazoPropuesta(json) != null) return null;
  const { cuerpo } = cuerpoDe(json);
  if (!cuerpo || !Array.isArray(cuerpo.equipos)) return null;
  const equipos = cuerpo.equipos.map((lado, indice) => ladoDe(lado, indice).lado);
  if (equipos.some((lado) => lado == null)) return null;
  const historialDisponible = cuerpo.historialDisponible === true;
  return {
    semilla: entero(cuerpo.semilla) ?? 0,
    indice: entero(cuerpo.indice) ?? 0,
    total: entero(cuerpo.total) ?? 0,
    historialDisponible,
    equipos: equipos as LadoParseado[],
    notas: textosDe(cuerpo.notas),
    avisos: textosDe(cuerpo.avisos),
    companeros: historialDisponible ? companerosDe(cuerpo.companeros) : null,
  };
}

export function jugadorIdDe(fila: { jugador?: { id?: unknown } | { id?: unknown }[] | null }): number | null {
  const jugador = Array.isArray(fila.jugador) ? fila.jugador[0] : fila.jugador;
  return entero(jugador?.id);
}

type FilaReparto = { id?: unknown; jugador?: { id?: unknown } | { id?: unknown }[] | null };

function repartirPor<T extends FilaReparto>(
  titulares: readonly T[],
  equipos: readonly { id: number; jugadores: number[] }[],
  idDe: (fila: T) => number | null,
): { porEquipo: Map<number, T[]>; sinAsignar: T[]; asignados: number } {
  const porIdentificador = new Map<number, number>();
  for (const equipo of equipos) {
    for (const jugadorId of equipo.jugadores) {
      porIdentificador.set(jugadorId, equipo.id);
    }
  }
  const porEquipo = new Map<number, T[]>(equipos.map((equipo) => [equipo.id, []]));
  const sinAsignar: T[] = [];
  let asignados = 0;
  for (const fila of titulares) {
    const id = idDe(fila);
    const equipoId = id == null ? undefined : porIdentificador.get(id);
    const lista = equipoId == null ? undefined : porEquipo.get(equipoId);
    if (!lista) sinAsignar.push(fila);
    else {
      lista.push(fila);
      asignados += 1;
    }
  }
  return { porEquipo, sinAsignar, asignados };
}

/** Reparte por id de jugador. Si ninguno coincide, prueba el id de la fila de inscripción. */
export function repartirPropuesta<T extends FilaReparto>(
  titulares: readonly T[],
  equipos: readonly { id: number; jugadores: number[] }[],
): { porEquipo: Map<number, T[]>; sinAsignar: T[] } {
  const porJugador = repartirPor(titulares, equipos, jugadorIdDe);
  if (porJugador.asignados > 0) {
    return { porEquipo: porJugador.porEquipo, sinAsignar: porJugador.sinAsignar };
  }
  const porFila = repartirPor(titulares, equipos, (fila) => entero(fila.id));
  if (porFila.asignados > 0) {
    return { porEquipo: porFila.porEquipo, sinAsignar: porFila.sinAsignar };
  }
  return { porEquipo: porJugador.porEquipo, sinAsignar: porJugador.sinAsignar };
}

export function idsFueraDeLista(propuesta: readonly number[], presentes: readonly number[]): number[] {
  const conocidos = new Set(presentes);
  return propuesta.filter((id) => !conocidos.has(id));
}
