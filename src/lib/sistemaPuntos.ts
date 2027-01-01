export type SistemaPuntos = {
  puntos_victoria: number;
  puntos_empate: number;
  puntos_derrota: number;
};

export const PUNTOS_POR_DEFECTO: SistemaPuntos = {
  puntos_victoria: 3,
  puntos_empate: 2,
  puntos_derrota: 1,
};

export const PUNTOS_CLASICO: SistemaPuntos = {
  puntos_victoria: 3,
  puntos_empate: 1,
  puntos_derrota: 0,
};

/** Marcador de los grupos que ya existían (p. ej. Litoral). No es un preset de alta. */
export const PUNTOS_CALCULO_ACTUAL: SistemaPuntos = {
  puntos_victoria: 5,
  puntos_empate: 2,
  puntos_derrota: 1,
};

export const PRESETS_SISTEMA_PUNTOS = [
  {
    id: 'futbolegas',
    etiqueta: 'Futbolegas «3 · 2 · 1»',
    sistema: PUNTOS_POR_DEFECTO,
  },
  {
    id: 'clasico',
    etiqueta: 'Clásico «3 · 1 · 0»',
    sistema: PUNTOS_CLASICO,
  },
] as const;

export type PresetSistemaPuntosId = (typeof PRESETS_SISTEMA_PUNTOS)[number]['id'] | 'personalizado';

/** Orden real de `clasificacion`: puntos DESC, jugados DESC, nombre ASC. */
export const CRITERIOS_DESEMPATE_CLASIFICACION = [
  'Más puntos.',
  'Si hay empate a puntos, más partidos jugados.',
  'Si también coinciden los partidos jugados, el nombre en orden alfabético.',
] as const;

function enteroNoNegativo(valor: unknown): number | null {
  const n = typeof valor === 'number' ? valor : typeof valor === 'string' ? Number(valor) : NaN;
  if (!Number.isInteger(n) || n < 0 || n > 20) return null;
  return n;
}

export function parseSistemaPuntos(body: unknown):
  | { ok: true; value: SistemaPuntos }
  | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Datos no válidos' };
  const fila = body as Record<string, unknown>;
  const victoria = enteroNoNegativo(fila.puntos_victoria);
  const empate = enteroNoNegativo(fila.puntos_empate);
  const derrota = enteroNoNegativo(fila.puntos_derrota);
  if (victoria == null || empate == null || derrota == null) {
    return { ok: false, error: 'Los puntos tienen que ser números enteros entre 0 y 20' };
  }
  return {
    ok: true,
    value: { puntos_victoria: victoria, puntos_empate: empate, puntos_derrota: derrota },
  };
}

export function sistemasPuntosIguales(a: SistemaPuntos, b: SistemaPuntos): boolean {
  return a.puntos_victoria === b.puntos_victoria
    && a.puntos_empate === b.puntos_empate
    && a.puntos_derrota === b.puntos_derrota;
}

export function presetDeSistema(sistema: SistemaPuntos): PresetSistemaPuntosId {
  const encontrado = PRESETS_SISTEMA_PUNTOS.find((preset) => sistemasPuntosIguales(preset.sistema, sistema));
  return encontrado?.id ?? 'personalizado';
}

export function sistemaDePreset(id: PresetSistemaPuntosId, actual: SistemaPuntos): SistemaPuntos {
  if (id === 'personalizado') return actual;
  return PRESETS_SISTEMA_PUNTOS.find((preset) => preset.id === id)?.sistema ?? PUNTOS_POR_DEFECTO;
}

export function textoSistemaPuntos(sistema: SistemaPuntos): string {
  return `Victoria ${sistema.puntos_victoria} · Empate ${sistema.puntos_empate} · Derrota ${sistema.puntos_derrota}`;
}

export function textoPuntosGanados(puntos: number): string {
  return `+${puntos}`;
}

export function puntosDeResultado(
  goles1: number,
  goles2: number,
  sistema: SistemaPuntos,
): { equipo1: number; equipo2: number } {
  if (goles1 === goles2) {
    return { equipo1: sistema.puntos_empate, equipo2: sistema.puntos_empate };
  }
  if (goles1 > goles2) {
    return { equipo1: sistema.puntos_victoria, equipo2: sistema.puntos_derrota };
  }
  return { equipo1: sistema.puntos_derrota, equipo2: sistema.puntos_victoria };
}

export function ejemploSistemaPuntos(sistema: SistemaPuntos): {
  victoria: string;
  empate: string;
  derrota: string;
} {
  const victoria = puntosDeResultado(3, 1, sistema);
  const empate = puntosDeResultado(2, 2, sistema);
  return {
    victoria: `Si un equipo gana 3-1, cada titular de ese lado suma ${victoria.equipo1} y el otro ${victoria.equipo2}.`,
    empate: `Si empatan 2-2, cada titular suma ${empate.equipo1}.`,
    derrota: `Si pierde 1-3, cada titular de ese lado suma ${sistema.puntos_derrota}.`,
  };
}

export function sistemaPuntosCambio(actual: SistemaPuntos, siguiente: SistemaPuntos): boolean {
  return !sistemasPuntosIguales(actual, siguiente);
}

export function claveAvisoSistemaPuntos(userId: string, grupoId: number): string {
  return `futbolegas.avisoSistemaPuntos.${userId}.${grupoId}`;
}

export function textoAvisoSistemaPuntos(sistema: SistemaPuntos, temporadaNombre: string): string {
  return `Nuevo sistema de puntos: ${textoSistemaPuntos(sistema)}. La clasificación de la ${temporadaNombre} se ha recalculado.`;
}
