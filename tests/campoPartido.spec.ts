import { expect, test, type Page } from '@playwright/test';
import { lineasDelCampo } from '@/lib/campoPartido';
import { borrarFila, equiposYTemporadaActual, fechaPasadaEnTemporada, headersAdmin } from './helpers/partidoDePrueba';
import { PartidoDetallePage } from './pageobjects';

type JugadorPrueba = {
  id: number;
  dorsal: number;
  posicion_principal: string | null;
};

type PartidoDePrueba = {
  id: number;
  equipo1Id: number;
  equipo2Id: number;
};

type Caja = {
  id: number;
  mitad: string | null;
  x: number;
  y: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
};

type Marco = {
  mitad: string | null;
  x: number;
  y: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
};

const VIEWPORTS = [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
] as const;

const POSICIONES_CICLO = ['delantero', 'mediocampista', 'defensa', null] as const;
const TOLERANCIA_PX = 1;

function partes(iso: string): [number, number, number, number, number, number] {
  const completo = iso.includes('T') ? iso : `${iso}T00:00:00`;
  const [dia, hora] = completo.split('T');
  const [anio, mes, diaNum] = dia.split('-').map(Number);
  const [hh, mm, ss] = hora.split(':').map(Number);
  return [anio, mes, diaNum, hh || 0, mm || 0, ss || 0];
}

function desdeUtc(anio: number, mes: number, dia: number, hh: number, mm: number, ss: number): string {
  const fecha = new Date(Date.UTC(anio, mes - 1, dia, hh, mm, ss));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${fecha.getUTCFullYear()}-${pad(fecha.getUTCMonth() + 1)}-${pad(fecha.getUTCDate())}T${pad(fecha.getUTCHours())}:${pad(fecha.getUTCMinutes())}:${pad(fecha.getUTCSeconds())}`;
}

function sumarSegundos(iso: string, segundos: number): string {
  const [anio, mes, dia, hh, mm, ss] = partes(iso);
  return desdeUtc(anio, mes, dia, hh, mm, ss + segundos);
}

function contiene(exterior: Marco, interior: Caja, tolerancia = TOLERANCIA_PX): boolean {
  return interior.x >= exterior.x - tolerancia
    && interior.y >= exterior.y - tolerancia
    && interior.right <= exterior.right + tolerancia
    && interior.bottom <= exterior.bottom + tolerancia;
}

function seSolapan(a: Caja, b: Caja): boolean {
  const ancho = Math.min(a.right, b.right) - Math.max(a.x, b.x);
  const alto = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
  return ancho > TOLERANCIA_PX && alto > TOLERANCIA_PX;
}

function filasVisuales(cajas: Caja[]): number[][] {
  const ordenadas = [...cajas].sort((a, b) => a.y - b.y || a.x - b.x);
  const filas: Caja[][] = [];
  for (const caja of ordenadas) {
    const ultima = filas.at(-1);
    if (!ultima || Math.abs(caja.y - ultima[0].y) > 16) filas.push([caja]);
    else ultima.push(caja);
  }
  return filas.map((fila) => fila.sort((a, b) => a.x - b.x).map((caja) => caja.id));
}

async function crearJugadores(cantidad: number, dorsalBase: number): Promise<JugadorPrueba[]> {
  const marca = dorsalBase;
  const pedidos = Array.from({ length: cantidad }, (_, indice) => ({
    nombre: `Campo ${marca} nombre largo ${indice + 1}`,
    dorsal: dorsalBase + indice,
    posicion_principal: POSICIONES_CICLO[indice % POSICIONES_CICLO.length],
  }));
  const respuesta = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL!}/rest/v1/jugadores`, {
    method: 'POST',
    headers: await headersAdmin(),
    body: JSON.stringify(pedidos),
  });
  const body = await respuesta.text();
  expect(respuesta.ok, `Los jugadores de prueba deben crearse (${respuesta.status} ${body.slice(0, 180)})`).toBeTruthy();
  const filas = JSON.parse(body) as { id: number; dorsal: number }[];
  return filas.map((fila) => {
    const pedido = pedidos.find((candidato) => candidato.dorsal === fila.dorsal);
    expect(pedido, 'La fila creada corresponde a un dorsal del test').toBeTruthy();
    return {
      id: fila.id,
      dorsal: fila.dorsal,
      posicion_principal: pedido!.posicion_principal,
    };
  });
}

async function crearPartidoJugado(page: Page): Promise<PartidoDePrueba> {
  const { equipo1Id, equipo2Id, temporada } = await equiposYTemporadaActual(page);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  let ultimo = '';
  for (let intento = 0; intento < 12; intento += 1) {
    const fecha = intento === 0
      ? fechaPasadaEnTemporada(temporada)
      : sumarSegundos(fechaPasadaEnTemporada(temporada, intento), intento);
    const respuesta = await fetch(`${url}/rest/v1/partidos`, {
      method: 'POST',
      headers: await headersAdmin(),
      body: JSON.stringify({
        fecha,
        temporada_id: temporada.id,
        equipo1_id: equipo1Id,
        equipo2_id: equipo2Id,
        equipo1_goles: 3,
        equipo2_goles: 1,
      }),
    });
    const body = await respuesta.text();
    if (respuesta.status === 409 || body.includes('23505')) {
      ultimo = body;
      continue;
    }
    expect(respuesta.ok, `El partido de prueba debe crearse (${respuesta.status} ${body.slice(0, 180)})`).toBeTruthy();
    const [partido] = JSON.parse(body) as { id: number }[];
    return { id: partido.id, equipo1Id, equipo2Id };
  }
  throw new Error(`No hubo una fecha libre para el partido (${ultimo.slice(0, 180)})`);
}

async function medirCampo(page: Page) {
  return page.evaluate(() => {
    const campo = document.querySelector('[data-testid="campo"]');
    if (!(campo instanceof HTMLElement)) return null;
    const marco = (elemento: Element) => {
      const caja = elemento.getBoundingClientRect();
      return {
        x: caja.x,
        y: caja.y,
        right: caja.right,
        bottom: caja.bottom,
        width: caja.width,
        height: caja.height,
      };
    };
    const campoBox = marco(campo);
    const jugadores = [...campo.querySelectorAll('[data-testid="jugador-campo"]')].map((elemento) => {
      const mitad = elemento.closest('[data-testid="campo-mitad"]');
      return {
        ...marco(elemento),
        id: Number(elemento.getAttribute('data-jugador-id')),
        mitad: mitad?.getAttribute('data-mitad') ?? null,
      };
    });
    const mitades = [...campo.querySelectorAll('[data-testid="campo-mitad"]')].map((elemento) => ({
      ...marco(elemento),
      mitad: elemento.getAttribute('data-mitad'),
    }));
    return { campo: campoBox, jugadores, mitades };
  });
}

test('los jugadores caben en su mitad del campo en móvil', async ({ page }) => {
  test.setTimeout(120_000);
  const dorsalBase = 20000 + (Date.now() % 30000);
  let partidoId = 0;
  let jugadores: JugadorPrueba[] = [];

  try {
    jugadores = await crearJugadores(19, dorsalBase);
    const equipo1 = jugadores.slice(0, 9);
    const equipo2 = jugadores.slice(9);
    const partido = await crearPartidoJugado(page);
    partidoId = partido.id;

    await test.step('la convocatoria guarda la posición principal', async () => {
      const alta = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL!}/rest/v1/alineaciones`, {
        method: 'POST',
        headers: await headersAdmin(),
        body: JSON.stringify([
          ...equipo1.map((jugador) => ({
            partido_id: partido.id,
            jugador_id: jugador.id,
            equipo_id: partido.equipo1Id,
            estado: 'titular',
          })),
          ...equipo2.map((jugador) => ({
            partido_id: partido.id,
            jugador_id: jugador.id,
            equipo_id: partido.equipo2Id,
            estado: 'titular',
          })),
        ]),
      });
      const altaBody = await alta.text();
      expect(alta.ok, `La convocatoria debe crearse (${alta.status} ${altaBody.slice(0, 180)})`).toBeTruthy();

      const lectura = await page.request.get(`/api/partidos/${partido.id}/alineaciones`);
      expect(lectura.ok(), 'El endpoint de alineaciones responde').toBeTruthy();
      const cuerpo = await lectura.json() as {
        data?: { alineaciones?: { jugador?: { id?: number; posicion_principal?: string | null } }[] };
      };
      const porId = new Map(jugadores.map((jugador) => [jugador.id, jugador.posicion_principal]));
      const recibidos = cuerpo.data?.alineaciones ?? [];
      expect(recibidos, 'Vuelven todas las fichas creadas por el test').toHaveLength(jugadores.length);
      for (const fila of recibidos) {
        const id = fila.jugador?.id;
        expect(id, 'Cada ficha trae el id del jugador').toEqual(expect.any(Number));
        expect(fila.jugador, 'Cada ficha trae posicion_principal').toHaveProperty('posicion_principal');
        expect(fila.jugador?.posicion_principal, 'La posición es la que guardó el test').toBe(porId.get(id!));
      }
    });

    const detalle = new PartidoDetallePage(page);

    for (const viewport of VIEWPORTS) {
      await test.step(`viewport ${viewport.width}×${viewport.height}`, async () => {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await detalle.goto(partido.id);
        await detalle.isReady();
        await expect(detalle.campo, 'Solo hay un campo en la ficha jugada').toHaveCount(1);
        await expect(detalle.jugadoresCampo, 'Están los titulares de los dos equipos').toHaveCount(jugadores.length);
        await detalle.campo.scrollIntoViewIfNeeded();

        const medida = await medirCampo(page);
        expect(medida, 'El campo está en el DOM').not.toBeNull();
        const { campo, jugadores: cajas, mitades } = medida!;
        expect(campo.height, 'El campo mantiene una altura mínima en móvil').toBeGreaterThanOrEqual(560);
        expect(mitades, 'El campo se parte en dos mitades').toHaveLength(2);

        const mitad1 = mitades.find((mitad) => mitad.mitad === '1');
        const mitad2 = mitades.find((mitad) => mitad.mitad === '2');
        expect(mitad1, 'La mitad superior existe').toBeTruthy();
        expect(mitad2, 'La mitad inferior existe').toBeTruthy();
        const medio = campo.y + campo.height / 2;
        expect(Math.abs(mitad1!.bottom - medio), 'La mitad superior llega al centro').toBeLessThanOrEqual(2);
        expect(Math.abs(mitad2!.y - medio), 'La mitad inferior arranca en el centro').toBeLessThanOrEqual(2);
        expect(Math.abs(mitad1!.height - mitad2!.height), 'Las dos mitades miden lo mismo').toBeLessThanOrEqual(2);

        const idsEquipo1 = new Set(equipo1.map((jugador) => jugador.id));
        for (const caja of cajas) {
          expect(caja.width, 'La ficha del jugador ocupa ancho').toBeGreaterThan(8);
          expect(caja.height, 'La ficha del jugador ocupa alto').toBeGreaterThan(8);
          const mitad = caja.mitad === '1' ? mitad1! : mitad2!;
          expect(contiene(campo, caja), 'La ficha queda dentro del campo').toBeTruthy();
          expect(contiene(mitad, caja), 'La ficha queda dentro de su mitad').toBeTruthy();
          expect(caja.mitad, 'El jugador pinta en la mitad de su equipo').toBe(idsEquipo1.has(caja.id) ? '1' : '2');
        }

        for (let i = 0; i < cajas.length; i += 1) {
          for (let j = i + 1; j < cajas.length; j += 1) {
            expect(
              seSolapan(cajas[i], cajas[j]),
              'Dos fichas del campo no se solapan',
            ).toBeFalsy();
          }
        }

        const arriba = cajas.filter((caja) => caja.mitad === '1');
        const abajo = cajas.filter((caja) => caja.mitad === '2');
        expect(filasVisuales(arriba), 'El equipo 1 pinta de atrás hacia el centro').toEqual(
          lineasDelCampo(equipo1, false).map((linea) => linea.map((jugador) => jugador.id)),
        );
        expect(filasVisuales(abajo), 'El equipo 2 pinta en espejo, con la línea atrasada abajo').toEqual(
          lineasDelCampo(equipo2, true).map((linea) => linea.map((jugador) => jugador.id)),
        );
      });
    }
  } finally {
    if (partidoId) await borrarFila('partidos', partidoId);
    for (const jugador of jugadores) {
      await borrarFila('jugadores', jugador.id);
    }
  }
});
