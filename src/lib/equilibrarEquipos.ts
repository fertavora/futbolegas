import { esPosicion, type Nivel, type Posicion } from '@/lib/playerOptions';

/**
 * Reparte 14 o 16 titulares en dos equipos del mismo tamaño.
 * Primero equilibra por posición y después intercambia jugadores del mismo
 * puesto para bajar la diferencia de la suma de niveles y la penalización por
 * compañeros repetidos. El nivel es un peso (Paquete 1, Federado 2, Leyenda 3),
 * no un cupo: no se reserva plaza por nivel.
 * La semilla solo elige entre combinaciones ya válidas, como máximo tres y sin
 * volver a empezar. La propuesta 1 es la mejor. La misma semilla devuelve
 * siempre el mismo reparto.
 */

export const TAMANOS_EQUILIBRABLES = [14, 16] as const;
export const PARTIDOS_HISTORIAL = 8;
export const UMBRAL_MUY_PAREJOS = 0.25;
export const VALOR_NIVEL: Record<Nivel, number> = {
  paquete: 1,
  federado: 2,
  leyenda: 3,
};
export const NIVEL_POR_DEFECTO: Nivel = 'federado';
export const ETIQUETA_MUY_PAREJOS = 'Muy parejos';
export const ETIQUETA_ALGO_DESIGUALES = 'Algo desiguales';
export const MAX_NOTAS = 3;

export const ABREVIATURAS_PUESTO = ['DEF', 'MED', 'DEL'] as const;
export type AbreviaturaPuesto = (typeof ABREVIATURAS_PUESTO)[number];

export const ABREVIATURA_PUESTO: Record<Posicion, AbreviaturaPuesto> = {
  defensa: 'DEF',
  mediocampista: 'MED',
  delantero: 'DEL',
};

const PESO_NIVEL = 10;
const PESO_PARTIDO_JUNTOS = 4;
const PESO_RACHA_TRES = 35;
const TOLERANCIA_COSTE = 8;
const REINICIOS = 12;
export const MAX_PROPUESTAS = 3;
const ORDEN_PUESTOS = ['defensa', 'mediocampista', 'delantero', 'flex'] as const;

export type JugadorEquilibrio = {
  id: number;
  nombre: string;
  posicion: Posicion | null;
  nivel: Nivel | null;
};

/** Partidos de más reciente a más antiguo. Cada array interno es un equipo. */
export type PartidoHistorial = {
  equipos: number[][];
};

export type CompaneroResumen = {
  a: number;
  b: number;
  juntos: number;
  racha: number;
};

export type FilaAlineacionHistorial = {
  partidoId: number;
  jugadorId: number;
  equipoId: number;
};

export type LadoPropuesta = {
  id: number;
  nombre: string;
  color: string;
  camiseta: string | null;
  jugadores: number[];
};

export type CuerpoPropuesta = {
  semilla: number;
  /** 1 es la mejor. No pasa de `total`. */
  indice: number;
  /** Como máximo 3, y nunca más que los repartos viables distintos. */
  total: number;
  historialDisponible: boolean;
  /** Ordenados por id de equipo. El primero lleva al jugador de id más bajo. */
  equipos: LadoPropuesta[];
  notas: string[];
  avisos: string[];
  companeros: CompaneroResumen[] | null;
};

export type ResultadoEquilibrio =
  | { ok: false; motivo: 'tamano' }
  | { ok: false; motivo: 'semilla'; total: number }
  | {
      ok: true;
      indice: number;
      total: number;
      primero: number[];
      segundo: number[];
      notas: string[];
      avisos: string[];
      companeros: CompaneroResumen[];
    };

type Lado = 0 | 1;

export function textoContadorPropuesta(indice: number, total: number): string {
  return `Propuesta ${indice} de ${total}`;
}

export function textoOtraPropuesta(indice: number, total: number): string {
  if (indice < total) return 'Otra propuesta';
  if (total <= 1) return 'No hay otra propuesta igual de equilibrada';
  return `Ya has visto las ${total} propuestas`;
}

/** `vista` es la propuesta en pantalla, desde 0. `vistas` son las ya generadas. */
export function flechasPropuesta(vista: number, vistas: number): { anterior: boolean; siguiente: boolean } {
  return {
    anterior: vista > 0,
    siguiente: vista < vistas - 1,
  };
}

export function puedeGenerarAutomaticamente(cantidad: number): boolean {
  return cantidad === 14 || cantidad === 16;
}

export function valorNivel(nivel: Nivel | null | undefined): number {
  if (nivel == null) return VALOR_NIVEL[NIVEL_POR_DEFECTO];
  return VALOR_NIVEL[nivel];
}

export function textoNivelMedio(media: number): string {
  const texto = (Math.round((media + Number.EPSILON) * 10) / 10).toFixed(1);
  return texto.replace('.', ',');
}

export function etiquetaEquilibrio(mediaA: number, mediaB: number): string {
  return Math.abs(mediaA - mediaB) <= UMBRAL_MUY_PAREJOS
    ? ETIQUETA_MUY_PAREJOS
    : ETIQUETA_ALGO_DESIGUALES;
}

export function mediaNivel(valores: number[]): number | null {
  if (valores.length === 0) return null;
  return valores.reduce((suma, valor) => suma + valor, 0) / valores.length;
}

export function recuentoPuestos(
  posiciones: (Posicion | null | undefined)[],
): Record<AbreviaturaPuesto, number> {
  const recuento: Record<AbreviaturaPuesto, number> = { DEF: 0, MED: 0, DEL: 0 };
  for (const posicion of posiciones) {
    if (!esPosicion(posicion)) continue;
    recuento[ABREVIATURA_PUESTO[posicion]] += 1;
  }
  return recuento;
}

export function textoPuestos(recuento: Record<AbreviaturaPuesto, number>): string {
  return ABREVIATURAS_PUESTO.map((abreviatura) => `${abreviatura} ${recuento[abreviatura]}`).join(' · ');
}

export function avisosDePlantilla(
  jugadores: Pick<JugadorEquilibrio, 'nivel' | 'posicion'>[],
): string[] {
  const sinNivel = jugadores.filter((jugador) => jugador.nivel == null).length;
  const sinPosicion = jugadores.filter((jugador) => !esPosicion(jugador.posicion)).length;
  const avisos: string[] = [];
  if (sinNivel === 1) avisos.push('1 jugador sin nivel: se cuenta como Federado');
  else if (sinNivel > 1) avisos.push(`${sinNivel} jugadores sin nivel: se cuentan como Federado`);
  if (sinPosicion === 1) avisos.push('1 jugador sin posición: no entra en el reparto por puesto');
  else if (sinPosicion > 1) avisos.push(`${sinPosicion} jugadores sin posición: no entran en el reparto por puesto`);
  return avisos;
}

export function historialDeAlineaciones(
  partidosMasRecientes: number[],
  filas: FilaAlineacionHistorial[],
): PartidoHistorial[] {
  const porPartido = new Map<number, Map<number, number[]>>();
  for (const fila of filas) {
    let equipos = porPartido.get(fila.partidoId);
    if (!equipos) {
      equipos = new Map();
      porPartido.set(fila.partidoId, equipos);
    }
    const lista = equipos.get(fila.equipoId) ?? [];
    lista.push(fila.jugadorId);
    equipos.set(fila.equipoId, lista);
  }
  return partidosMasRecientes.map((partidoId) => {
    const equipos = porPartido.get(partidoId);
    return { equipos: equipos ? [...equipos.values()] : [] };
  });
}

export function resumirCompaneros(partidos: PartidoHistorial[], ids: number[]): CompaneroResumen[] {
  const presentes = new Set(ids);
  const ordenados = [...presentes].sort((a, b) => a - b);
  const resumen: CompaneroResumen[] = [];
  for (let i = 0; i < ordenados.length; i += 1) {
    for (let j = i + 1; j < ordenados.length; j += 1) {
      const a = ordenados[i];
      const b = ordenados[j];
      let juntos = 0;
      let racha = 0;
      let rachaAbierta = true;
      for (const partido of partidos) {
        const ladoA = ladoEn(partido.equipos, a);
        const ladoB = ladoEn(partido.equipos, b);
        if (ladoA == null || ladoB == null) continue;
        if (ladoA === ladoB) {
          juntos += 1;
          if (rachaAbierta) racha += 1;
        } else if (rachaAbierta) {
          rachaAbierta = false;
        }
      }
      if (juntos > 0) resumen.push({ a, b, juntos, racha });
    }
  }
  return resumen;
}

export function notasDeEquipos(
  jugadores: JugadorEquilibrio[],
  primero: number[],
  segundo: number[],
  companeros: CompaneroResumen[],
): string[] {
  const porId = new Map(jugadores.map((jugador) => [jugador.id, jugador]));
  const lado = new Map<number, Lado>();
  for (const id of primero) lado.set(id, 0);
  for (const id of segundo) lado.set(id, 1);
  const candidatas: { texto: string; racha: number; juntos: number }[] = [];
  for (const companero of companeros) {
    const jugadorA = porId.get(companero.a);
    const jugadorB = porId.get(companero.b);
    if (!jugadorA || !jugadorB) continue;
    if (lado.get(companero.a) == null || lado.get(companero.a) === lado.get(companero.b)) continue;
    const texto = textoNota(jugadorA, jugadorB, companero);
    if (!texto) continue;
    candidatas.push({ texto, racha: companero.racha, juntos: companero.juntos });
  }
  candidatas.sort((a, b) => b.racha - a.racha || b.juntos - a.juntos || (a.texto < b.texto ? -1 : 1));
  return candidatas.slice(0, MAX_NOTAS).map((candidata) => candidata.texto);
}

export function equilibrarEquipos(
  jugadores: JugadorEquilibrio[],
  historial: PartidoHistorial[] | null,
  semilla: number,
): ResultadoEquilibrio {
  const unicos = deduplicar(jugadores);
  if (!puedeGenerarAutomaticamente(unicos.length)) return { ok: false, motivo: 'tamano' };

  const companeros = historial ? resumirCompaneros(historial, unicos.map((jugador) => jugador.id)) : [];
  const viables = listarViables(buscar(unicos, companeros));
  if (!Number.isInteger(semilla) || semilla < 0 || semilla >= viables.length) {
    return { ok: false, motivo: 'semilla', total: viables.length };
  }
  const elegido = viables[semilla];
  const primero = idsDe(elegido.lado, 0);
  const segundo = idsDe(elegido.lado, 1);
  return {
    ok: true,
    indice: semilla + 1,
    total: viables.length,
    primero,
    segundo,
    notas: notasDeEquipos(unicos, primero, segundo, companeros),
    avisos: avisosDePlantilla(unicos),
    companeros,
  };
}

function deduplicar(jugadores: JugadorEquilibrio[]): JugadorEquilibrio[] {
  const vistos = new Set<number>();
  const unicos: JugadorEquilibrio[] = [];
  for (const jugador of jugadores) {
    if (vistos.has(jugador.id)) continue;
    vistos.add(jugador.id);
    unicos.push(jugador);
  }
  return unicos;
}

function ladoEn(equipos: number[][], id: number): number | null {
  for (let indice = 0; indice < equipos.length; indice += 1) {
    if (equipos[indice].includes(id)) return indice;
  }
  return null;
}

function textoNota(a: JugadorEquilibrio, b: JugadorEquilibrio, companero: CompaneroResumen): string | null {
  if (typeof a.nombre !== 'string' || typeof b.nombre !== 'string') return null;
  const orden = a.nombre.localeCompare(b.nombre, 'es') || a.id - b.id;
  const [primero, segundo] = orden <= 0 ? [a, b] : [b, a];
  const nombres = `${primero.nombre} y ${segundo.nombre}`;
  if (companero.racha >= 2) {
    return `${nombres}, rivales: jugaron juntos los últimos ${companero.racha} partidos`;
  }
  if (companero.juntos >= 3) {
    return `${nombres}, rivales: jugaron juntos en ${companero.juntos} de los últimos partidos`;
  }
  return null;
}

function puestoDe(posicion: Posicion | null): (typeof ORDEN_PUESTOS)[number] {
  if (posicion == null || !esPosicion(posicion)) return 'flex';
  return posicion;
}

function gruposDe(
  jugadores: JugadorEquilibrio[],
  ordenar: (grupo: JugadorEquilibrio[]) => JugadorEquilibrio[],
): Map<string, JugadorEquilibrio[]> {
  const grupos = new Map<string, JugadorEquilibrio[]>(ORDEN_PUESTOS.map((puesto) => [puesto, []]));
  for (const jugador of jugadores) {
    grupos.get(puestoDe(jugador.posicion))!.push(jugador);
  }
  for (const puesto of ORDEN_PUESTOS) {
    grupos.set(puesto, ordenar(grupos.get(puesto) ?? []));
  }
  return grupos;
}

function porNivelEId(grupo: JugadorEquilibrio[]): JugadorEquilibrio[] {
  return [...grupo].sort((a, b) => valorNivel(b.nivel) - valorNivel(a.nivel) || a.id - b.id);
}

function barajar(grupo: JugadorEquilibrio[], rng: () => number): JugadorEquilibrio[] {
  const copia = [...grupo];
  for (let i = copia.length - 1; i > 0; i -= 1) {
    const destino = Math.floor(rng() * (i + 1));
    const actual = copia[i];
    copia[i] = copia[destino];
    copia[destino] = actual;
  }
  return copia;
}

function mulberry32(semilla: number): () => number {
  let estado = semilla >>> 0;
  return () => {
    estado = (estado + 0x6D2B79F5) | 0;
    let t = Math.imul(estado ^ (estado >>> 15), 1 | estado);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function asignarSerpiente(grupos: Map<string, JugadorEquilibrio[]>, ladoInicial: Lado): Map<number, Lado> {
  const lado = new Map<number, Lado>();
  let siguiente: Lado = ladoInicial;
  for (const puesto of ORDEN_PUESTOS) {
    for (const jugador of grupos.get(puesto) ?? []) {
      lado.set(jugador.id, siguiente);
      siguiente = siguiente === 0 ? 1 : 0;
    }
  }
  return lado;
}

function costeDe(
  lado: Map<number, Lado>,
  jugadores: JugadorEquilibrio[],
  companeros: CompaneroResumen[],
): number {
  let sumaRosa = 0;
  let sumaAmarillo = 0;
  for (const jugador of jugadores) {
    const valor = valorNivel(jugador.nivel);
    if (lado.get(jugador.id) === 0) sumaRosa += valor;
    else sumaAmarillo += valor;
  }
  let penalizacion = 0;
  for (const companero of companeros) {
    if (lado.get(companero.a) !== lado.get(companero.b)) continue;
    penalizacion += companero.juntos * PESO_PARTIDO_JUNTOS;
    if (companero.racha >= 3) penalizacion += PESO_RACHA_TRES;
  }
  return Math.abs(sumaRosa - sumaAmarillo) * PESO_NIVEL + penalizacion;
}

function escalar(
  salida: Map<number, Lado>,
  jugadores: JugadorEquilibrio[],
  companeros: CompaneroResumen[],
): Map<number, Lado> {
  const actual = new Map(salida);
  const porPuesto = new Map<string, number[]>();
  for (const jugador of jugadores) {
    const puesto = puestoDe(jugador.posicion);
    const lista = porPuesto.get(puesto) ?? [];
    lista.push(jugador.id);
    porPuesto.set(puesto, lista);
  }
  for (const lista of porPuesto.values()) lista.sort((a, b) => a - b);

  let mejorCoste = costeDe(actual, jugadores, companeros);
  let cambio = true;
  while (cambio) {
    cambio = false;
    let mejorA = -1;
    let mejorB = -1;
    let mejor = mejorCoste;
    for (const ids of porPuesto.values()) {
      const enRosa = ids.filter((id) => actual.get(id) === 0);
      const enAmarillo = ids.filter((id) => actual.get(id) === 1);
      for (const a of enRosa) {
        for (const b of enAmarillo) {
          actual.set(a, 1);
          actual.set(b, 0);
          const coste = costeDe(actual, jugadores, companeros);
          if (coste < mejor) {
            mejor = coste;
            mejorA = a;
            mejorB = b;
          }
          actual.set(a, 0);
          actual.set(b, 1);
        }
      }
    }
    if (mejorA !== -1) {
      actual.set(mejorA, 1);
      actual.set(mejorB, 0);
      mejorCoste = mejor;
      cambio = true;
    }
  }
  return actual;
}

function clavePrimero(lado: Map<number, Lado>): string {
  return [...lado.entries()]
    .filter(([, valor]) => valor === 0)
    .map(([id]) => id)
    .sort((a, b) => a - b)
    .join(',');
}

type Candidato = { lado: Map<number, Lado>; coste: number; clave: string };

function buscar(jugadores: JugadorEquilibrio[], companeros: CompaneroResumen[]): Candidato[] {
  const salidas: Map<number, Lado>[] = [
    asignarSerpiente(gruposDe(jugadores, porNivelEId), 0),
  ];
  for (let reinicio = 1; reinicio <= REINICIOS; reinicio += 1) {
    const rng = mulberry32(reinicio * 0x9E3779B1);
    const grupos = gruposDe(jugadores, (grupo) => barajar(grupo, rng));
    const ladoInicial: Lado = rng() < 0.5 ? 0 : 1;
    salidas.push(asignarSerpiente(grupos, ladoInicial));
  }
  return salidas.map((salida) => {
    const lado = orientar(escalar(salida, jugadores, companeros));
    return { lado, coste: costeDe(lado, jugadores, companeros), clave: clavePrimero(lado) };
  });
}

/** El jugador de id más bajo queda en el primer equipo, para no gastar una propuesta en cambiar solo de lado. */
function orientar(lado: Map<number, Lado>): Map<number, Lado> {
  let minimo = Infinity;
  let ladoMinimo: Lado = 0;
  for (const [id, valor] of lado) {
    if (id < minimo) {
      minimo = id;
      ladoMinimo = valor;
    }
  }
  if (ladoMinimo === 0) return lado;
  const volteado = new Map<number, Lado>();
  for (const [id, valor] of lado) volteado.set(id, valor === 0 ? 1 : 0);
  return volteado;
}

function listarViables(opciones: Candidato[]): Candidato[] {
  const vistos = new Set<string>();
  const unicos: Candidato[] = [];
  for (const opcion of opciones) {
    if (vistos.has(opcion.clave)) continue;
    vistos.add(opcion.clave);
    unicos.push(opcion);
  }
  unicos.sort((a, b) => a.coste - b.coste || (a.clave < b.clave ? -1 : a.clave > b.clave ? 1 : 0));
  const mejor = unicos[0]?.coste ?? 0;
  return unicos.filter((opcion) => opcion.coste <= mejor + TOLERANCIA_COSTE).slice(0, MAX_PROPUESTAS);
}

function idsDe(lado: Map<number, Lado>, valor: Lado): number[] {
  return [...lado.entries()]
    .filter(([, ladoJugador]) => ladoJugador === valor)
    .map(([id]) => id)
    .sort((a, b) => a - b);
}
