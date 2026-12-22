import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { entregarNotificaciones } from '@/lib/entregaPush';
import type { SuscripcionDestino } from '@/lib/pushMensajes';

const SUSCRIPCION: SuscripcionDestino = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/abcdef',
  p256dh: 'clavep256',
  auth: 'claveauth',
  jugadorId: 4,
  userId: 'user-4',
  esAdmin: false,
};

test('web-push no tiene default y el envío llama a sendNotification', async () => {
  await test.step('el paquete exporta sendNotification por nombre', async () => {
    const modulo = await import('web-push') as {
      sendNotification?: unknown;
      setVapidDetails?: unknown;
      default?: { sendNotification?: unknown };
    };
    expect(typeof modulo.sendNotification, 'sendNotification es una función').toBe('function');
    expect(typeof modulo.setVapidDetails, 'setVapidDetails es una función').toBe('function');
    expect(modulo.default?.sendNotification, 'No hay default.sendNotification').toBeUndefined();
  });

  await test.step('el servidor importa web-push por nombre, no como default', async () => {
    const fuente = readFileSync('src/lib/pushEnvio.ts', 'utf8');
    expect(fuente, 'Un import default rompe el bundler de Next').not.toMatch(
      /^import\s+\w+\s+from\s+['"]web-push['"]/m,
    );
    expect(fuente, 'web-push se carga con import() para leer sendNotification').toMatch(
      /import\(\s*['"]web-push['"]\s*\)/,
    );
    expect(fuente, 'El envío usa sendNotification').toContain('sendNotification');
  });

  await test.step('entregar llama a sendNotification y borra un 410', async () => {
    const enviados: { endpoint: string; payload: string }[] = [];
    const borrados: string[][] = [];
    const logs: string[] = [];
    await entregarNotificaciones(
      {
        setVapidDetails() {},
        async sendNotification(subscription, payload) {
          enviados.push({ endpoint: subscription.endpoint, payload });
          if (subscription.endpoint.endsWith('caducada')) {
            const error = new Error('gone') as Error & { statusCode: number };
            error.statusCode = 410;
            throw error;
          }
          return { statusCode: 201 };
        },
      },
      { publicKey: 'publica', privateKey: 'privada', subject: 'mailto:notificaciones@example.com' },
      [
        SUSCRIPCION,
        { ...SUSCRIPCION, endpoint: 'https://fcm.googleapis.com/fcm/send/caducada' },
        { ...SUSCRIPCION, endpoint: 'https://127.0.0.1/push/local' },
      ],
      { title: 'Nuevo partido', body: 'Hay partido', url: '/proximoPartido' },
      async (endpoints) => {
        borrados.push(endpoints);
      },
      {
        info: (mensaje) => logs.push(mensaje),
        error: (mensaje) => logs.push(mensaje),
      },
    );

    expect(enviados, 'Se intenta el envío de las suscripciones permitidas').toHaveLength(2);
    expect(enviados.map((item) => item.endpoint), 'El endpoint local no llega a sendNotification').not.toContain('https://127.0.0.1/push/local');
    expect(enviados[0]?.endpoint, 'El endpoint viaja a sendNotification').toBe(SUSCRIPCION.endpoint);
    const cuerpo = JSON.parse(enviados[0]?.payload ?? '{}') as { title?: string; url?: string };
    expect(cuerpo.title, 'El payload lleva el título').toBe('Nuevo partido');
    expect(cuerpo.url, 'El payload lleva la ruta').toBe('/proximoPartido');
    expect(borrados, 'El 410 se pasa al borrado').toEqual([['https://fcm.googleapis.com/fcm/send/caducada']]);
    expect(logs.join('\n'), 'El log no incluye la clave').not.toContain('claveauth');
    expect(logs.join('\n'), 'El log trunca el endpoint').toContain('fcm.googleapis.com/');
    expect(logs.join('\n'), 'El log no lleva el endpoint entero').not.toContain('https://fcm.googleapis.com/fcm/send/abcdef');
    expect(logs.join('\n'), 'El endpoint no permitido queda registrado').toContain('no permitido');
    expect(logs.join('\n'), 'El registro no lleva el endpoint local entero').not.toContain('https://127.0.0.1/push/local');
  });
});
