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

    await expect(encuesta.progreso, 'La pregunta de precios sigue siendo la 6 de 9').toHaveText('6 de 9');
    await expect(page.getByTestId('subpasoPrecios'), 'El primer subpaso de precio es 1/3').toHaveText('1/3');
    await page.getByTestId('precioBarato-menos_15').click();
    await expect(page.getByTestId('preguntaPrecioCaro'), 'Al tocar barato avanza solo al 2/3').toBeVisible();
    await page.getByTestId('precioCaro-25_34').click();
    await expect(page.getByTestId('preguntaPrecioDemasiadoCaro'), 'Al tocar caro avanza solo al 3/3').toBeVisible();
    await page.getByTestId('precioDemasiadoCaro-50_mas').click();
    await expect(page.getByTestId('preguntaCrearia'), 'Tras el 3/3 aparece si crearía el grupo').toBeVisible();

    await page.getByTestId('opcionCrearia-si').click();
    await page.getByTestId('inputPorqueCrearia').fill(marcaOrg);
    await encuesta.siguiente.click();

    await page.getByTestId('inputMejoras').fill(marcaOrg);
    await encuesta.siguiente.click();

    await page.getByTestId('inputEmailEncuesta').fill(emailOrg);
    await page.getByTestId('checkConsentimientoEncuesta').check();
    await encuesta.enviarCuandoListo();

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
    await expect(page.getByTestId('preguntaPrecioBarato'), 'No aparecen los rangos de precio').toHaveCount(0);
    await expect(page.getByTestId('subpasoPrecios'), 'Quien solo juega no ve los subpasos de precio').toHaveCount(0);
    await page.getByTestId('opcionPagaria-quiza').click();
    await page.getByTestId('inputPorquePagaria').fill(marcaJuego);
    await encuesta.siguiente.click();

    await encuesta.saltar.click();
    await expect(page.getByTestId('preguntaEmail'), 'Saltar en mejoras lleva al email').toBeVisible();
    await encuesta.saltarCuandoListo();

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

async function llegarAPrecios(page: EncuestaPage['page'], encuesta: EncuestaPage) {
  await encuesta.goto();
  await encuesta.isReady();
  await encuesta.empezarEncuesta();
  await page.getByTestId('opcionFrecuencia-cada_semana').click();
  await expect(page.getByTestId('preguntaRol'), 'Tras la frecuencia aparece el rol').toBeVisible();
  await page.getByTestId('opcionRol-organizo').click();
  await expect(page.getByTestId('preguntaTamano'), 'Tras el rol aparece el tamaño').toBeVisible();
  await page.getByTestId('opcionTamano-entre_10_15').click();
  await expect(page.getByTestId('preguntaOrganizacion'), 'Tras el tamaño aparece la organización').toBeVisible();
  await page.getByTestId('chipOrganizacion-whatsapp').click();
  await encuesta.siguiente.click();
  await page.getByTestId('chipUtil-apuntarse').click();
  await encuesta.siguiente.click();
  await expect(page.getByTestId('preguntaPrecioBarato'), 'Tras lo útil aparece el precio barato').toBeVisible();
}

test('los tres subpasos de precio avanzan solos, desactivan rangos y respetan atrás', async ({ page }) => {
  const encuesta = new EncuestaPage(page);
  test.skip(!(await webDisponible(page)), 'La web comercial no está en marcha en el puerto 6301');
  await conIp(page, ipDePrueba());

  await test.step('cada subpaso muestra 6 de 9 y avanza al tocar un rango', async () => {
    await llegarAPrecios(page, encuesta);
    await expect(encuesta.progreso, 'Los tres subpasos siguen en 6 de 9').toHaveText('6 de 9');
    await expect(page.getByTestId('subpasoPrecios'), 'Empieza en 1/3').toHaveText('1/3');
    await expect(page.getByTestId('preguntaPrecioBarato'), 'La primera pantalla pregunta por barato').toContainText('barato');
    await page.getByTestId('precioBarato-25_34').click();
    await expect(page.getByTestId('subpasoPrecios'), 'Tras barato pasa a 2/3').toHaveText('2/3');
    await expect(page.getByTestId('preguntaPrecioCaro'), 'La segunda pantalla pregunta por caro').toBeVisible();
  });

  await test.step('en caro quedan desactivados los rangos por debajo de barato', async () => {
    await expect(page.getByTestId('precioCaro-menos_15'), 'Menos de 15 € queda desactivado en caro').toBeDisabled();
    await expect(page.getByTestId('precioCaro-15_24'), '15–24 € queda desactivado en caro').toBeDisabled();
    await expect(page.getByTestId('precioCaro-25_34'), 'El mismo rango de barato sigue activo en caro').toBeEnabled();
    await page.getByTestId('precioCaro-25_34').click();
    await expect(page.getByTestId('subpasoPrecios'), 'Tras caro pasa a 3/3').toHaveText('3/3');
  });

  await test.step('en demasiado caro se permite el mismo rango y se desactivan los inferiores', async () => {
    await expect(page.getByTestId('precioDemasiadoCaro-15_24'), '15–24 € queda desactivado en demasiado caro').toBeDisabled();
    await expect(page.getByTestId('precioDemasiadoCaro-25_34'), 'El mismo rango de caro sigue activo').toBeEnabled();
    await page.getByTestId('precioDemasiadoCaro-35_49').click();
    await expect(page.getByTestId('preguntaCrearia'), 'Tras demasiado caro pasa a la pregunta siguiente').toBeVisible();
  });

  await test.step('atrás recorre los subpasos y al subir barato limpia lo incoherente', async () => {
    await encuesta.atras.click();
    await expect(page.getByTestId('subpasoPrecios'), 'Atrás desde crear grupo vuelve al 3/3').toHaveText('3/3');
    await encuesta.atras.click();
    await expect(page.getByTestId('subpasoPrecios'), 'Atrás entre subpasos vuelve al 2/3').toHaveText('2/3');
    await encuesta.atras.click();
    await expect(page.getByTestId('subpasoPrecios'), 'Atrás entre subpasos vuelve al 1/3').toHaveText('1/3');
    await page.getByTestId('precioBarato-35_49').click();
    await expect(page.getByTestId('preguntaPrecioCaro'), 'Al subir barato vuelve a preguntar caro').toBeVisible();
    await expect(page.getByTestId('precioCaro-25_34'), 'El caro anterior, ya incoherente, queda desactivado').toBeDisabled();
    await expect(encuesta.siguiente, 'Sin un caro coherente no se puede seguir').toBeDisabled();
    await expect(page.getByTestId('precioCaro-35_49'), 'El mismo rango nuevo de barato se puede elegir como caro').toBeEnabled();
  });
});

test('el servidor rechaza rangos de precio incoherentes o antiguos', async ({ page, request }) => {
  const encuesta = new EncuestaPage(page);
  test.skip(!(await webDisponible(page)), 'La web comercial no está en marcha en el puerto 6301');
  const base = {
    frecuencia: 'cada_semana',
    rol: 'organizo',
    tamano: 'entre_10_15',
    organizacion: ['whatsapp'],
    util: ['apuntarse'],
    creariaGrupo: 'si',
  };

  await test.step('validarPayload rechaza un caro por debajo de barato', async () => {
    const respuesta = await request.post(`${encuesta.urlBase()}/api/encuesta`, {
      headers: { 'x-real-ip': ipDePrueba(), 'content-type': 'application/json' },
      data: {
        ...base,
        precioBarato: '35_49',
        precioCaro: '15_24',
        precioDemasiadoCaro: '50_mas',
      },
    });
    expect(respuesta.status(), 'Un envío incoherente tiene que devolver 400').toBe(400);
    const cuerpo = await respuesta.json() as { error?: string };
    expect(cuerpo.error || '', 'El error nombra la coherencia').toContain('coherentes');
  });

  await test.step('validarPayload rechaza los ids antiguos', async () => {
    const respuesta = await request.post(`${encuesta.urlBase()}/api/encuesta`, {
      headers: { 'x-real-ip': ipDePrueba(), 'content-type': 'application/json' },
      data: {
        ...base,
        precioBarato: '0_10',
        precioCaro: '20_30',
        precioDemasiadoCaro: 'mas_50',
      },
    });
    expect(respuesta.status(), 'Los ids antiguos no se aceptan').toBe(400);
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
    await encuesta.enviarCuandoListo();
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

test('el RPC rechaza precios incoherentes y acepta los rangos nuevos', async ({ request }) => {
  const { url, key } = credencialesAnon();
  test.skip(!url || !key, 'Faltan NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_ANON_KEY');
  const token = process.env.ENCUESTA_RPC_TOKEN?.trim() || TOKEN_RPC_DESARROLLO;
  const cabeceras = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };
  const organizador = (precios: { barato: string; caro: string; demasiado: string }) => ({
    ...cuerpoRpc(hashIpPrueba(), token),
    p_rol: 'organizo',
    p_precio_barato: precios.barato,
    p_precio_caro: precios.caro,
    p_precio_demasiado_caro: precios.demasiado,
    p_crearia_grupo: 'si',
    p_organizador_pagaria: null,
    p_mejoras: `rpc-precio-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
  });

  await test.step('un caro por debajo de barato se rechaza', async () => {
    const respuesta = await request.post(`${url}/rest/v1/rpc/enviar_encuesta_respuesta`, {
      headers: cabeceras,
      data: organizador({ barato: '35_49', caro: '15_24', demasiado: '50_mas' }),
    });
    expect(respuesta.ok(), 'El RPC no puede guardar rangos incoherentes').toBeFalsy();
    const cuerpo = await respuesta.json() as { message?: string };
    expect(cuerpo.message || '', 'El rechazo nombra la coherencia').toContain('incoherentes');
  });

  await test.step('los ids antiguos se rechazan', async () => {
    const respuesta = await request.post(`${url}/rest/v1/rpc/enviar_encuesta_respuesta`, {
      headers: cabeceras,
      data: organizador({ barato: '0_10', caro: '20_30', demasiado: 'mas_50' }),
    });
    expect(respuesta.ok(), 'El RPC no puede guardar los ids antiguos').toBeFalsy();
  });

  await test.step('el mismo rango en los tres precios se acepta', async () => {
    const respuesta = await request.post(`${url}/rest/v1/rpc/enviar_encuesta_respuesta`, {
      headers: cabeceras,
      data: organizador({ barato: '25_34', caro: '25_34', demasiado: '25_34' }),
    });
    expect(respuesta.ok(), 'El mismo rango en barato, caro y demasiado caro es coherente').toBeTruthy();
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

async function mockTurnstilePendiente(page: EncuestaPage['page']) {
  await page.addInitScript(() => {
    const estado: {
      callback: ((token: string) => void) | null;
      expired: (() => void) | null;
      error: (() => void) | null;
    } = { callback: null, expired: null, error: null };
    (window as unknown as { __turnstileMock: typeof estado }).__turnstileMock = estado;
    window.turnstile = {
      render(el, options) {
        estado.callback = options.callback;
        estado.expired = options['expired-callback'] ?? null;
        estado.error = options['error-callback'] ?? null;
        el.replaceChildren();
        const marca = document.createElement('div');
        marca.textContent = 'captcha';
        marca.style.minHeight = '65px';
        marca.style.minWidth = '300px';
        el.appendChild(marca);
        return 'widget-mock';
      },
      reset() {},
      remove() {},
    };
  });
  await page.route('https://challenges.cloudflare.com/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
  });
}

async function dispararTurnstile(
  page: EncuestaPage['page'],
  evento: 'token' | 'expired' | 'error',
  token = 'token-prueba',
) {
  await page.evaluate(({ evento: tipo, token: valor }) => {
    const mock = (window as unknown as {
      __turnstileMock?: {
        callback: ((token: string) => void) | null;
        expired: (() => void) | null;
        error: (() => void) | null;
      };
    }).__turnstileMock;
    if (tipo === 'token') mock?.callback?.(valor);
    if (tipo === 'expired') mock?.expired?.();
    if (tipo === 'error') mock?.error?.();
  }, { evento, token });
}

async function llegarAEmail(page: EncuestaPage['page'], encuesta: EncuestaPage) {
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
  await encuesta.saltar.click();
  await expect(page.getByTestId('preguntaEmail'), 'Tras saltar mejoras aparece el email').toBeVisible();
}

test('con captcha activo, Enviar y Saltar esperan el token y no envían antes', async ({ page }) => {
  const encuesta = new EncuestaPage(page);
  test.skip(!(await webDisponible(page)), 'La web comercial no está en marcha en el puerto 6301');
  await conIp(page, ipDePrueba());
  await mockTurnstilePendiente(page);

  let envios = 0;
  page.on('request', (peticion) => {
    if (peticion.method() === 'POST' && peticion.url().includes('/api/encuesta')) envios += 1;
  });

  await test.step('en el email, sin token, Enviar y Saltar no mandan la encuesta', async () => {
    await llegarAEmail(page, encuesta);
    test.skip(await encuesta.turnstile.count() === 0, 'El captcha está omitido en este entorno');
    await expect(encuesta.turnstile, 'El widget de Turnstile se ve en el email').toBeVisible();
    await expect(encuesta.siguiente, 'Enviar espera el token del captcha').toBeDisabled();
    await expect(encuesta.siguiente, 'Enviar muestra Verificando… mientras falta el token').toHaveText('Verificando…');
    await expect(encuesta.saltar, 'Saltar espera el token del captcha').toBeDisabled();
    await expect(encuesta.saltar, 'Saltar muestra Verificando… mientras falta el token').toHaveText('Verificando…');
    expect(envios, 'Sin token no sale ningún POST a /api/encuesta').toBe(0);
  });

  await test.step('si el token caduca, vuelve a esperar uno nuevo', async () => {
    await dispararTurnstile(page, 'token');
    await expect(encuesta.siguiente, 'Con token, Enviar se habilita').toBeEnabled();
    await dispararTurnstile(page, 'expired');
    await expect(encuesta.siguiente, 'Al caducar el token, Enviar vuelve a esperar').toBeDisabled();
    await expect(encuesta.siguiente, 'Tras caducar, el botón sigue en Verificando…').toHaveText('Verificando…');
    expect(envios, 'La caducidad no envía la encuesta').toBe(0);
  });

  await test.step('si el captcha falla, muestra el aviso y deja reintentar', async () => {
    await dispararTurnstile(page, 'error');
    await expect(encuesta.error, 'El error del captcha se explica en español').toHaveText(
      'No se pudo verificar que eres una persona. Inténtalo de nuevo.',
    );
    await expect(encuesta.reintentarCaptcha, 'Hay opción de reintentar la verificación').toBeVisible();
    await dispararTurnstile(page, 'error');
    await expect(encuesta.reintentarCaptcha, 'Un segundo error no oculta el reintento').toBeVisible();
    await encuesta.atras.click();
    await expect(page.getByTestId('preguntaMejoras'), 'Atrás desde el email vuelve a mejoras').toBeVisible();
    await expect(encuesta.reintentarCaptcha, 'Al salir del email desaparece Reintentar').toHaveCount(0);
    await encuesta.siguiente.click();
    await expect(page.getByTestId('preguntaEmail'), 'Al volver al email se pide el captcha otra vez').toBeVisible();
    await expect(encuesta.siguiente, 'Al volver al email Enviar espera un token nuevo').toBeDisabled();
    await dispararTurnstile(page, 'error');
    await encuesta.reintentarCaptcha.click();
    await expect(encuesta.error, 'Al reintentar desaparece el aviso').toHaveCount(0);
    await expect(encuesta.siguiente, 'Tras reintentar sigue esperando un token').toBeDisabled();
  });

  await test.step('si el servidor rechaza el captcha, un token nuevo quita el aviso', async () => {
    await page.route('**/api/encuesta', async (route) => {
      if (route.request().method() !== 'POST') {
        await route.continue();
        return;
      }
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'No se pudo verificar el captcha' }),
      });
    });
    await dispararTurnstile(page, 'token', 'token-rechazado');
    await expect(encuesta.siguiente, 'Con token, Enviar se habilita antes del rechazo').toBeEnabled();
    await encuesta.siguiente.click();
    await expect(encuesta.error, 'El rechazo del servidor se muestra').toHaveText('No se pudo verificar el captcha');
    await dispararTurnstile(page, 'token', 'token-nuevo');
    await expect(encuesta.error, 'Un token nuevo quita el aviso del captcha rechazado').toHaveCount(0);
    await expect(encuesta.siguiente, 'Con el token nuevo Enviar vuelve a habilitarse').toBeEnabled();
    await page.unroute('**/api/encuesta');
  });

  await test.step('con token, Enviar manda la encuesta', async () => {
    await dispararTurnstile(page, 'token', 'token-envio');
    await expect(encuesta.siguiente, 'Con token nuevo, Enviar se habilita').toBeEnabled();
    const peticion = page.waitForRequest((req) => req.method() === 'POST' && req.url().includes('/api/encuesta'));
    await encuesta.siguiente.click();
    const cuerpo = (await peticion).postDataJSON() as { turnstileToken?: string };
    expect(cuerpo.turnstileToken, 'El envío incluye el token de Turnstile').toBe('token-envio');
    await expect(encuesta.gracias, 'Con token el envío termina en ¡Gracias!').toBeVisible();
  });
});

test('si Turnstile no carga, el email muestra el error y deja reintentar', async ({ page }) => {
  const encuesta = new EncuestaPage(page);
  test.skip(!(await webDisponible(page)), 'La web comercial no está en marcha en el puerto 6301');
  await conIp(page, ipDePrueba());
  await page.route('https://challenges.cloudflare.com/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
  });

  await test.step('sin el script, Enviar no se queda bloqueado sin aviso', async () => {
    await llegarAEmail(page, encuesta);
    test.skip(await encuesta.turnstile.count() === 0, 'El captcha está omitido en este entorno');
    await expect(encuesta.error, 'Si el captcha no carga, se explica en español').toHaveText(
      'No se pudo verificar que eres una persona. Inténtalo de nuevo.',
      { timeout: 15000 },
    );
    await expect(encuesta.reintentarCaptcha, 'Tras el fallo de carga se puede reintentar').toBeVisible();
    await expect(encuesta.siguiente, 'Sin token Enviar sigue deshabilitado').toBeDisabled();
    await encuesta.reintentarCaptcha.click();
    await expect(encuesta.error, 'Reintentar vuelve a intentar cargar el captcha').toHaveText(
      'No se pudo verificar que eres una persona. Inténtalo de nuevo.',
      { timeout: 5000 },
    );
    await expect(encuesta.reintentarCaptcha, 'Tras el segundo fallo sigue el reintento').toBeVisible();
  });
});
