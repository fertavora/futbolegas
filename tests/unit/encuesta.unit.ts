import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  pasosDe,
  puedeAvanzar,
  RESPUESTAS_VACIAS,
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
      precioBarato: '0_10',
      precioCaro: '20_30',
      precioDemasiadoCaro: 'mas_50',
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

    const emailSinConsentir = validarPayload({ ...base, email: 'hola@example.com', consentimiento: false });
    assert.equal(emailSinConsentir.ok, false);

    const emailOk = validarPayload({ ...base, email: 'Hola@Example.com', consentimiento: true });
    assert.equal(emailOk.ok, true);
    if (emailOk.ok) assert.equal(emailOk.data.email, 'hola@example.com');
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
        precio_barato: '10_20',
        precio_caro: '30_50',
        precio_demasiado_caro: 'mas_50',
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
    const csv = csvEncuesta(filas);
    assert.equal(csv.includes('unico-test@example.com'), true);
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
