import { expect, test } from '@playwright/test';
import { AdministracionPage } from './pageobjects/AdministracionPage';
import { EncuestaPage } from './pageobjects/EncuestaPage';
import { SuperadminEncuestaPage } from './pageobjects/SuperadminEncuestaPage';
import { irA } from './helpers/irA';

async function webDisponible(page: EncuestaPage['page']) {
  const url = `${(process.env.WEB_BASE_URL || 'http://localhost:6301').replace(/\/$/, '')}/encuesta`;
  try {
    const respuesta = await page.request.get(url, { timeout: 5000 });
    return respuesta.ok();
  } catch {
    return false;
  }
}

async function loginSuperadmin(page: EncuestaPage['page']) {
  const email = process.env.TEST_SUPERADMIN_EMAIL || 'superadmin@futbolegas.com';
  const password = process.env.TEST_SUPERADMIN_PASSWORD || 'password123';
  const administracion = new AdministracionPage(page);
  await irA(page, '/login');
  await administracion.login(email, password);
  await expect(page, 'El superadmin sale de /login').not.toHaveURL(/\/login/);
}

function ipDePrueba() {
  return `encuesta-e2e-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
}

async function conIp(page: EncuestaPage['page'], ip: string) {
  await page.setExtraHTTPHeaders({ 'x-real-ip': ip });
}

test('la encuesta se completa por el camino de organizador y el de solo juego', async ({ page }) => {
  const encuesta = new EncuestaPage(page);
  test.skip(!(await webDisponible(page)), 'La web comercial no está en marcha en el puerto 6301');
  await conIp(page, ipDePrueba());

  const marcaOrg = `org-${Date.now()}`;
  const emailOrg = `encuesta-org-${Date.now()}@example.com`;
  const marcaJuego = `juego-${Date.now()}`;

  await test.step('el organizador recorre las 9 preguntas y llega a gracias', async () => {
    await encuesta.goto();
    await encuesta.isReady();
    await expect(page.getByTestId('duracionEncuesta'), 'La portada indica 2 minutos y 9 preguntas').toHaveText('2 minutos · 9 preguntas');
    await encuesta.empezarEncuesta();

    await page.getByTestId('opcionFrecuencia-cada_semana').click();
    await expect(page.getByTestId('preguntaRol'), 'Tras la frecuencia aparece el rol').toBeVisible();
    await page.getByTestId('opcionRol-organizo').click();
    await expect(page.getByTestId('preguntaTamano'), 'Tras el rol aparece el tamaño').toBeVisible();
    await page.getByTestId('opcionTamano-entre_10_15').click();
    await expect(page.getByTestId('preguntaOrganizacion'), 'Tras el tamaño aparece la organización').toBeVisible();
    await expect(encuesta.progreso, 'El organizador ve 9 preguntas').toHaveText('4 de 9');

    await page.getByTestId('chipOrganizacion-whatsapp').click();
    await page.getByTestId('chipOrganizacion-otra').click();
    await page.getByTestId('inputOtraApp').fill('App de prueba');
    await encuesta.siguiente.click();

    await page.getByTestId('chipUtil-apuntarse').click();
    await page.getByTestId('chipUtil-equipos').click();
    await encuesta.siguiente.click();

    await page.getByTestId('precioBarato-0_10').click();
    await page.getByTestId('precioCaro-20_30').click();
    await page.getByTestId('precioDemasiadoCaro-mas_50').click();
    await encuesta.siguiente.click();

    await page.getByTestId('opcionCrearia-si').click();
    await page.getByTestId('inputPorqueCrearia').fill(marcaOrg);
    await encuesta.siguiente.click();

    await page.getByTestId('inputMejoras').fill(marcaOrg);
    await encuesta.siguiente.click();

    await page.getByTestId('inputEmailEncuesta').fill(emailOrg);
    await page.getByTestId('checkConsentimientoEncuesta').check();
    await encuesta.siguiente.click();

    await expect(encuesta.gracias, 'Tras enviar aparece ¡Gracias!').toBeVisible();
    await expect(encuesta.probarDemo, 'En gracias está Probar la demo').toBeVisible();
    await expect(encuesta.compartir, 'En gracias está Compartir la encuesta').toBeVisible();
  });

  await test.step('quien solo juega salta precios y ve la pregunta del organizador', async () => {
    await encuesta.goto();
    await encuesta.isReady();
    await encuesta.empezarEncuesta();

    await page.getByTestId('opcionFrecuencia-de_vez_en_cuando').click();
    await page.getByTestId('opcionRol-juego').click();
    await page.getByTestId('opcionTamano-menos_10').click();
    await expect(encuesta.progreso, 'Quien solo juega ve 8 preguntas').toHaveText('4 de 8');

    await page.getByTestId('chipOrganizacion-excel').click();
    await encuesta.siguiente.click();
    await page.getByTestId('chipUtil-cola').click();
    await encuesta.siguiente.click();

    await expect(page.getByTestId('preguntaPagaria'), 'El salto muestra si el organizador pagaría').toBeVisible();
    await expect(page.getByTestId('preguntaPrecios'), 'No aparecen los rangos de precio').toHaveCount(0);
    await page.getByTestId('opcionPagaria-quiza').click();
    await page.getByTestId('inputPorquePagaria').fill(marcaJuego);
    await encuesta.siguiente.click();

    await encuesta.saltar.click();
    await expect(page.getByTestId('preguntaEmail'), 'Saltar en mejoras lleva al email').toBeVisible();
    await encuesta.saltar.click();

    await expect(encuesta.gracias, 'El camino de solo juego también termina en ¡Gracias!').toBeVisible();
  });

  await test.step('el superadmin ve las respuestas creadas por el test', async () => {
    await loginSuperadmin(page);
    const resultados = new SuperadminEncuestaPage(page);
    await resultados.goto();
    await resultados.isReady();
    await expect(resultados.exportar, 'Hay botón para exportar CSV').toBeVisible();
    await expect(page.getByTestId('listaMejoras'), 'La sugerencia del organizador aparece en la lista').toContainText(marcaOrg);
    await expect(page.getByTestId('listaPorquePagaria'), 'El porqué de quien solo juega aparece en la lista').toContainText(marcaJuego);
    await expect(page.getByTestId('tablaEmailsEncuesta'), 'El email del test está en la tabla').toContainText(emailOrg);
  });
});

test('un email repetido muestra gracias y no crea otra respuesta', async ({ page }) => {
  const encuesta = new EncuestaPage(page);
  test.skip(!(await webDisponible(page)), 'La web comercial no está en marcha en el puerto 6301');
  const email = `encuesta-dup-${Date.now()}@example.com`;
  const primera = `primera-${Date.now()}`;
  const segunda = `segunda-${Date.now()}`;

  const enviarJuego = async (marca: string) => {
    await encuesta.goto();
    await encuesta.isReady();
    await encuesta.empezarEncuesta();
    await page.getByTestId('opcionFrecuencia-cada_semana').click();
    await page.getByTestId('opcionRol-juego').click();
    await page.getByTestId('opcionTamano-menos_10').click();
    await page.getByTestId('chipOrganizacion-whatsapp').click();
    await encuesta.siguiente.click();
    await page.getByTestId('chipUtil-cola').click();
    await encuesta.siguiente.click();
    await page.getByTestId('opcionPagaria-si').click();
    await encuesta.siguiente.click();
    await page.getByTestId('inputMejoras').fill(marca);
    await encuesta.siguiente.click();
    await page.getByTestId('inputEmailEncuesta').fill(email);
    await expect(page.getByTestId('avisoEmailRepetido'), 'El aviso de email repetido está bajo el campo').toBeVisible();
    await page.getByTestId('checkConsentimientoEncuesta').check();
    await encuesta.siguiente.click();
    await expect(encuesta.gracias, 'El envío, también el repetido, termina en ¡Gracias!').toBeVisible();
  };

  await test.step('la primera respuesta con el email se guarda', async () => {
    await conIp(page, ipDePrueba());
    await enviarJuego(primera);
  });

  await test.step('el segundo envío con el mismo email también muestra gracias', async () => {
    await conIp(page, ipDePrueba());
    await enviarJuego(segunda);
  });

  await test.step('solo queda la primera respuesta de ese email', async () => {
    await loginSuperadmin(page);
    const resultados = new SuperadminEncuestaPage(page);
    await resultados.goto();
    await resultados.isReady();
    await expect(page.getByTestId('listaMejoras'), 'Sigue la primera sugerencia').toContainText(primera);
    await expect(page.getByTestId('listaMejoras'), 'La segunda sugerencia no se guardó').not.toContainText(segunda);
    await expect(page.getByTestId('tablaEmailsEncuesta').getByTestId('emailEncuesta').filter({ hasText: email }), 'El email aparece una sola vez').toHaveCount(1);
  });
});

test('al empezar, si la conexión ya llegó al límite, no abre las preguntas', async ({ page, request }) => {
  const encuesta = new EncuestaPage(page);
  test.skip(!(await webDisponible(page)), 'La web comercial no está en marcha en el puerto 6301');
  const ip = ipDePrueba();
  const cuerpo = {
    frecuencia: 'cada_semana',
    rol: 'juego',
    tamano: 'menos_10',
    organizacion: ['whatsapp'],
    util: ['cola'],
    organizadorPagaria: 'si',
  };

  await test.step('tres envíos desde la misma conexión agotan el tope', async () => {
    for (let i = 0; i < 3; i += 1) {
      const respuesta = await request.post(`${encuesta.urlBase()}/api/encuesta`, {
        headers: { 'x-real-ip': ip, 'content-type': 'application/json' },
        data: cuerpo,
      });
      expect(respuesta.ok(), `El envío ${i + 1} de 3 tiene que aceptarse`).toBeTruthy();
    }
  });

  await test.step('Empezar muestra el aviso y no la primera pregunta', async () => {
    await conIp(page, ip);
    await encuesta.goto();
    await encuesta.isReady();
    await encuesta.empezar.click();
    await expect(page.getByTestId('avisoLimiteEncuesta'), 'El aviso de límite es el texto acordado').toHaveText(
      'Desde esta conexión ya se ha respondido varias veces hoy. Si compartís wifi, prueba con los datos del móvil',
    );
    await expect(page.getByTestId('preguntaFrecuencia'), 'No se abre la primera pregunta').toHaveCount(0);
  });
});

const TOKEN_RPC_DESARROLLO = 'futbolegas-encuesta-rpc-dev';

function credencialesAnon() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  return { url, key };
}

function hashIpPrueba() {
  return `${Date.now().toString(16)}${Math.floor(Math.random() * 1e12).toString(16)}`.padEnd(64, 'a').slice(0, 64);
}

function cuerpoRpc(ipHash: string, token: string | null) {
  const cuerpo: Record<string, unknown> = {
    p_frecuencia: 'cada_semana',
    p_rol: 'juego',
    p_tamano: 'menos_10',
    p_organizacion: ['whatsapp'],
    p_organizacion_otra: null,
    p_util: ['cola'],
    p_precio_barato: null,
    p_precio_caro: null,
    p_precio_demasiado_caro: null,
    p_crearia_grupo: null,
    p_crearia_grupo_porque: null,
    p_organizador_pagaria: 'si',
    p_organizador_pagaria_porque: null,
    p_mejoras: `rpc-${Date.now()}`,
    p_email: null,
    p_consentimiento: false,
    p_ip_hash: ipHash,
  };
  if (token !== null) cuerpo.p_token = token;
  return cuerpo;
}

test('el RPC de la encuesta acepta el token y rechaza uno incorrecto o ausente', async ({ request }) => {
  const { url, key } = credencialesAnon();
  test.skip(!url || !key, 'Faltan NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_ANON_KEY');
  const token = process.env.ENCUESTA_RPC_TOKEN?.trim() || TOKEN_RPC_DESARROLLO;
  const cabeceras = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };

  await test.step('con el token correcto el envío se guarda', async () => {
    const respuesta = await request.post(`${url}/rest/v1/rpc/enviar_encuesta_respuesta`, {
      headers: cabeceras,
      data: cuerpoRpc(hashIpPrueba(), token),
    });
    expect(respuesta.ok(), 'El RPC con token correcto tiene que aceptar el envío').toBeTruthy();
  });

  await test.step('un token incorrecto se rechaza', async () => {
    const respuesta = await request.post(`${url}/rest/v1/rpc/enviar_encuesta_respuesta`, {
      headers: cabeceras,
      data: cuerpoRpc(hashIpPrueba(), 'token-incorrecto'),
    });
    expect(respuesta.ok(), 'El RPC con token incorrecto no puede guardar').toBeFalsy();
    const cuerpo = await respuesta.json() as { message?: string };
    expect(cuerpo.message || '', 'El rechazo nombra el token').toContain('token de encuesta no válido');
  });

  await test.step('sin token el RPC se rechaza', async () => {
    const respuesta = await request.post(`${url}/rest/v1/rpc/enviar_encuesta_respuesta`, {
      headers: cabeceras,
      data: cuerpoRpc(hashIpPrueba(), null),
    });
    expect(respuesta.ok(), 'El RPC sin token no puede guardar').toBeFalsy();
  });

  await test.step('la comprobación de límite también exige el token', async () => {
    const sinToken = await request.post(`${url}/rest/v1/rpc/encuesta_limite_alcanzado`, {
      headers: cabeceras,
      data: { p_ip_hash: hashIpPrueba() },
    });
    expect(sinToken.ok(), 'El límite sin token no se puede consultar').toBeFalsy();

    const malo = await request.post(`${url}/rest/v1/rpc/encuesta_limite_alcanzado`, {
      headers: cabeceras,
      data: { p_ip_hash: hashIpPrueba(), p_token: 'token-incorrecto' },
    });
    expect(malo.ok(), 'El límite con token incorrecto no se puede consultar').toBeFalsy();

    const ok = await request.post(`${url}/rest/v1/rpc/encuesta_limite_alcanzado`, {
      headers: cabeceras,
      data: { p_ip_hash: hashIpPrueba(), p_token: token },
    });
    expect(ok.ok(), 'El límite con token correcto responde').toBeTruthy();
    expect(await ok.json(), 'Una IP nueva no está bloqueada').toBe(false);
  });
});

test('anon no puede leer ni insertar encuesta_respuestas por REST', async ({ request }) => {
  const { url, key } = credencialesAnon();
  test.skip(!url || !key, 'Faltan NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_ANON_KEY');
  const cabeceras = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
    Prefer: 'return=minimal',
  };

  await test.step('anon no puede hacer select directo', async () => {
    const respuesta = await request.get(`${url}/rest/v1/encuesta_respuestas?select=id`, {
      headers: cabeceras,
    });
    expect(respuesta.ok(), 'anon no puede leer la tabla de respuestas').toBeFalsy();
  });

  await test.step('anon no puede hacer insert directo', async () => {
    const respuesta = await request.post(`${url}/rest/v1/encuesta_respuestas`, {
      headers: cabeceras,
      data: {
        frecuencia: 'cada_semana',
        rol: 'juego',
        tamano: 'menos_10',
        organizacion: ['whatsapp'],
        util: ['cola'],
        organizador_pagaria: 'si',
        ip_hash: hashIpPrueba(),
      },
    });
    expect(respuesta.ok(), 'anon no puede insertar en la tabla de respuestas').toBeFalsy();
  });
});
