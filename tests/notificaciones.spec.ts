import { createHmac } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { HomePage } from './pageobjects';
import { borrarFila, crearPartidoEnTemporada } from './helpers/partidoDePrueba';
import { abrirReceptor, esReceptorLocal, esperarPeticion } from './helpers/receptorNotificacion';
import {
  construirAvisoPartidoCreado,
  fechaIsoMadrid,
  firmarCuerpo,
  formatearMensajePartido,
  partidoCreadoDesdeInsert,
  urlProximoPartido,
} from '@/lib/notificaciones';

const ENLACE = 'http://localhost:6300/proximoPartido';

function firmaIndependiente(body: string, secret: string): string {
  return `sha256=${createHmac('sha256', secret).update(body, 'utf8').digest('hex')}`;
}

test('el mensaje del partido usa el calendario de Madrid y la firma es HMAC del cuerpo', async () => {
  await test.step('el texto lleva el día, la fecha, la hora y la URL visible', async () => {
    const viernes = formatearMensajePartido('2026-11-20T21:30:00', ENLACE);
    expect(
      viernes,
      'Un viernes de noviembre se lee en español, con la URL en claro',
    ).toBe(`El viernes 20/11 a las 21:30 hay partido. Apúntate aquí: ${ENLACE}`);

    const miercoles = formatearMensajePartido('2026-11-18T09:05:00', ENLACE);
    expect(miercoles, 'El miércoles conserva la tilde y la hora con cero a la izquierda').toBe(
      `El miércoles 18/11 a las 09:05 hay partido. Apúntate aquí: ${ENLACE}`,
    );
    expect(miercoles, 'La URL no va oculta detrás de otra palabra').toContain(ENLACE);
  });

  await test.step('la fecha ISO respeta el horario de Europa/Madrid, invierno y verano', async () => {
    expect(fechaIsoMadrid('2026-11-20T21:30:00'), 'En noviembre el desfase es +01:00').toBe(
      '2026-11-20T21:30:00+01:00',
    );
    expect(fechaIsoMadrid('2026-11-20T21:30:00.000Z'), 'Un sufijo Z no desplaza el reloj de la liga').toBe(
      '2026-11-20T21:30:00+01:00',
    );
    expect(fechaIsoMadrid('2026-07-15T21:30:00'), 'En julio el desfase es +02:00').toBe(
      '2026-07-15T21:30:00+02:00',
    );
    expect(fechaIsoMadrid('esto-no-es-una-fecha'), 'Una fecha ilegible no produce un ISO').toBeNull();
  });

  await test.step('el aviso y la firma dependen del cuerpo exacto', async () => {
    expect(urlProximoPartido('http://localhost:6300/'), 'La barra final no se duplica').toBe(ENLACE);
    const aviso = construirAvisoPartidoCreado({ id: 7, fecha: '2026-11-20T21:30:00' }, 'http://localhost:6300');
    expect(aviso?.event, 'El evento es partido_creado').toBe('partido_creado');
    expect(aviso?.url, 'La URL del aviso es la de apuntarse').toBe(ENLACE);
    expect(aviso?.mensaje, 'El mensaje incluye la URL').toContain(ENLACE);

    const cuerpo = JSON.stringify(aviso);
    const firma = firmarCuerpo(cuerpo, 'secreto-de-prueba');
    expect(firma, 'La firma HMAC coincide con el cálculo independiente').toBe(
      firmaIndependiente(cuerpo, 'secreto-de-prueba'),
    );
    expect(firmarCuerpo(`${cuerpo} `, 'secreto-de-prueba'), 'Otro cuerpo cambia la firma').not.toBe(firma);
    expect(firmarCuerpo(cuerpo, 'otro-secreto'), 'Otro secreto cambia la firma').not.toBe(firma);
    expect(construirAvisoPartidoCreado({ id: 7, fecha: 'no-fecha' }, 'http://localhost:6300'), 'Sin fecha no hay aviso').toBeNull();
    expect(partidoCreadoDesdeInsert([]), 'Un insert vacío no se notifica').toBeNull();
    expect(
      partidoCreadoDesdeInsert([{ id: '12', fecha: '2026-11-20T21:30:00' }]),
      'El id numérico en texto se acepta',
    ).toEqual({ id: 12, fecha: '2026-11-20T21:30:00' });
  });
});

test('al crear un partido el admin envía el webhook firmado al receptor local', async ({ page }) => {
  test.setTimeout(90000);
  const webhookUrl = process.env.NOTIFY_WEBHOOK_URL?.trim() ?? '';
  if (!webhookUrl) {
    test.skip(true, 'NOTIFY_WEBHOOK_URL no está definida; en QA remoto no hay receptor y no se notifica a destinos reales');
  }
  if (!esReceptorLocal(webhookUrl)) {
    test.skip(true, 'NOTIFY_WEBHOOK_URL no es un receptor local; el test no notifica a destinos reales');
  }

  const secret = process.env.NOTIFY_WEBHOOK_SECRET?.trim() ?? '';
  const appPublicUrl = process.env.APP_PUBLIC_URL?.trim() ?? '';
  expect(secret, 'El receptor local necesita NOTIFY_WEBHOOK_SECRET en el entorno de test').toBeTruthy();
  expect(appPublicUrl, 'El mensaje necesita APP_PUBLIC_URL en el entorno de test').toBeTruthy();

  const destino = new URL(webhookUrl);
  const receptor = await abrirReceptor(webhookUrl);
  let partidoId: number | undefined;

  try {
    const homePage = new HomePage(page);
    await test.step('el administrador entra para poder crear el partido', async () => {
      await homePage.goto();
      await homePage.isReady();
      const admin = await homePage.gotoAdministracion();
      await admin.login(process.env.TEST_USER_EMAIL!, process.env.TEST_USER_PASSWORD!);
      await homePage.page.waitForURL('**/administracion');
    });

    let creado: { id: number; fecha: string } | undefined;
    await test.step('el administrador crea un partido dentro de la temporada', async () => {
      creado = await crearPartidoEnTemporada(homePage.page);
      partidoId = creado.id;
      expect(creado.id, 'El partido creado tiene id').toBeGreaterThan(0);
    });
    if (!creado) throw new Error('No se creó el partido');
    const enlace = urlProximoPartido(appPublicUrl);
    expect(enlace, 'El enlace de apuntarse sale de APP_PUBLIC_URL').toBeTruthy();

    await test.step('el webhook trae el evento, la firma y el mensaje', async () => {
      if (!enlace) throw new Error('APP_PUBLIC_URL no produce el enlace');
      const peticion = await esperarPeticion(
        receptor.peticiones,
        (item) => {
          try {
            const cuerpo = JSON.parse(item.body) as { partido?: { id?: number } };
            return cuerpo.partido?.id === creado.id;
          } catch {
            return false;
          }
        },
        15000,
      );

      expect(peticion.method, 'El aviso es un POST').toBe('POST');
      expect(peticion.path, 'El aviso llega a la ruta configurada').toBe(destino.pathname);

      const aviso = JSON.parse(peticion.body) as {
        event?: string;
        partido?: { id?: number; fecha?: string };
        mensaje?: string;
        url?: string;
      };
      expect(aviso.event, 'El evento es partido_creado').toBe('partido_creado');
      expect(aviso.partido?.id, 'El aviso identifica el partido creado').toBe(creado.id);
      expect(aviso.partido?.fecha, 'La fecha va en ISO con el horario de Madrid').toBe(fechaIsoMadrid(creado.fecha));
      expect(aviso.url, 'La URL es la página para apuntarse').toBe(enlace);
      expect(aviso.mensaje, 'El mensaje coincide con la fecha del partido y muestra la URL').toBe(
        formatearMensajePartido(creado.fecha, enlace),
      );
      expect(aviso.mensaje, 'La URL se ve en el texto').toContain(enlace);
      const [ano, mes, dia] = creado.fecha.slice(0, 10).split('-').map(Number);
      const hora = creado.fecha.slice(11, 16);
      const diaSemana = new Intl.DateTimeFormat('es-ES', { weekday: 'long', timeZone: 'UTC' }).format(
        new Date(Date.UTC(ano, mes - 1, dia, 12)),
      );
      expect(aviso.mensaje, 'El día de la semana es el de esa fecha').toContain(`El ${diaSemana} `);
      expect(aviso.mensaje, 'La fecha corta es día/mes').toContain(
        `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}`,
      );
      expect(aviso.mensaje, 'La hora del partido sale en el mensaje').toContain(`a las ${hora}`);

      const firma = peticion.headers['x-litoral-signature'];
      const timestamp = peticion.headers['x-litoral-timestamp'];
      expect(typeof firma, 'La cabecera de firma viaja en la petición').toBe('string');
      expect(firma, 'La firma HMAC es la del cuerpo recibido').toBe(firmaIndependiente(peticion.body, secret));
      expect(typeof timestamp, 'La cabecera de timestamp viaja en la petición').toBe('string');
      const segundos = Number(timestamp);
      expect(Number.isFinite(segundos), 'El timestamp es numérico').toBeTruthy();
      expect(Math.abs(Math.floor(Date.now() / 1000) - segundos), 'El timestamp es reciente').toBeLessThanOrEqual(120);
      expect(peticion.headers['content-type'], 'El cuerpo es JSON').toContain('application/json');
    });

    await test.step('una fecha duplicada no dispara otro aviso', async () => {
      const duplicado = await homePage.page.context().request.post('/api/partidos', {
        data: { date: creado.fecha },
      });
      expect(duplicado.status(), 'La misma fecha responde 409').toBe(409);
      const avisosDelPartido = () =>
        receptor.peticiones.filter((item) => {
          try {
            const cuerpo = JSON.parse(item.body) as { partido?: { id?: number } };
            return cuerpo.partido?.id === creado.id;
          } catch {
            return false;
          }
        }).length;
      const antes = avisosDelPartido();
      await new Promise((resolve) => setTimeout(resolve, 1000));
      expect(avisosDelPartido(), 'El 409 no envía otro webhook de ese partido').toBe(antes);
    });
  } finally {
    await receptor.cerrar();
    if (partidoId !== undefined) {
      await borrarFila('partidos', partidoId);
    }
  }
});
