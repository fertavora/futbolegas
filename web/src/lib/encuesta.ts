export const ERROR_CAPTCHA_PERSONA =
  'No se pudo verificar que eres una persona. Inténtalo de nuevo.';

/** Con site key, Enviar y Saltar esperan el token. Sin clave, el captcha está omitido. */
export function captchaPendiente(siteKey: string, token: string): boolean {
  return siteKey.trim() !== '' && token.trim() === '';
}

export const FRECUENCIAS = [
  { id: 'cada_semana', etiqueta: 'Cada semana' },
  { id: 'cada_dos_semanas', etiqueta: 'Cada dos semanas' },
  { id: 'una_vez_al_mes', etiqueta: 'Una vez al mes' },
  { id: 'de_vez_en_cuando', etiqueta: 'De vez en cuando' },
] as const;

export const ROLES = [
  { id: 'organizo', etiqueta: 'Organizo' },
  { id: 'juego', etiqueta: 'Juego' },
  { id: 'ambas', etiqueta: 'Las dos cosas' },
] as const;

export const TAMANOS = [
  { id: 'menos_10', etiqueta: 'Menos de 10' },
  { id: 'entre_10_15', etiqueta: 'Entre 10 y 15' },
  { id: 'entre_16_20', etiqueta: 'Entre 16 y 20' },
  { id: 'mas_20', etiqueta: 'Más de 20' },
] as const;

export const ORGANIZACION = [
  { id: 'whatsapp', etiqueta: 'Grupo de WhatsApp' },
  { id: 'excel', etiqueta: 'Excel o Google Sheets' },
  { id: 'otra', etiqueta: 'Otra app' },
  { id: 'nada', etiqueta: 'Nada en concreto' },
] as const;

export const UTILES = [
  { id: 'apuntarse', etiqueta: 'Apuntarse a cada partido' },
  { id: 'cola', etiqueta: 'Titulares y suplentes en cola' },
  { id: 'equipos', etiqueta: 'Equipos nuevos y equilibrados en cada partido' },
  { id: 'clasificacion', etiqueta: 'Clasificación individual y temporadas con campeón' },
  { id: 'campos', etiqueta: 'Campos en el mapa' },
  { id: 'avisos', etiqueta: 'Avisos push' },
] as const;

export const PRECIOS = [
  { id: 'menos_15', etiqueta: 'Menos de 15 €' },
  { id: '15_24', etiqueta: '15–24 €' },
  { id: '25_34', etiqueta: '25–34 €' },
  { id: '35_49', etiqueta: '35–49 €' },
  { id: '50_mas', etiqueta: '50 € o más' },
] as const;

export const SUBPASOS_PRECIO = 3;

export const SI_QUIZA_NO = [
  { id: 'si', etiqueta: 'Sí' },
  { id: 'quiza', etiqueta: 'Quizá' },
  { id: 'no', etiqueta: 'No' },
] as const;

export type FrecuenciaId = (typeof FRECUENCIAS)[number]['id'];
export type RolId = (typeof ROLES)[number]['id'];
export type TamanoId = (typeof TAMANOS)[number]['id'];
export type OrganizacionId = (typeof ORGANIZACION)[number]['id'];
export type UtilId = (typeof UTILES)[number]['id'];
export type PrecioId = (typeof PRECIOS)[number]['id'];
export type SiQuizaNoId = (typeof SI_QUIZA_NO)[number]['id'];

export type PasoId =
  | 'frecuencia'
  | 'rol'
  | 'tamano'
  | 'organizacion'
  | 'util'
  | 'precios'
  | 'crearia'
  | 'pagaria'
  | 'mejoras'
  | 'email';

export type RespuestasEncuesta = {
  frecuencia: FrecuenciaId | null;
  rol: RolId | null;
  tamano: TamanoId | null;
  organizacion: OrganizacionId[];
  organizacionOtra: string;
  util: UtilId[];
  precioBarato: PrecioId | null;
  precioCaro: PrecioId | null;
  precioDemasiadoCaro: PrecioId | null;
  creariaGrupo: SiQuizaNoId | null;
  creariaGrupoPorque: string;
  organizadorPagaria: SiQuizaNoId | null;
  organizadorPagariaPorque: string;
  mejoras: string;
  email: string;
  consentimiento: boolean;
};

export const RESPUESTAS_VACIAS: RespuestasEncuesta = {
  frecuencia: null,
  rol: null,
  tamano: null,
  organizacion: [],
  organizacionOtra: '',
  util: [],
  precioBarato: null,
  precioCaro: null,
  precioDemasiadoCaro: null,
  creariaGrupo: null,
  creariaGrupoPorque: '',
  organizadorPagaria: null,
  organizadorPagariaPorque: '',
  mejoras: '',
  email: '',
  consentimiento: false,
};

const IDS_FRECUENCIA = new Set<string>(FRECUENCIAS.map((item) => item.id));
const IDS_ROL = new Set<string>(ROLES.map((item) => item.id));
const IDS_TAMANO = new Set<string>(TAMANOS.map((item) => item.id));
const IDS_ORGANIZACION = new Set<string>(ORGANIZACION.map((item) => item.id));
const IDS_UTIL = new Set<string>(UTILES.map((item) => item.id));
const IDS_PRECIO = new Set<string>(PRECIOS.map((item) => item.id));
const IDS_SI = new Set<string>(SI_QUIZA_NO.map((item) => item.id));

export function pasosDe(rol: RolId | null): PasoId[] {
  const comunes: PasoId[] = ['frecuencia', 'rol', 'tamano', 'organizacion', 'util'];
  if (rol === 'juego') return [...comunes, 'pagaria', 'mejoras', 'email'];
  return [...comunes, 'precios', 'crearia', 'mejoras', 'email'];
}

export function totalPreguntas(rol: RolId | null): number {
  return pasosDe(rol).length;
}

export function pasoOpcional(paso: PasoId): boolean {
  return paso === 'mejoras' || paso === 'email';
}

export function avanceAutomatico(paso: PasoId): boolean {
  return paso === 'frecuencia' || paso === 'rol' || paso === 'tamano' || paso === 'precios';
}

export function precioConocido(id: unknown): id is PrecioId {
  return typeof id === 'string' && IDS_PRECIO.has(id);
}

export function ordenPrecio(id: PrecioId): number {
  return PRECIOS.findIndex((item) => item.id === id);
}

export function precioPorDebajo(id: PrecioId, minimo: PrecioId | null): boolean {
  if (!minimo) return false;
  return ordenPrecio(id) < ordenPrecio(minimo);
}

export function preciosCoherentes(
  barato: PrecioId,
  caro: PrecioId,
  demasiado: PrecioId,
): boolean {
  const ordenBarato = ordenPrecio(barato);
  const ordenCaro = ordenPrecio(caro);
  const ordenDemasiado = ordenPrecio(demasiado);
  return ordenBarato >= 0 && ordenCaro >= 0 && ordenDemasiado >= 0
    && ordenCaro >= ordenBarato
    && ordenDemasiado >= ordenCaro;
}

export function progresoRestaurado(guardado: {
  indice: number;
  subpasoPrecio?: number;
  respuestas: Partial<RespuestasEncuesta>;
}): { indice: number; subpasoPrecio: number; respuestas: RespuestasEncuesta } {
  const respuestas = sanearRespuestas(guardado.respuestas);
  const pasos = pasosDe(respuestas.rol);
  let indice = Number.isInteger(guardado.indice) ? guardado.indice : 0;
  if (indice < 0) indice = 0;
  if (indice >= pasos.length) indice = Math.max(pasos.length - 1, 0);

  let subpasoPrecio = guardado.subpasoPrecio === 2 || guardado.subpasoPrecio === 3
    ? guardado.subpasoPrecio
    : 1;
  if (!respuestas.precioBarato) subpasoPrecio = 1;
  else if (!respuestas.precioCaro) subpasoPrecio = subpasoPrecio === 1 ? 1 : 2;

  const indicePrecios = pasos.indexOf('precios');
  if (indicePrecios >= 0 && indice > indicePrecios && !puedeAvanzar('precios', respuestas, SUBPASOS_PRECIO)) {
    indice = indicePrecios;
    if (!respuestas.precioBarato) subpasoPrecio = 1;
    else if (!respuestas.precioCaro) subpasoPrecio = 2;
    else subpasoPrecio = 3;
  }

  return { indice, subpasoPrecio, respuestas };
}

export function sanearRespuestas(parcial: Partial<RespuestasEncuesta>): RespuestasEncuesta {
  const siguientes = { ...RESPUESTAS_VACIAS, ...parcial };
  if (!precioConocido(siguientes.precioBarato)) siguientes.precioBarato = null;
  if (!precioConocido(siguientes.precioCaro)) siguientes.precioCaro = null;
  if (!precioConocido(siguientes.precioDemasiadoCaro)) siguientes.precioDemasiadoCaro = null;
  if (siguientes.precioBarato && siguientes.precioCaro
    && ordenPrecio(siguientes.precioCaro) < ordenPrecio(siguientes.precioBarato)) {
    siguientes.precioCaro = null;
    siguientes.precioDemasiadoCaro = null;
  } else if (siguientes.precioCaro && siguientes.precioDemasiadoCaro
    && ordenPrecio(siguientes.precioDemasiadoCaro) < ordenPrecio(siguientes.precioCaro)) {
    siguientes.precioDemasiadoCaro = null;
  }
  return siguientes;
}

export function conPrecioBarato(respuestas: RespuestasEncuesta, id: PrecioId): RespuestasEncuesta {
  const siguientes = { ...respuestas, precioBarato: id };
  if (siguientes.precioCaro && ordenPrecio(siguientes.precioCaro) < ordenPrecio(id)) {
    siguientes.precioCaro = null;
    siguientes.precioDemasiadoCaro = null;
  }
  return siguientes;
}

export function conPrecioCaro(respuestas: RespuestasEncuesta, id: PrecioId): RespuestasEncuesta {
  const siguientes = { ...respuestas, precioCaro: id };
  if (siguientes.precioDemasiadoCaro && ordenPrecio(siguientes.precioDemasiadoCaro) < ordenPrecio(id)) {
    siguientes.precioDemasiadoCaro = null;
  }
  return siguientes;
}

function idsUnicos<T extends string>(valores: unknown, permitidos: Set<string>): T[] | null {
  if (!Array.isArray(valores) || valores.length < 1) return null;
  const vistos = new Set<string>();
  const salida: T[] = [];
  for (const valor of valores) {
    if (typeof valor !== 'string' || !permitidos.has(valor) || vistos.has(valor)) return null;
    vistos.add(valor);
    salida.push(valor as T);
  }
  return salida;
}

function textoOpcional(valor: unknown, max: number): string | null | undefined {
  if (valor == null) return null;
  if (typeof valor !== 'string') return undefined;
  const limpio = valor.trim();
  if (!limpio) return null;
  if (limpio.length > max) return undefined;
  return limpio;
}

export function emailValido(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
}

export type PayloadEncuesta = {
  frecuencia: FrecuenciaId;
  rol: RolId;
  tamano: TamanoId;
  organizacion: OrganizacionId[];
  organizacionOtra: string | null;
  util: UtilId[];
  precioBarato: PrecioId | null;
  precioCaro: PrecioId | null;
  precioDemasiadoCaro: PrecioId | null;
  creariaGrupo: SiQuizaNoId | null;
  creariaGrupoPorque: string | null;
  organizadorPagaria: SiQuizaNoId | null;
  organizadorPagariaPorque: string | null;
  mejoras: string | null;
  email: string | null;
  consentimiento: boolean;
};

export function validarPayload(cuerpo: unknown): { ok: true; data: PayloadEncuesta } | { ok: false; error: string } {
  if (!cuerpo || typeof cuerpo !== 'object') return { ok: false, error: 'Faltan respuestas' };
  const raw = cuerpo as Record<string, unknown>;

  if (typeof raw.frecuencia !== 'string' || !IDS_FRECUENCIA.has(raw.frecuencia)) {
    return { ok: false, error: 'Indica cada cuánto jugáis' };
  }
  if (typeof raw.rol !== 'string' || !IDS_ROL.has(raw.rol)) {
    return { ok: false, error: 'Indica qué haces en el grupo' };
  }
  if (typeof raw.tamano !== 'string' || !IDS_TAMANO.has(raw.tamano)) {
    return { ok: false, error: 'Indica cuántos sois' };
  }

  const organizacion = idsUnicos<OrganizacionId>(raw.organizacion, IDS_ORGANIZACION);
  if (!organizacion) return { ok: false, error: 'Indica cómo os organizáis' };
  const util = idsUnicos<UtilId>(raw.util, IDS_UTIL);
  if (!util) return { ok: false, error: 'Indica qué te resultaría más útil' };

  const organizacionOtra = textoOpcional(raw.organizacionOtra, 200);
  if (organizacionOtra === undefined) return { ok: false, error: 'El nombre de la otra app es demasiado largo' };
  const mejoras = textoOpcional(raw.mejoras, 2000);
  if (mejoras === undefined) return { ok: false, error: 'El texto de mejoras es demasiado largo' };

  const emailBruto = textoOpcional(raw.email, 254);
  if (emailBruto === undefined) return { ok: false, error: 'El email no es válido' };
  const email = emailBruto ? emailBruto.toLowerCase() : null;
  const consentimiento = raw.consentimiento === true;
  if (email) {
    if (!emailValido(email)) return { ok: false, error: 'El email no es válido' };
    if (!consentimiento) return { ok: false, error: 'Marca el consentimiento para dejar el email' };
  }

  const rol = raw.rol as RolId;
  if (rol === 'juego') {
    if (typeof raw.organizadorPagaria !== 'string' || !IDS_SI.has(raw.organizadorPagaria)) {
      return { ok: false, error: 'Indica si crees que tu organizador pagaría' };
    }
    const porque = textoOpcional(raw.organizadorPagariaPorque, 1000);
    if (porque === undefined) return { ok: false, error: 'El texto es demasiado largo' };
    return {
      ok: true,
      data: {
        frecuencia: raw.frecuencia as FrecuenciaId,
        rol,
        tamano: raw.tamano as TamanoId,
        organizacion,
        organizacionOtra,
        util,
        precioBarato: null,
        precioCaro: null,
        precioDemasiadoCaro: null,
        creariaGrupo: null,
        creariaGrupoPorque: null,
        organizadorPagaria: raw.organizadorPagaria as SiQuizaNoId,
        organizadorPagariaPorque: porque,
        mejoras,
        email,
        consentimiento: Boolean(email),
      },
    };
  }

  if (typeof raw.precioBarato !== 'string' || !IDS_PRECIO.has(raw.precioBarato)
    || typeof raw.precioCaro !== 'string' || !IDS_PRECIO.has(raw.precioCaro)
    || typeof raw.precioDemasiadoCaro !== 'string' || !IDS_PRECIO.has(raw.precioDemasiadoCaro)) {
    return { ok: false, error: 'Indica los tres rangos de precio' };
  }
  if (!preciosCoherentes(
    raw.precioBarato as PrecioId,
    raw.precioCaro as PrecioId,
    raw.precioDemasiadoCaro as PrecioId,
  )) {
    return { ok: false, error: 'Los rangos de precio no son coherentes' };
  }
  if (typeof raw.creariaGrupo !== 'string' || !IDS_SI.has(raw.creariaGrupo)) {
    return { ok: false, error: 'Indica si crearías tu grupo' };
  }
  const porque = textoOpcional(raw.creariaGrupoPorque, 1000);
  if (porque === undefined) return { ok: false, error: 'El texto es demasiado largo' };

  return {
    ok: true,
    data: {
      frecuencia: raw.frecuencia as FrecuenciaId,
      rol,
      tamano: raw.tamano as TamanoId,
      organizacion,
      organizacionOtra,
      util,
      precioBarato: raw.precioBarato as PrecioId,
      precioCaro: raw.precioCaro as PrecioId,
      precioDemasiadoCaro: raw.precioDemasiadoCaro as PrecioId,
      creariaGrupo: raw.creariaGrupo as SiQuizaNoId,
      creariaGrupoPorque: porque,
      organizadorPagaria: null,
      organizadorPagariaPorque: null,
      mejoras,
      email,
      consentimiento: Boolean(email),
    },
  };
}

export function puedeAvanzar(
  paso: PasoId,
  respuestas: RespuestasEncuesta,
  subpasoPrecio = SUBPASOS_PRECIO,
): boolean {
  switch (paso) {
    case 'frecuencia':
      return respuestas.frecuencia != null;
    case 'rol':
      return respuestas.rol != null;
    case 'tamano':
      return respuestas.tamano != null;
    case 'organizacion':
      return respuestas.organizacion.length > 0;
    case 'util':
      return respuestas.util.length > 0;
    case 'precios':
      if (subpasoPrecio <= 1) return precioConocido(respuestas.precioBarato);
      if (subpasoPrecio === 2) return precioConocido(respuestas.precioCaro);
      return Boolean(
        precioConocido(respuestas.precioBarato)
        && precioConocido(respuestas.precioCaro)
        && precioConocido(respuestas.precioDemasiadoCaro)
        && preciosCoherentes(
          respuestas.precioBarato,
          respuestas.precioCaro,
          respuestas.precioDemasiadoCaro,
        ),
      );
    case 'crearia':
      return respuestas.creariaGrupo != null;
    case 'pagaria':
      return respuestas.organizadorPagaria != null;
    case 'mejoras':
      return true;
    case 'email': {
      const email = respuestas.email.trim();
      if (!email) return true;
      return emailValido(email) && respuestas.consentimiento;
    }
    default:
      return false;
  }
}

export function payloadDesdeRespuestas(respuestas: RespuestasEncuesta): unknown {
  return {
    frecuencia: respuestas.frecuencia,
    rol: respuestas.rol,
    tamano: respuestas.tamano,
    organizacion: respuestas.organizacion,
    organizacionOtra: respuestas.organizacionOtra,
    util: respuestas.util,
    precioBarato: respuestas.precioBarato,
    precioCaro: respuestas.precioCaro,
    precioDemasiadoCaro: respuestas.precioDemasiadoCaro,
    creariaGrupo: respuestas.creariaGrupo,
    creariaGrupoPorque: respuestas.creariaGrupoPorque,
    organizadorPagaria: respuestas.organizadorPagaria,
    organizadorPagariaPorque: respuestas.organizadorPagariaPorque,
    mejoras: respuestas.mejoras,
    email: respuestas.email,
    consentimiento: respuestas.consentimiento,
  };
}
