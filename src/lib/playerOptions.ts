export const POSICIONES = ['defensa', 'mediocampista', 'delantero'] as const;
export const NIVELES = ['paquete', 'federado', 'leyenda'] as const;

export type Posicion = (typeof POSICIONES)[number];
export type Nivel = (typeof NIVELES)[number];

export function esPosicion(value: unknown): value is Posicion {
  return typeof value === 'string' && (POSICIONES as readonly string[]).includes(value);
}

export const POSICION_LABEL: Record<Posicion, string> = {
  defensa: 'Defensa',
  mediocampista: 'Mediocampista',
  delantero: 'Delantero',
};

export const NIVEL_LABEL: Record<Nivel, string> = {
  paquete: 'Paquete',
  federado: 'Federado',
  leyenda: 'Leyenda',
};

export type PerfilEditable = {
  nombre?: string;
  posicion_principal: Posicion | null;
  posicion_alternativa: Posicion | null;
  /** Ausente si el formulario no lo envía (nivel ya asignado, solo lectura). */
  nivel?: Nivel | null;
};

function parseChoice<T extends string>(
  value: unknown,
  allowed: readonly T[],
  label: string
): { ok: true; value: T | null } | { ok: false; error: string } {
  if (value === null || value === undefined || value === '') {
    return { ok: true, value: null };
  }
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    return { ok: false, error: `${label} no es válido` };
  }
  return { ok: true, value: value as T };
}

export function parsePerfilUpdate(body: unknown): { ok: true; value: PerfilEditable } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Datos no válidos' };
  }

  const record = body as Record<string, unknown>;
  if ('avatar_image' in record) {
    return { ok: false, error: 'La foto no se guarda en este formulario' };
  }
  if ('dorsal' in record || 'user_id' in record) {
    return { ok: false, error: 'El dorsal y la cuenta vinculada no se guardan en este formulario' };
  }

  let nombre: string | undefined;
  if ('nombre' in record) {
    if (typeof record.nombre !== 'string') {
      return { ok: false, error: 'El nombre no es válido' };
    }
    nombre = record.nombre.trim();
    if (!nombre || nombre.length > 255) {
      return { ok: false, error: 'El nombre no es válido' };
    }
  }

  const principal = parseChoice(record.posicion_principal, POSICIONES, 'La posición principal');
  if (!principal.ok) return principal;
  const alternativa = parseChoice(record.posicion_alternativa, POSICIONES, 'La posición alternativa');
  if (!alternativa.ok) return alternativa;

  let nivel: Nivel | null | undefined;
  if ('nivel' in record) {
    const parsedNivel = parseChoice(record.nivel, NIVELES, 'El nivel');
    if (!parsedNivel.ok) return parsedNivel;
    nivel = parsedNivel.value;
  }

  if (alternativa.value && !principal.value) {
    return { ok: false, error: 'Elige primero la posición principal' };
  }
  if (alternativa.value && principal.value && alternativa.value === principal.value) {
    return { ok: false, error: 'La posición alternativa tiene que ser distinta' };
  }

  return {
    ok: true,
    value: {
      ...(nombre ? { nombre } : {}),
      posicion_principal: principal.value,
      posicion_alternativa: alternativa.value,
      ...(nivel !== undefined ? { nivel } : {}),
    },
  };
}

/** Entero ≥ 0. El 0 es un dorsal válido y no se convierte en null. Vacío, null y no enteros no valen. */
function dorsalEntero(value: unknown): number | null {
  let dorsal: number;
  if (typeof value === 'number') {
    dorsal = value;
  } else if (typeof value === 'string' && value.trim() !== '') {
    dorsal = Number(value);
  } else {
    return null;
  }
  if (!Number.isInteger(dorsal) || dorsal < 0) return null;
  return dorsal;
}

export type JugadorAdminInput = {
  nombre: string;
  dorsal: number;
  posicion_principal: Posicion;
  posicion_alternativa: Posicion | null;
  nivel: Nivel;
};

export type JugadorAdminField =
  | 'nombre'
  | 'dorsal'
  | 'posicion_principal'
  | 'posicion_alternativa'
  | 'nivel';

export function parseJugadorAdmin(
  body: unknown,
): { ok: true; value: JugadorAdminInput } | { ok: false; error: string; field: JugadorAdminField } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Datos no válidos', field: 'nombre' };
  }

  const record = body as Record<string, unknown>;
  const nombre = typeof record.nombre === 'string' ? record.nombre.trim() : '';
  if (!nombre) {
    return { ok: false, error: 'El nombre es obligatorio', field: 'nombre' };
  }

  const dorsal = dorsalEntero(record.dorsal);
  if (dorsal === null) {
    return { ok: false, error: 'El dorsal no es válido', field: 'dorsal' };
  }

  const posicionPrincipal = record.posicion_principal;
  if (typeof posicionPrincipal !== 'string' || !POSICIONES.includes(posicionPrincipal as Posicion)) {
    return { ok: false, error: 'Elige la posición principal', field: 'posicion_principal' };
  }

  const posicionAlternativa = record.posicion_alternativa ?? null;
  if (
    posicionAlternativa !== null
    && (typeof posicionAlternativa !== 'string' || !POSICIONES.includes(posicionAlternativa as Posicion))
  ) {
    return { ok: false, error: 'La posición alternativa no es válida', field: 'posicion_alternativa' };
  }
  if (posicionAlternativa && posicionAlternativa === posicionPrincipal) {
    return { ok: false, error: 'La posición alternativa tiene que ser distinta', field: 'posicion_alternativa' };
  }

  const nivel = record.nivel;
  if (typeof nivel !== 'string' || !NIVELES.includes(nivel as Nivel)) {
    return { ok: false, error: 'Elige el nivel', field: 'nivel' };
  }

  return {
    ok: true,
    value: {
      nombre,
      dorsal,
      posicion_principal: posicionPrincipal as Posicion,
      posicion_alternativa: posicionAlternativa as Posicion | null,
      nivel: nivel as Nivel,
    },
  };
}
