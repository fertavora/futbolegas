import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parsePerfilUpdate } from '../../src/lib/playerOptions.ts';
import {
  COOLDOWN_OBJECION_MS,
  accionEnFicha,
  cambioNivelPerfil,
  estadoAlCambiarNivel,
  mensajeObjecionCooldown,
  mensajeObjecionDuplicada,
  otrasOpcionesNivel,
  presentacionObjecionAdmin,
  rechazoEnCooldown,
  textoBannerObjeciones,
  textoPosicion,
  validarAltaObjecion,
} from '../../src/lib/objecionesNivel.ts';
import { NIVEL_VISIBLE_SIN_SESION, nivelVisiblePara, proyectarJugadorPublico } from '../../src/lib/visibilidadNivel.ts';

const base = {
  esAdmin: false,
  tieneFicha: true,
  esPropio: false,
  nivelObjetado: 'paquete' as const,
  nivelSugerido: 'federado',
  motivo: 'Se queda corto',
  yaPendiente: false,
  enCooldown: false,
  nombreObjetado: 'Objetado de prueba',
};

describe('validarAltaObjecion', () => {
  it('acepta otro nivel y un motivo recortado', () => {
    const resultado = validarAltaObjecion({ ...base, motivo: '  Se queda corto  ' });
    assert.equal(resultado.ok, true);
    if (!resultado.ok) return;
    assert.equal(resultado.nivelSugerido, 'federado');
    assert.equal(resultado.motivo, 'Se queda corto');
  });

  it('deja el motivo vacío en null', () => {
    const resultado = validarAltaObjecion({ ...base, motivo: '   ' });
    assert.equal(resultado.ok, true);
    if (!resultado.ok) return;
    assert.equal(resultado.motivo, null);
  });

  it('rechaza admin, sin ficha, propio perfil y sin nivel', () => {
    assert.equal(validarAltaObjecion({ ...base, esAdmin: true }).ok, false);
    const admin = validarAltaObjecion({ ...base, esAdmin: true });
    assert.equal(admin.ok, false);
    if (!admin.ok) assert.equal(admin.status, 403);

    const sinFicha = validarAltaObjecion({ ...base, tieneFicha: false });
    assert.equal(sinFicha.ok, false);
    if (!sinFicha.ok) assert.equal(sinFicha.code, 'sin_ficha');

    const propio = validarAltaObjecion({ ...base, esPropio: true });
    assert.equal(propio.ok, false);
    if (!propio.ok) assert.equal(propio.code, 'propio');

    const sinNivel = validarAltaObjecion({ ...base, nivelObjetado: null });
    assert.equal(sinNivel.ok, false);
    if (!sinNivel.ok) assert.equal(sinNivel.status, 400);
  });

  it('rechaza el mismo nivel, uno inválido y un motivo largo', () => {
    const mismo = validarAltaObjecion({ ...base, nivelSugerido: 'paquete' });
    assert.equal(mismo.ok, false);
    if (!mismo.ok) assert.equal(mismo.code, 'nivel_sugerido');

    const largo = validarAltaObjecion({ ...base, motivo: 'a'.repeat(201) });
    assert.equal(largo.ok, false);
    if (!largo.ok) assert.equal(largo.status, 400);
  });

  it('la duplicada es 409 y el cooldown 429, con el nombre en el mensaje', () => {
    const duplicada = validarAltaObjecion({ ...base, yaPendiente: true, enCooldown: true });
    assert.equal(duplicada.ok, false);
    if (!duplicada.ok) {
      assert.equal(duplicada.status, 409);
      assert.equal(duplicada.error, mensajeObjecionDuplicada('Objetado de prueba'));
    }

    const cooldown = validarAltaObjecion({ ...base, enCooldown: true });
    assert.equal(cooldown.ok, false);
    if (!cooldown.ok) {
      assert.equal(cooldown.status, 429);
      assert.equal(cooldown.error, mensajeObjecionCooldown('Objetado de prueba'));
    }
  });
});

describe('rechazoEnCooldown', () => {
  const ahora = new Date('2026-12-04T12:00:00.000Z');
  const reciente = new Date(ahora.getTime() - COOLDOWN_OBJECION_MS + 60_000).toISOString();

  it('cuenta un rechazo explícito del mismo nivel dentro de 30 días', () => {
    assert.equal(rechazoEnCooldown({
      estado: 'rechazada',
      omiteCooldown: false,
      resolvedAt: reciente,
      nivelActual: 'paquete',
      nivelJugador: 'paquete',
      ahora,
    }), true);
  });

  it('no cuenta aceptadas, el cambio de nivel ni un nivel distinto', () => {
    assert.equal(rechazoEnCooldown({
      estado: 'aceptada',
      omiteCooldown: false,
      resolvedAt: reciente,
      nivelActual: 'paquete',
      nivelJugador: 'paquete',
      ahora,
    }), false);

    assert.equal(rechazoEnCooldown({
      estado: 'rechazada',
      omiteCooldown: true,
      resolvedAt: reciente,
      nivelActual: 'paquete',
      nivelJugador: 'paquete',
      ahora,
    }), false);

    assert.equal(rechazoEnCooldown({
      estado: 'rechazada',
      omiteCooldown: false,
      resolvedAt: reciente,
      nivelActual: 'paquete',
      nivelJugador: 'leyenda',
      ahora,
    }), false);
  });

  it('caduca al cumplirse los 30 días', () => {
    const justo = new Date(ahora.getTime() - COOLDOWN_OBJECION_MS).toISOString();
    assert.equal(rechazoEnCooldown({
      estado: 'rechazada',
      omiteCooldown: false,
      resolvedAt: justo,
      nivelActual: 'federado',
      nivelJugador: 'federado',
      ahora,
    }), false);
  });
});

describe('resolución y tarjeta de admin', () => {
  it('acepta si el nivel nuevo coincide con el sugerido y si no rechaza', () => {
    assert.equal(estadoAlCambiarNivel('federado', 'federado'), 'aceptada');
    assert.equal(estadoAlCambiarNivel('federado', 'leyenda'), 'rechazada');
    assert.equal(estadoAlCambiarNivel('federado', null), 'rechazada');
  });

  it('avisa cuando el nivel vivo ya no es el de la objeción y oculta el cambio si ya coincide', () => {
    const distinto = presentacionObjecionAdmin({
      nivelActual: 'paquete',
      nivelSugerido: 'federado',
      nivelJugador: 'leyenda',
    });
    assert.equal(distinto.aviso, 'El nivel ya cambió a Leyenda');
    assert.equal(distinto.mostrarCambiar, true);

    const yaSugerido = presentacionObjecionAdmin({
      nivelActual: 'paquete',
      nivelSugerido: 'federado',
      nivelJugador: 'federado',
    });
    assert.equal(yaSugerido.aviso, 'El nivel ya cambió a Federado');
    assert.equal(yaSugerido.mostrarCambiar, false);

    const igual = presentacionObjecionAdmin({
      nivelActual: 'paquete',
      nivelSugerido: 'leyenda',
      nivelJugador: 'paquete',
    });
    assert.equal(igual.aviso, null);
    assert.equal(igual.mostrarCambiar, true);
  });

  it('pluraliza el banner y describe la posición', () => {
    assert.equal(textoBannerObjeciones(0), null);
    assert.equal(textoBannerObjeciones(1), 'Tienes 1 objeción de nivel pendiente');
    assert.equal(textoBannerObjeciones(2), 'Tienes 2 objeciones de nivel pendientes');
    assert.equal(textoPosicion('defensa', 'mediocampista'), 'Defensa · Alt: Mediocampista');
    assert.equal(textoPosicion(null, null), 'Sin indicar');
    assert.deepEqual(otrasOpcionesNivel('paquete'), ['federado', 'leyenda']);
  });
});

describe('accionEnFicha y perfil', () => {
  it('oculta objetar a admin, visitante sin ficha, propio y sin nivel', () => {
    assert.equal(accionEnFicha({
      esAdmin: true, tieneFicha: true, esPropio: false, nivelObjetado: 'paquete', yaPendiente: false, enCooldown: false,
    }), 'oculto');
    assert.equal(accionEnFicha({
      esAdmin: false, tieneFicha: false, esPropio: false, nivelObjetado: 'paquete', yaPendiente: false, enCooldown: false,
    }), 'oculto');
    assert.equal(accionEnFicha({
      esAdmin: false, tieneFicha: true, esPropio: true, nivelObjetado: 'paquete', yaPendiente: false, enCooldown: false,
    }), 'propio');
    assert.equal(accionEnFicha({
      esAdmin: false, tieneFicha: true, esPropio: true, nivelObjetado: null, yaPendiente: false, enCooldown: false,
    }), 'propio');
    assert.equal(accionEnFicha({
      esAdmin: false, tieneFicha: true, esPropio: false, nivelObjetado: null, yaPendiente: false, enCooldown: false,
    }), 'oculto');
    assert.equal(accionEnFicha({
      esAdmin: false, tieneFicha: true, esPropio: false, nivelObjetado: 'leyenda', yaPendiente: true, enCooldown: true,
    }), 'pendiente');
    assert.equal(accionEnFicha({
      esAdmin: false, tieneFicha: true, esPropio: false, nivelObjetado: 'leyenda', yaPendiente: false, enCooldown: true,
    }), 'cooldown');
    assert.equal(accionEnFicha({
      esAdmin: false, tieneFicha: true, esPropio: false, nivelObjetado: 'leyenda', yaPendiente: false, enCooldown: false,
    }), 'objetar');
  });

  it('permite fijar el nivel una vez y rechaza cambiarlo después', () => {
    const primero = cambioNivelPerfil(null, 'paquete');
    assert.deepEqual(primero, { ok: true, incluir: true, nivel: 'paquete' });

    const igual = cambioNivelPerfil('federado', 'federado');
    assert.deepEqual(igual, { ok: true, incluir: false });

    const cambio = cambioNivelPerfil('federado', 'leyenda');
    assert.equal(cambio.ok, false);

    const omitido = cambioNivelPerfil('federado', undefined);
    assert.deepEqual(omitido, { ok: true, incluir: false });
  });

  it('el parser del perfil no exige nivel', () => {
    const sinNivel = parsePerfilUpdate({
      posicion_principal: 'defensa',
      posicion_alternativa: null,
    });
    assert.equal(sinNivel.ok, true);
    if (!sinNivel.ok) return;
    assert.equal('nivel' in sinNivel.value, false);

    const conNivel = parsePerfilUpdate({
      posicion_principal: 'defensa',
      posicion_alternativa: null,
      nivel: 'leyenda',
    });
    assert.equal(conNivel.ok, true);
    if (!conNivel.ok) return;
    assert.equal(conNivel.value.nivel, 'leyenda');
  });
});

describe('visibilidad del nivel', () => {
  const fila = { id: 1, nombre: 'Ficha', nivel: 'paquete' as const };

  it('sin sesión no queda la clave nivel; con sesión sí', () => {
    assert.equal(NIVEL_VISIBLE_SIN_SESION, false);
    assert.equal(nivelVisiblePara(false), false);
    assert.equal(nivelVisiblePara(true), true);

    const oculto = proyectarJugadorPublico(fila, false);
    assert.equal('nivel' in oculto, false);

    const visible = proyectarJugadorPublico(fila, true);
    assert.equal(visible.nivel, 'paquete');
  });
});
