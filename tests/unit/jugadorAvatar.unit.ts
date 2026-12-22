import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  avatarSinOptimizar,
  jugadorAvatarSrc,
  jugadorTieneFoto,
  LOGO_AVATAR_FILENAME,
  urlRetratoDummy,
} from '../../src/lib/jugadorAvatar.ts';

const FLAG = 'NEXT_PUBLIC_FOTOS_REALES';
const LOGO_FLAG = 'NEXT_PUBLIC_AVATAR_LOGO';
const URL_FLAG = 'NEXT_PUBLIC_SUPABASE_URL';
const previo = process.env[FLAG];
const logoPrevio = process.env[LOGO_FLAG];
const urlPrevia = process.env[URL_FLAG];

afterEach(() => {
  if (previo === undefined) delete process.env[FLAG];
  else process.env[FLAG] = previo;
  if (logoPrevio === undefined) delete process.env[LOGO_FLAG];
  else process.env[LOGO_FLAG] = logoPrevio;
  if (urlPrevia === undefined) delete process.env[URL_FLAG];
  else process.env[URL_FLAG] = urlPrevia;
});

function apagarFotosReales() {
  delete process.env[FLAG];
}

describe('avatar de jugador', { concurrency: false }, () => {
  describe('urlRetratoDummy', () => {
    it('deja n en 0-99 y usa siempre men', () => {
      assert.equal(urlRetratoDummy(12), 'https://randomuser.me/api/portraits/men/12.jpg');
      assert.equal(urlRetratoDummy(1), 'https://randomuser.me/api/portraits/men/1.jpg');
      assert.equal(urlRetratoDummy(99), 'https://randomuser.me/api/portraits/men/99.jpg');
      assert.equal(urlRetratoDummy(100), 'https://randomuser.me/api/portraits/men/0.jpg');
      assert.equal(urlRetratoDummy(0), 'https://randomuser.me/api/portraits/men/0.jpg');
      assert.equal(urlRetratoDummy(12), urlRetratoDummy(12));
    });
  });

  describe('jugadorAvatarSrc', () => {
    it('con el flag de producción sirve /jugadores/{archivo}', () => {
      process.env[FLAG] = '1';
      assert.equal(jugadorAvatarSrc('12.png'), '/jugadores/12.png');
      assert.equal(jugadorAvatarSrc('jugadores/12.png'), '/jugadores/12.png');
      assert.equal(jugadorAvatarSrc('100.png'), '/jugadores/100.png');
      assert.equal(jugadorAvatarSrc('2_.png'), '/jugadores/2_.png');
    });

    it('en el CI del PR {id}.png es el logo, y producción gana si los dos flags están', () => {
      apagarFotosReales();
      process.env[LOGO_FLAG] = '1';
      assert.equal(jugadorAvatarSrc('12.png'), `/${LOGO_AVATAR_FILENAME}`);
      assert.equal(jugadorAvatarSrc('1.png'), `/${LOGO_AVATAR_FILENAME}`);
      assert.equal(jugadorTieneFoto('12.png'), true);
      process.env[FLAG] = '1';
      assert.equal(jugadorAvatarSrc('12.png'), '/jugadores/12.png');
    });

    it('apagado, {id}.png es un retrato determinista de randomuser', () => {
      apagarFotosReales();
      delete process.env[LOGO_FLAG];
      assert.equal(jugadorAvatarSrc('12.png'), urlRetratoDummy(12));
      assert.equal(jugadorAvatarSrc('1.png'), urlRetratoDummy(1));
      assert.equal(jugadorAvatarSrc(' 99.png '), urlRetratoDummy(99));
      assert.equal(jugadorAvatarSrc('carpeta/100.png'), urlRetratoDummy(100));
      assert.equal(jugadorAvatarSrc('12.png'), jugadorAvatarSrc('12.png'));

      process.env[FLAG] = '0';
      assert.equal(jugadorAvatarSrc('12.png'), urlRetratoDummy(12));
      process.env[FLAG] = 'true';
      assert.equal(jugadorAvatarSrc('12.png'), urlRetratoDummy(12));
    });

    it('un archivo que no es {id}.png sigue en /jugadores aunque el flag esté apagado', () => {
      apagarFotosReales();
      assert.equal(jugadorAvatarSrc('2_.png'), '/jugadores/2_.png');
    });

    it('avatares/ es la URL pública de Storage antes que fotos reales, randomuser y el logo de CI', () => {
      const ruta = 'avatares/12/1730000000000.webp';
      process.env[URL_FLAG] = 'http://localhost:54421/';
      apagarFotosReales();
      process.env[LOGO_FLAG] = '1';
      assert.equal(
        jugadorAvatarSrc(ruta),
        'http://localhost:54421/storage/v1/object/public/avatares/12/1730000000000.webp',
      );
      assert.equal(jugadorAvatarSrc(' avatares/4/9.jpg '), 'http://localhost:54421/storage/v1/object/public/avatares/4/9.jpg');
      assert.equal(jugadorTieneFoto(ruta), true);
      assert.equal(avatarSinOptimizar(jugadorAvatarSrc(ruta)), true);

      process.env[FLAG] = '1';
      delete process.env[LOGO_FLAG];
      assert.equal(
        jugadorAvatarSrc(ruta),
        'http://localhost:54421/storage/v1/object/public/avatares/12/1730000000000.webp',
      );
      assert.equal(jugadorAvatarSrc('12.png'), '/jugadores/12.png');

      process.env[URL_FLAG] = 'https://supabase.example';
      assert.equal(
        jugadorAvatarSrc('avatares/4/9.webp'),
        'https://supabase.example/storage/v1/object/public/avatares/4/9.webp',
      );

      assert.equal(jugadorAvatarSrc('avatares/../secreto.webp'), `/${LOGO_AVATAR_FILENAME}`);
      delete process.env[URL_FLAG];
      assert.equal(jugadorAvatarSrc(ruta), `/${LOGO_AVATAR_FILENAME}`);
      assert.equal(avatarSinOptimizar(`/${LOGO_AVATAR_FILENAME}`), false);
      assert.equal(avatarSinOptimizar('https://randomuser.me/api/portraits/men/1.jpg'), false);
    });

    it('el logo no depende del flag', () => {
      for (const valor of ['1', '0', undefined]) {
        if (valor === undefined) apagarFotosReales();
        else process.env[FLAG] = valor;
        assert.equal(jugadorAvatarSrc(LOGO_AVATAR_FILENAME), `/${LOGO_AVATAR_FILENAME}`);
        assert.equal(jugadorAvatarSrc(`carpeta/${LOGO_AVATAR_FILENAME}`), `/${LOGO_AVATAR_FILENAME}`);
        assert.equal(jugadorAvatarSrc(null), `/${LOGO_AVATAR_FILENAME}`);
        assert.equal(jugadorAvatarSrc(undefined), `/${LOGO_AVATAR_FILENAME}`);
        assert.equal(jugadorAvatarSrc(''), `/${LOGO_AVATAR_FILENAME}`);
        assert.equal(jugadorAvatarSrc('   '), `/${LOGO_AVATAR_FILENAME}`);
      }
    });
  });

  describe('jugadorTieneFoto', () => {
    it('trata el logo como ausencia de foto en los dos flags', () => {
      for (const valor of ['1', '0']) {
        process.env[FLAG] = valor;
        assert.equal(jugadorTieneFoto('12.png'), true);
        assert.equal(jugadorTieneFoto(LOGO_AVATAR_FILENAME), false);
        assert.equal(jugadorTieneFoto(null), false);
        assert.equal(jugadorTieneFoto(''), false);
      }
    });
  });
});
