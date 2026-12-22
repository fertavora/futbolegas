import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MENSAJE_FORMATO,
  MENSAJE_ORIGINAL_GRANDE,
  MENSAJE_SUBIDA_GRANDE,
  objetoAvatarPropio,
  rutaObjetoAvatar,
  TAMANO_ORIGINAL_MAX_BYTES,
  TAMANO_SUBIDA_MAX_BYTES,
  validarOriginalAvatar,
  validarSubidaAvatar,
} from '../../src/lib/avatarPerfil.ts';
import { parsePerfilUpdate } from '../../src/lib/playerOptions.ts';

describe('validación de la foto de perfil', () => {
  it('acepta un original de imagen hasta 10 MB y rechaza el resto', () => {
    assert.equal(validarOriginalAvatar({ type: 'image/png', size: 1024 }).ok, true);
    assert.equal(validarOriginalAvatar({ type: 'image/heic', size: TAMANO_ORIGINAL_MAX_BYTES }).ok, true);
    assert.equal(validarOriginalAvatar({ type: '', size: 10 }).ok, true);

    const grande = validarOriginalAvatar({ type: 'image/jpeg', size: TAMANO_ORIGINAL_MAX_BYTES + 1 });
    assert.equal(grande.ok, false);
    if (!grande.ok) assert.equal(grande.error, MENSAJE_ORIGINAL_GRANDE);

    const pdf = validarOriginalAvatar({ type: 'application/pdf', size: 100 });
    assert.equal(pdf.ok, false);
    if (!pdf.ok) assert.equal(pdf.error, MENSAJE_FORMATO);

    const vacio = validarOriginalAvatar({ type: 'image/jpeg', size: 0 });
    assert.equal(vacio.ok, false);
    if (!vacio.ok) assert.equal(vacio.error, MENSAJE_FORMATO);
  });

  it('la subida solo admite webp o jpeg por debajo de 2 MB', () => {
    const webp = validarSubidaAvatar({ type: 'image/webp', size: 1000 });
    assert.equal(webp.ok, true);
    if (webp.ok) {
      assert.equal(webp.extension, 'webp');
      assert.equal(webp.mime, 'image/webp');
    }

    const jpeg = validarSubidaAvatar({ type: 'image/jpeg; charset=binary', size: TAMANO_SUBIDA_MAX_BYTES });
    assert.equal(jpeg.ok, true);
    if (jpeg.ok) assert.equal(jpeg.extension, 'jpg');

    const png = validarSubidaAvatar({ type: 'image/png', size: 100 });
    assert.equal(png.ok, false);
    if (!png.ok) assert.equal(png.error, MENSAJE_FORMATO);

    const pesado = validarSubidaAvatar({ type: 'image/webp', size: TAMANO_SUBIDA_MAX_BYTES + 1 });
    assert.equal(pesado.ok, false);
    if (!pesado.ok) assert.equal(pesado.error, MENSAJE_SUBIDA_GRANDE);
  });

  it('guarda avatares/{jugador}/{marca}.webp y solo borra el archivo de ese jugador', () => {
    const ruta = rutaObjetoAvatar(42, 1730000000000, 'webp');
    assert.equal(ruta.objeto, '42/1730000000000.webp');
    assert.equal(ruta.columna, 'avatares/42/1730000000000.webp');
    assert.equal(objetoAvatarPropio(ruta.columna, 42), ruta.objeto);
    assert.equal(objetoAvatarPropio(ruta.columna, 7), null);
    assert.equal(objetoAvatarPropio('litoral-beach-logo.png', 42), null);
    assert.equal(objetoAvatarPropio('12.png', 12), null);
    assert.equal(objetoAvatarPropio('avatares/42/../7/1.webp', 42), null);
  });

  it('PATCH de perfil rechaza avatar_image', () => {
    const resultado = parsePerfilUpdate({
      nombre: 'Foto de prueba',
      posicion_principal: 'defensa',
      posicion_alternativa: null,
      avatar_image: 'avatares/1/1.webp',
    });
    assert.equal(resultado.ok, false);
    if (!resultado.ok) assert.equal(resultado.error, 'La foto no se guarda en este formulario');
  });
});
