import { expect, test } from '@playwright/test';
import { nowInLeagueTimezone } from '@/lib/dateUtils';
import { aplicarSesion } from './helpers/sesionNavegador';
import { irA } from './helpers/irA';
import { borrarFila } from './helpers/partidoDePrueba';

type GrupoApi = { slug: string; rol: string | null };

function fechaFuturaUnica(): string {
  const ahora = nowInLeagueTimezone();
  const base = new Date(`${ahora.slice(0, 10)}T12:00:00`);
  base.setDate(base.getDate() + 24);
  const pad = (n: number) => String(n).padStart(2, '0');
  const segundos = Date.now() % 50;
  return `${base.getFullYear()}-${pad(base.getMonth() + 1)}-${pad(base.getDate())}T19:${pad(segundos)}:00`;
}

test('la tarjeta de inicio mantiene el slug aunque la cookie apunte a otro grupo', async ({ page }) => {
  const email = process.env.TEST_PLAYER_EMAIL || 'jugador1@futbolegas.com';
  const password = process.env.TEST_PLAYER_PASSWORD || 'password123';
  await aplicarSesion(page, email, password);

  let partidoId = 0;
  try {
    const gruposRes = await page.request.get('/api/grupos');
    expect(gruposRes.ok(), 'El listado de grupos responde').toBeTruthy();
    const grupos = ((await gruposRes.json()) as { data?: GrupoApi[] }).data ?? [];
    expect(grupos.length, 'La cuenta de prueba pertenece al menos a dos grupos').toBeGreaterThanOrEqual(2);

    const grupoActual = grupos.find((grupo) => grupo.rol === 'admin') ?? grupos[0];
    const slugActual = grupoActual.slug;
    const slugOtro = grupos.find((grupo) => grupo.slug !== slugActual)?.slug;
    expect(slugOtro, 'Hay un segundo slug distinto').toBeTruthy();

    await test.step('entrar al grupo deja la cookie y el storage en ese slug', async () => {
      await irA(page, `/g/${slugActual}`);
      await expect(page.getByTestId('proximoPartidoDiv').or(page.getByTestId('proximoPartidoVacio')), 'Inicio del grupo termina de cargar').toBeVisible({ timeout: 30000 });
      const cookie = (await page.context().cookies()).find((item) => item.name === 'futbolegas_grupo')?.value;
      expect(cookie, 'La cookie del grupo activo coincide con la URL').toBe(slugActual);
      const storage = await page.evaluate(() => window.localStorage.getItem('futbolegas_grupo'));
      expect(storage, 'El storage del grupo activo coincide con la URL').toBe(slugActual);
    });

    await test.step('crear un partido futuro si la tarjeta de inicio no está', async () => {
      if (await page.getByTestId('proximoPartidoDiv').count()) return;
      const alta = await page.request.post('/api/partidos', {
        data: { date: fechaFuturaUnica() },
        headers: { 'x-grupo-slug': slugActual },
      });
      expect(alta.ok(), 'El partido de prueba se crea en el grupo actual').toBeTruthy();
      const creado = await alta.json() as { id: number }[];
      partidoId = creado[0]?.id ?? 0;
      expect(partidoId, 'El alta devuelve el id del partido').toBeGreaterThan(0);
      await irA(page, `/g/${slugActual}`);
      await expect(page.getByTestId('proximoPartidoDiv'), 'La tarjeta del próximo partido aparece').toBeVisible({ timeout: 30000 });
    });

    await test.step('con la cookie en otro grupo, la tarjeta no cambia de slug', async () => {
      const href = await page.getByTestId('proximoPartidoDiv').getAttribute('href');
      expect(href, 'El enlace de la tarjeta incluye el slug del grupo abierto').toBe(`/g/${slugActual}/proximoPartido`);

      await page.context().addCookies([{
        name: 'futbolegas_grupo',
        value: slugOtro!,
        url: process.env.BASE_URL || 'http://localhost:6300',
        sameSite: 'Lax',
      }]);
      await page.evaluate((slug) => {
        document.cookie = `futbolegas_grupo=${slug}; path=/`;
        window.localStorage.setItem('futbolegas_grupo', slug);
      }, slugOtro);

      await page.getByTestId('proximoPartidoDiv').click();
      await expect(page, 'La vista del partido sigue en el grupo de la tarjeta').toHaveURL(new RegExp(`/g/${slugActual}/proximoPartido`));
      await expect(page.getByTestId('proximo-partido').or(page.getByTestId('proximo-partido-ficha')), 'La ficha del próximo partido carga').toBeVisible({ timeout: 30000 });
    });

    await test.step('si el partido tiene campo, la ficha lo muestra en las rutas con slug', async () => {
      const siguiente = await page.request.get('/api/partidos?filter=next', {
        headers: { 'x-grupo-slug': slugActual },
      });
      expect(siguiente.ok(), 'El próximo partido del grupo responde').toBeTruthy();
      const payload = await siguiente.json() as { data?: { id: number; campo?: unknown; campo_id?: number | null }[] };
      const partido = payload.data?.[0];
      if (!partido?.campo_id && !partido?.campo) return;

      await irA(page, `/g/${slugActual}/proximoPartido`);
      await expect(page.getByTestId('fila-campo-partido'), 'Próximo partido muestra el campo cuando el partido lo tiene').toBeVisible({ timeout: 20000 });

      await irA(page, `/g/${slugActual}/partidoDetalle/${partido.id}`);
      await expect(page.getByTestId('fila-campo-partido'), 'El detalle muestra el campo cuando el partido lo tiene').toBeVisible({ timeout: 20000 });
    });
  } finally {
    if (partidoId) await borrarFila('partidos', partidoId);
  }
});
