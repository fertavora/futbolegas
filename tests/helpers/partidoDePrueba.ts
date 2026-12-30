import { expect, type Page } from '@playwright/test';
import { nowInLeagueTimezone } from '@/lib/dateUtils';

type Temporada = { id: number; fecha_inicio: string; fecha_fin: string | null; grupo_id: number };

function cubreFecha(temporada: Pick<Temporada, 'fecha_inicio' | 'fecha_fin'>, dia: string): boolean {
  if (dia < temporada.fecha_inicio) return false;
  return temporada.fecha_fin == null || dia <= temporada.fecha_fin;
}
type Equipo = { id: number };

let secuenciaFecha = 0;
let sesionDePruebaCache: { valor: SesionDePrueba; expiraEn: number } | null = null;

type SesionDePrueba = {
  access_token: string;
  expires_in?: number;
};

function urlSupabase(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) throw new Error('Falta NEXT_PUBLIC_SUPABASE_URL para el cleanup');
  return url.replace(/\/$/, '');
}

function claveAnon(): string {
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!key) throw new Error('Falta NEXT_PUBLIC_SUPABASE_ANON_KEY para el cleanup');
  return key;
}

function textoSeguro(body: string): string {
  return body
    .replace(/sb_[A-Za-z0-9_]+/g, '[redacted]')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[redacted]')
    .slice(0, 300);
}

export async function sesionDePrueba(): Promise<SesionDePrueba> {
  if (sesionDePruebaCache && sesionDePruebaCache.expiraEn > Date.now() + 30_000) {
    return sesionDePruebaCache.valor;
  }

  const email = process.env.TEST_USER_EMAIL;
  const password = process.env.TEST_USER_PASSWORD;
  if (!email || !password) {
    throw new Error('Faltan TEST_USER_EMAIL o TEST_USER_PASSWORD para borrar con la sesión de prueba');
  }

  const key = claveAnon();
  const res = await fetch(`${urlSupabase()}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.text();
  if (!res.ok) {
    throw new Error(`No se pudo abrir la sesión de cleanup (${res.status} ${textoSeguro(body)})`);
  }

  const data = JSON.parse(body) as SesionDePrueba;
  if (!data.access_token) throw new Error('La sesión de cleanup no devolvió access token');
  sesionDePruebaCache = {
    valor: data,
    expiraEn: Date.now() + (data.expires_in ?? 3600) * 1000,
  };
  return data;
}

async function tokenDePrueba(): Promise<string> {
  return (await sesionDePrueba()).access_token;
}

async function leerIds(table: string, filtro: string, token: string): Promise<number[]> {
  const key = claveAnon();
  const res = await fetch(`${urlSupabase()}/rest/v1/${table}?select=id&${filtro}`, {
    headers: { apikey: key, Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`No se pudo leer ${table} (${res.status} ${textoSeguro(body)})`);
  const rows = JSON.parse(body) as { id: number }[];
  return rows.map((row) => row.id);
}

async function borrarConRepresentacion(table: string, filtro: string, token: string): Promise<unknown[]> {
  const key = claveAnon();
  const res = await fetch(`${urlSupabase()}/rest/v1/${table}?${filtro}`, {
    method: 'DELETE',
    headers: {
      apikey: key,
      Authorization: `Bearer ${token}`,
      Prefer: 'return=representation',
      Accept: 'application/json',
    },
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`Cleanup ${table} falló (${res.status} ${textoSeguro(body)})`);
  if (!body) return [];
  const rows = JSON.parse(body) as unknown;
  if (!Array.isArray(rows)) throw new Error(`Cleanup ${table} no devolvió la lista de filas borradas`);
  return rows;
}

async function eliminarYComprobar(table: string, filtro: string) {
  const token = await tokenDePrueba();
  const antes = await leerIds(table, filtro, token);
  if (antes.length === 0) return;

  const borradas = await borrarConRepresentacion(table, filtro, token);
  const despues = await leerIds(table, filtro, token);
  if (despues.length > 0 || borradas.length < antes.length) {
    throw new Error(
      `Cleanup ${table} no borró las filas (${antes.length} antes, ${borradas.length} en la respuesta, ${despues.length} después)`,
    );
  }
}

export async function borrarFila(table: string, id: number) {
  if (table === 'partidos') {
    await eliminarYComprobar('alineaciones', `partido_id=eq.${id}`);
  }
  await eliminarYComprobar(table, `id=eq.${id}`);
}

export async function borrarPartidosDesde(dia: string) {
  const ids = await leerIds('partidos', `fecha=gte.${dia}`, await tokenDePrueba());
  for (const id of ids) {
    await eliminarYComprobar('alineaciones', `partido_id=eq.${id}`);
  }
  if (ids.length > 0) {
    await eliminarYComprobar('partidos', `id=in.(${ids.join(',')})`);
  }
}

export function headersSupabase(): Record<string, string> {
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
    Prefer: 'return=representation',
  };
}

// Escrituras de la suite. El anon key ya no pasa la RLS: solo el admin.
export async function headersAdmin(): Promise<Record<string, string>> {
  return {
    ...headersSupabase(),
    Authorization: `Bearer ${await tokenDePrueba()}`,
  };
}

/**
 * Kickoff on the first day of the season (or earlier today, if the season
 * started today). Later matches stay as último partido while this row exists.
 * `intento` and a per-process counter move the clock so two tests in the same
 * second do not repeat partidos.fecha. The result stays inside the season.
 */
export function fechaPasadaEnTemporada(
  temporada: Pick<Temporada, 'fecha_inicio' | 'fecha_fin'>,
  intento = 0,
): string {
  const ahora = nowInLeagueTimezone();
  const hoy = ahora.slice(0, 10);
  const [hora, minuto, segundo] = ahora.slice(11, 19).split(':').map(Number);
  const ahoraSeg = hora * 3600 + minuto * 60 + segundo;

  let dia = temporada.fecha_inicio;
  if (temporada.fecha_fin && dia > temporada.fecha_fin) dia = temporada.fecha_fin;
  if (dia > hoy) dia = hoy;

  const tope = dia === hoy ? Math.max(ahoraSeg, 1) : 86400;
  secuenciaFecha += 1;
  const tick = Math.floor(Date.now() / 1000) + secuenciaFecha * 29 + intento * 17 + process.pid;
  const segundos = (8 * 3600 + tick) % tope;
  const hh = String(Math.floor(segundos / 3600)).padStart(2, '0');
  const mm = String(Math.floor((segundos % 3600) / 60)).padStart(2, '0');
  const ss = String(segundos % 60).padStart(2, '0');
  return `${dia}T${hh}:${mm}:${ss}`;
}

export async function equiposYTemporadaActual(page: Page): Promise<{
  equipo1Id: number;
  equipo2Id: number;
  temporada: Temporada;
}> {
  const equiposRes = await page.request.get('/api/equipos');
  expect(equiposRes.ok(), 'El listado de equipos debe responder OK').toBeTruthy();
  const equipos = (await equiposRes.json()).data as Equipo[];
  expect(equipos.length, 'Hacen falta dos equipos para el partido de prueba').toBeGreaterThanOrEqual(2);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const temporadasRes = await fetch(
    `${url}/rest/v1/temporadas?select=id,fecha_inicio,fecha_fin,grupo_id,grupos!inner(slug)&grupos.slug=eq.ex-compis-uni&order=fecha_inicio.desc`,
    { headers: await headersAdmin() },
  );
  const temporadasBody = await temporadasRes.text();
  expect(temporadasRes.ok, `El listado de temporadas debe responder OK (${temporadasRes.status} ${temporadasBody})`).toBeTruthy();
  const temporadas = JSON.parse(temporadasBody) as Temporada[];
  const hoy = nowInLeagueTimezone().slice(0, 10);
  const temporada = temporadas.find((item) => item.fecha_fin == null)
    ?? temporadas.find((item) => cubreFecha(item, hoy));
  expect(temporada, 'Debe haber una temporada activa').toBeTruthy();

  return {
    equipo1Id: equipos[0].id,
    equipo2Id: equipos[1].id,
    temporada: temporada!,
  };
}

function assertFechaDePrueba(fecha: string, temporada: Pick<Temporada, 'fecha_inicio' | 'fecha_fin'>) {
  expect(fecha.slice(0, 10) >= temporada.fecha_inicio, 'La fecha del partido debe caer dentro de la temporada').toBeTruthy();
  expect(cubreFecha(temporada, fecha.slice(0, 10)), 'La fecha del partido no puede pasar del fin de temporada').toBeTruthy();
  expect(fecha < nowInLeagueTimezone(), 'La fecha del partido de prueba debe ser anterior a ahora').toBeTruthy();
}

async function crearConFechaLibre<T>(
  temporada: Pick<Temporada, 'fecha_inicio' | 'fecha_fin'>,
  crear: (fecha: string) => Promise<{ status: number; body: string; value?: T }>,
): Promise<T> {
  let ultimoError = '';
  for (let intento = 0; intento < 12; intento += 1) {
    const fecha = fechaPasadaEnTemporada(temporada, intento);
    assertFechaDePrueba(fecha, temporada);
    const res = await crear(fecha);
    if (res.status === 409 || res.body.includes('23505')) {
      ultimoError = res.body;
      continue;
    }
    expect(res.status >= 200 && res.status < 300, `El partido de prueba debe crearse (${res.status} ${res.body})`).toBeTruthy();
    return res.value as T;
  }
  throw new Error(`No hubo una fecha libre dentro de la temporada (${ultimoError})`);
}

export async function crearPartidoDePrueba(page: Page): Promise<{
  id: number;
  fecha: string;
  equipo1Id: number;
  equipo2Id: number;
  temporadaId: number;
}> {
  const { equipo1Id, equipo2Id, temporada } = await equiposYTemporadaActual(page);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  return crearConFechaLibre(temporada, async (fecha) => {
    const res = await fetch(`${url}/rest/v1/partidos`, {
      method: 'POST',
      headers: await headersAdmin(),
      body: JSON.stringify({
        fecha,
        temporada_id: temporada.id,
        grupo_id: temporada.grupo_id,
        equipo1_id: equipo1Id,
        equipo2_id: equipo2Id,
      }),
    });
    const body = await res.text();
    if (!res.ok) return { status: res.status, body };
    const [partido] = JSON.parse(body);
    return {
      status: res.status,
      body,
      value: { id: partido.id, fecha, equipo1Id, equipo2Id, temporadaId: temporada.id },
    };
  });
}

export async function crearPartidoEnTemporada(page: Page): Promise<{ id: number; fecha: string }> {
  const { temporada } = await equiposYTemporadaActual(page);
  return crearConFechaLibre(temporada, async (fecha) => {
    const res = await page.context().request.post('/api/partidos', { data: { date: fecha } });
    const body = await res.text();
    if (!res.ok()) return { status: res.status(), body };
    const data = JSON.parse(body) as { id: number }[];
    return { status: res.status(), body, value: { id: data[0].id, fecha } };
  });
}
