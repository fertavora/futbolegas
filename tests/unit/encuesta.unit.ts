import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  captchaPendiente,
  conPrecioBarato,
  conPrecioCaro,
  ERROR_CAPTCHA_PERSONA,
  pasosDe,
  precioPorDebajo,
  preciosCoherentes,
  progresoRestaurado,
  puedeAvanzar,
  RESPUESTAS_VACIAS,
  sanearRespuestas,
  totalPreguntas,
  validarPayload,
} from '../../web/src/lib/encuesta.ts';
import { agregarEncuesta, csvEncuesta, type FilaEncuesta } from '../../src/lib/encuestaResultados.ts';
import { hashIp, ipDePeticion } from '../../web/src/lib/ipHash.ts';
import { tokenRpcEncuesta } from '../../web/src/lib/supabase.ts';

describe('encuesta pública', () => {
  it('el camino de quien solo juega cambia el total y las preguntas 6 y 7', () => {
    assert.equal(totalPreguntas(null), 9);
    assert.equal(totalPreguntas('organizo'), 9);
    assert.deepEqual(pasosDe('juego'), [
      'frecuencia', 'rol', 'tamano', 'organizacion', 'util', 'pagaria', 'mejoras', 'email',
    ]);
    assert.equal(totalPreguntas('juego'), 8);
  });

  it('valida el salto por rol y el consentimiento del email', () => {
    const base = {
      frecuencia: 'cada_semana',
      rol: 'organizo',
      tamano: 'entre_10_15',
      organizacion: ['whatsapp'],
      util: ['apuntarse'],
      precioBarato: 'menos_15',
      precioCaro: '25_34',
      precioDemasiadoCaro: '50_mas',
      creariaGrupo: 'si',
    };
    const ok = validarPayload(base);
    assert.equal(ok.ok, true);

    const juego = validarPayload({
      frecuencia: 'cada_semana',
      rol: 'juego',
      tamano: 'menos_10',
      organizacion: ['excel'],
      util: ['cola'],
      organizadorPagaria: 'quiza',
    });
    assert.equal(juego.ok, true);

    const sinPrecio = validarPayload({ ...base, precioBarato: null });
    assert.equal(sinPrecio.ok, false);

    const idAntiguo = validarPayload({ ...base, precioBarato: '0_10' });
    assert.equal(idAntiguo.ok, false);

    const incoherente = validarPayload({
      ...base,
      precioBarato: '35_49',
      precioCaro: '15_24',
      precioDemasiadoCaro: '50_mas',
    });
    assert.equal(incoherente.ok, false);
    if (!incoherente.ok) assert.equal(incoherente.error, 'Los rangos de precio no son coherentes');

    const mismoRango = validarPayload({
      ...base,
      precioBarato: '25_34',
      precioCaro: '25_34',
      precioDemasiadoCaro: '25_34',
    });
    assert.equal(mismoRango.ok, true);

    const emailSinConsentir = validarPayload({ ...base, email: 'hola@example.com', consentimiento: false });
    assert.equal(emailSinConsentir.ok, false);

    const emailOk = validarPayload({ ...base, email: 'Hola@Example.com', consentimiento: true });
    assert.equal(emailOk.ok, true);
    if (emailOk.ok) assert.equal(emailOk.data.email, 'hola@example.com');
  });

  it('los subpasos de precio desactivan rangos inferiores y limpian incoherencias', () => {
    assert.equal(precioPorDebajo('15_24', '25_34'), true);
    assert.equal(precioPorDebajo('25_34', '25_34'), false);
    assert.equal(preciosCoherentes('25_34', '25_34', '35_49'), true);
    assert.equal(preciosCoherentes('25_34', '15_24', '50_mas'), false);

    const conTodo = {
      ...RESPUESTAS_VACIAS,
      precioBarato: '15_24' as const,
      precioCaro: '25_34' as const,
      precioDemasiadoCaro: '35_49' as const,
    };
    assert.equal(puedeAvanzar('precios', conTodo, 1), true);
    assert.equal(puedeAvanzar('precios', { ...conTodo, precioCaro: null }, 2), false);

    const subido = conPrecioBarato(conTodo, '35_49');
    assert.equal(subido.precioBarato, '35_49');
    assert.equal(subido.precioCaro, null);
    assert.equal(subido.precioDemasiadoCaro, null);

    const caroSubido = conPrecioCaro(conTodo, '50_mas');
    assert.equal(caroSubido.precioCaro, '50_mas');
    assert.equal(caroSubido.precioDemasiadoCaro, null);
    assert.equal(caroSubido.precioBarato, '15_24');

    const restaurado = sanearRespuestas({
      ...RESPUESTAS_VACIAS,
      precioBarato: '0_10' as never,
      precioCaro: '20_30' as never,
      precioDemasiadoCaro: 'mas_50' as never,
    });
    assert.equal(restaurado.precioBarato, null);
    assert.equal(restaurado.precioCaro, null);
    assert.equal(restaurado.precioDemasiadoCaro, null);
    assert.equal(puedeAvanzar('precios', restaurado, 3), false);
    assert.equal(preciosCoherentes('0_10' as never, '0_10' as never, '0_10' as never), false);

    const tarde = progresoRestaurado({
      indice: 7,
      subpasoPrecio: 3,
      respuestas: {
        ...RESPUESTAS_VACIAS,
        rol: 'organizo',
        precioBarato: '0_10' as never,
        precioCaro: '20_30' as never,
        precioDemasiadoCaro: 'mas_50' as never,
      },
    });
    assert.equal(tarde.indice, 5);
    assert.equal(tarde.subpasoPrecio, 1);
    assert.equal(tarde.respuestas.precioBarato, null);
  });

  it('con captcha activo el envío espera el token; sin clave se omite', () => {
    assert.equal(captchaPendiente('', ''), false);
    assert.equal(captchaPendiente('   ', 'token'), false);
    assert.equal(captchaPendiente('1x00000000000000000000AA', ''), true);
    assert.equal(captchaPendiente('1x00000000000000000000AA', '   '), true);
    assert.equal(captchaPendiente('1x00000000000000000000AA', 'token-ok'), false);
    assert.equal(
      ERROR_CAPTCHA_PERSONA,
      'No se pudo verificar que eres una persona. Inténtalo de nuevo.',
    );
  });

  it('el email solo exige consentimiento si está relleno', () => {
    assert.equal(puedeAvanzar('email', RESPUESTAS_VACIAS), true);
    assert.equal(puedeAvanzar('email', { ...RESPUESTAS_VACIAS, email: 'a@b.c' }), false);
    assert.equal(puedeAvanzar('email', { ...RESPUESTAS_VACIAS, email: 'a@b.c', consentimiento: true }), true);
  });

  it('agrega conteos, textos y CSV sin depender del orden', () => {
    const filas: FilaEncuesta[] = [
      {
        id: 'b',
        created_at: '2026-12-30T10:00:00Z',
        frecuencia: 'cada_semana',
        rol: 'juego',
        tamano: 'menos_10',
        organizacion: ['whatsapp', 'nada'],
        organizacion_otra: null,
        util: ['avisos'],
        precio_barato: null,
        precio_caro: null,
        precio_demasiado_caro: null,
        crearia_grupo: null,
        crearia_grupo_porque: null,
        organizador_pagaria: 'no',
        organizador_pagaria_porque: 'No lo veo',
        mejoras: 'Más campos',
        email: null,
        consentimiento: false,
        consentimiento_at: null,
      },
      {
        id: 'a',
        created_at: '2026-12-30T11:00:00Z',
        frecuencia: 'una_vez_al_mes',
        rol: 'organizo',
        tamano: 'mas_20',
        organizacion: ['otra'],
        organizacion_otra: 'App propia',
        util: ['apuntarse', 'equipos'],
        precio_barato: '15_24',
        precio_caro: '35_49',
        precio_demasiado_caro: '50_mas',
        crearia_grupo: 'si',
        crearia_grupo_porque: 'Ahorra líos',
        organizador_pagaria: null,
        organizador_pagaria_porque: null,
        mejoras: null,
        email: 'unico-test@example.com',
        consentimiento: true,
        consentimiento_at: '2026-12-30T11:00:00Z',
      },
    ];
    const resumen = agregarEncuesta(filas);
    assert.equal(resumen.total, 2);
    assert.equal(resumen.porRol.opciones.find((item) => item.id === 'juego')?.n, 1);
    assert.equal(resumen.emailsConConsentimiento, 1);
    assert.equal(resumen.emails[0]?.email, 'unico-test@example.com');
    assert.equal(resumen.mejoras.some((item) => item.texto === 'Más campos'), true);
    assert.equal(resumen.precioBarato.opciones.find((item) => item.id === '15_24')?.n, 1);
    assert.equal(resumen.precioBarato.opciones.find((item) => item.id === '15_24')?.etiqueta, '15–24 €');
    assert.equal(resumen.precioCaro.opciones.some((item) => item.id === '0_10'), false);
    const csv = csvEncuesta(filas);
    assert.equal(csv.includes('unico-test@example.com'), true);
    assert.equal(csv.includes('15_24'), true);
    assert.equal(csv.includes('0_10'), false);
    assert.equal(csv.includes('ip_hash'), false);
    const csvFormula = csvEncuesta([{ ...filas[0], mejoras: '=1+1' }]);
    assert.equal(csvFormula.includes("'=1+1"), true);
  });

  it('el hash de IP usa sal y no deja la IP en claro', () => {
    const previo = process.env.ENCUESTA_IP_SALT;
    try {
      process.env.ENCUESTA_IP_SALT = 'sal-de-prueba';
      const hash = hashIp('203.0.113.10');
      assert.equal(hash.length, 64);
      assert.equal(hash.includes('203.0.113.10'), false);
      assert.equal(hashIp('203.0.113.10'), hash);
      process.env.ENCUESTA_IP_SALT = 'otra-sal';
      assert.notEqual(hashIp('203.0.113.10'), hash);
    } finally {
      if (previo === undefined) delete process.env.ENCUESTA_IP_SALT;
      else process.env.ENCUESTA_IP_SALT = previo;
    }
  });

  it('en Vercel no usa la sal de desarrollo si falta ENCUESTA_IP_SALT', () => {
    const salPrevia = process.env.ENCUESTA_IP_SALT;
    const vercelPrevio = process.env.VERCEL;
    try {
      delete process.env.ENCUESTA_IP_SALT;
      process.env.VERCEL = '1';
      assert.equal(hashIp('203.0.113.10'), null);
    } finally {
      if (salPrevia === undefined) delete process.env.ENCUESTA_IP_SALT;
      else process.env.ENCUESTA_IP_SALT = salPrevia;
      if (vercelPrevio === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = vercelPrevio;
    }
  });

  it('en Vercel no usa el token de desarrollo si falta ENCUESTA_RPC_TOKEN', () => {
    const tokenPrevio = process.env.ENCUESTA_RPC_TOKEN;
    const vercelPrevio = process.env.VERCEL;
    try {
      delete process.env.ENCUESTA_RPC_TOKEN;
      process.env.VERCEL = '1';
      assert.equal(tokenRpcEncuesta(), null);
    } finally {
      if (tokenPrevio === undefined) delete process.env.ENCUESTA_RPC_TOKEN;
      else process.env.ENCUESTA_RPC_TOKEN = tokenPrevio;
      if (vercelPrevio === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = vercelPrevio;
    }
  });

  it('en local, si falta ENCUESTA_RPC_TOKEN, usa el token de desarrollo', () => {
    const tokenPrevio = process.env.ENCUESTA_RPC_TOKEN;
    const vercelPrevio = process.env.VERCEL;
    try {
      delete process.env.ENCUESTA_RPC_TOKEN;
      delete process.env.VERCEL;
      assert.equal(tokenRpcEncuesta(), 'futbolegas-encuesta-rpc-dev');
      process.env.ENCUESTA_RPC_TOKEN = 'token-de-prueba';
      assert.equal(tokenRpcEncuesta(), 'token-de-prueba');
    } finally {
      if (tokenPrevio === undefined) delete process.env.ENCUESTA_RPC_TOKEN;
      else process.env.ENCUESTA_RPC_TOKEN = tokenPrevio;
      if (vercelPrevio === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = vercelPrevio;
    }
  });

  it('lee x-real-ip o el primer valor de x-forwarded-for', () => {
    assert.equal(ipDePeticion(new Headers({ 'x-real-ip': '203.0.113.8' })), '203.0.113.8');
    assert.equal(
      ipDePeticion(new Headers({ 'x-forwarded-for': '198.51.100.10, 203.0.113.10' })),
      '198.51.100.10',
    );
  });
});
