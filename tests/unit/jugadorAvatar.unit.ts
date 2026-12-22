import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  avatarSinOptimizar,
  jugadorAvatarSrc,
  jugadorTieneFoto,
  LOGO_AVATAR_FILENAME,
} from '../../src/lib/jugadorAvatar.ts';

const URL_FLAG = 'NEXT_PUBLIC_SUPABASE_URL';
const urlPrevia = process.env[URL_FLAG];

afterEach(() => {
  if (urlPrevia === undefined) delete process.env[URL_FLAG];
  else process.env[URL_FLAG] = urlPrevia;
});

describe('avatar de jugador', { concurrency: false }, () => {
  describe('jugadorAvatarSrc', () => {
    it('sirve /jugadores/{archivo} para las fotos del seed', () => {
      assert.equal(jugadorAvatarSrc('12.png'), '/jugadores/12.png');
      assert.equal(jugadorAvatarSrc('jugadores/12.png'), '/jugadores/12.png');
      assert.equal(jugadorAvatarSrc('100.png'), '/jugadores/100.png');
      assert.equal(jugadorAvatarSrc('2_.png'), '/jugadores/2_.png');
      assert.equal(jugadorAvatarSrc(' 1.png '), '/jugadores/1.png');
      assert.equal(jugadorAvatarSrc('carpeta/20.png'), '/jugadores/20.png');
    });

    it('avatares/ es la URL pública de Storage antes que el archivo local y el logo', () => {
      const ruta = 'avatares/12/1730000000000.webp';
      process.env[URL_FLAG] = 'http://localhost:55421/';
      assert.equal(
        jugadorAvatarSrc(ruta),
        'http://localhost:55421/storage/v1/object/public/avatares/12/1730000000000.webp',
      );
      assert.equal(jugadorAvatarSrc(' avatares/4/9.jpg '), 'http://localhost:55421/storage/v1/object/public/avatares/4/9.jpg');
      assert.equal(jugadorTieneFoto(ruta), true);
      assert.equal(avatarSinOptimizar(jugadorAvatarSrc(ruta)), true);

      process.env[URL_FLAG] = 'https://supabase.example';
      assert.equal(
        jugadorAvatarSrc('avatares/4/9.webp'),
        'https://supabase.example/storage/v1/object/public/avatares/4/9.webp',
      );

      assert.equal(jugadorAvatarSrc('avatares/../secreto.webp'), `/${LOGO_AVATAR_FILENAME}`);
      delete process.env[URL_FLAG];
      assert.equal(jugadorAvatarSrc(ruta), `/${LOGO_AVATAR_FILENAME}`);
      assert.equal(avatarSinOptimizar(`/${LOGO_AVATAR_FILENAME}`), false);
      assert.equal(avatarSinOptimizar('/jugadores/1.png'), false);
    });

    it('el logo no depende de un flag de entorno', () => {
      assert.equal(jugadorAvatarSrc(LOGO_AVATAR_FILENAME), `/${LOGO_AVATAR_FILENAME}`);
      assert.equal(jugadorAvatarSrc(`carpeta/${LOGO_AVATAR_FILENAME}`), `/${LOGO_AVATAR_FILENAME}`);
      assert.equal(jugadorAvatarSrc(null), `/${LOGO_AVATAR_FILENAME}`);
      assert.equal(jugadorAvatarSrc(undefined), `/${LOGO_AVATAR_FILENAME}`);
      assert.equal(jugadorAvatarSrc(''), `/${LOGO_AVATAR_FILENAME}`);
      assert.equal(jugadorAvatarSrc('   '), `/${LOGO_AVATAR_FILENAME}`);
    });
  });

  describe('jugadorTieneFoto', () => {
    it('trata el logo como ausencia de foto', () => {
      assert.equal(jugadorTieneFoto('12.png'), true);
      assert.equal(jugadorTieneFoto(LOGO_AVATAR_FILENAME), false);
      assert.equal(jugadorTieneFoto(null), false);
      assert.equal(jugadorTieneFoto(''), false);
    });
  });
});
