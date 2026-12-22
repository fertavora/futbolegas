import { expect, test } from '@playwright/test';
import {
  endpointPushPermitido,
  MENSAJE_ENDPOINT_NO_PERMITIDO,
} from '@/lib/endpointPushPermitido';
import { entregarNotificaciones } from '@/lib/entregaPush';
import {
  errorAltaSuscripcion,
  leerEndpointPush,
  leerSuscripcionPush,
} from '@/lib/suscripcionPush';

const CLAVES = { p256dh: 'clavep256depurueba', auth: 'claveauthdeprueba' };

test('el endpoint de push solo admite servicios reales', async () => {
  const permitidos = [
    'https://fcm.googleapis.com/wp/abc',
    'https://fcm.googleapis.com:443/fcm/send/abc',
    'https://FCM.googleapis.com/wp/abc',
    ' https://fcm.googleapis.com/wp/abc ',
    'https://web.push.apple.com/Qabc',
    'https://a.b.push.apple.com/Qabc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://wns2-par02p.notify.windows.com/w/?token=abc',
  ];
  const rechazados = [
    'https://127.0.0.1/push/abc',
    'http://127.0.0.1/push/abc',
    'http://fcm.googleapis.com/wp/abc',
    'https://localhost/push/abc',
    'https://[::1]/push/abc',
    'https://ejemplo.invalid/push/abc',
    'https://fcm.googleapis.com:8443/wp/abc',
    'https://user:pass@fcm.googleapis.com/wp/abc',
    'https://user@fcm.googleapis.com/wp/abc',
    'https://fcm.googleapis.com:443@evil.com/x',
    'https://fcm.googleapis.com.attacker.com/wp/abc',
    'https://evil.fcm.googleapis.com/wp/abc',
    'https://fcm.googleapis.com./wp/abc',
    'https://notpush.apple.com/x',
    'https://push.apple.com/x',
    'https://evilpush.apple.com.attacker.com/x',
    'https://web.push.apple.com.attacker.com/x',
    'https://evil.updates.push.services.mozilla.com/wpush/v2/abc',
    'https://updates.push.services.mozilla.com.evil.com/w',
    'https://notify.windows.com/w',
    'https://notnotify.windows.com/w',
    'notaurl',
    '',
  ];

  await test.step('acepta los servicios de push y nada que se les parezca', () => {
    for (const endpoint of permitidos) {
      expect(endpointPushPermitido(endpoint), endpoint).toBeTruthy();
    }
    for (const endpoint of rechazados) {
      expect(endpointPushPermitido(endpoint), endpoint).toBeFalsy();
    }
  });

  await test.step('el alta responde en español y el borrado aún puede quitar una fila antigua', () => {
    const local = 'https://127.0.0.1/push/abc';
    const cuerpoLocal = { endpoint: local, keys: CLAVES };
    expect(leerSuscripcionPush(cuerpoLocal), 'Un endpoint local no se da de alta').toBeNull();
    expect(errorAltaSuscripcion(cuerpoLocal), 'El rechazo nombra el endpoint').toBe(MENSAJE_ENDPOINT_NO_PERMITIDO);
    expect(
      errorAltaSuscripcion({ endpoint: 'http://fcm.googleapis.com/wp/abc', keys: CLAVES }),
      'http tampoco se admite',
    ).toBe(MENSAJE_ENDPOINT_NO_PERMITIDO);
    expect(
      errorAltaSuscripcion({ endpoint: 'https://ejemplo.invalid/push/abc', keys: CLAVES }),
      'Un host que no es un servicio de push se rechaza',
    ).toBe(MENSAJE_ENDPOINT_NO_PERMITIDO);
    expect(errorAltaSuscripcion({ endpoint: 'notaurl' }), 'Un texto que no es un servicio también se rechaza').toBe(MENSAJE_ENDPOINT_NO_PERMITIDO);
    expect(errorAltaSuscripcion({}), 'Sin endpoint el mensaje es el genérico').toBe('Datos no válidos');
    expect(
      errorAltaSuscripcion({ endpoint: 'https://fcm.googleapis.com/wp/abc', keys: { p256dh: 'corta', auth: 'corta' } }),
      'Con un host permitido y claves malas el fallo no es el del servicio',
    ).toBe('Datos no válidos');

    const alta = leerSuscripcionPush({ endpoint: 'https://web.push.apple.com/Qabc', keys: CLAVES });
    expect(alta?.endpoint, 'web.push.apple.com sí se puede guardar').toBe('https://web.push.apple.com/Qabc');
    expect(leerEndpointPush({ endpoint: local }), 'Una fila antigua en local todavía se puede borrar').toBe(local);
  });
});

test('un endpoint no permitido no sale en el envío', async () => {
  await test.step('no se llama al servicio y la fila queda en el registro', async () => {
    const llamadas: string[] = [];
    let vapid = 0;
    const logs: string[] = [];
    const local = 'https://127.0.0.1/push/abc';
    const resultado = await entregarNotificaciones(
      {
        setVapidDetails() {
          vapid += 1;
        },
        async sendNotification(subscription) {
          llamadas.push(subscription.endpoint);
          return { statusCode: 201 };
        },
      },
      { publicKey: 'publica', privateKey: 'privada', subject: 'mailto:notificaciones@example.com' },
      [{
        endpoint: local,
        p256dh: 'clavep256',
        auth: 'claveauth',
        jugadorId: null,
        userId: 'cuenta',
        esAdmin: false,
      }],
      { title: 'Prueba', body: 'Cuerpo', url: '/' },
      async () => {},
      {
        info: (mensaje) => logs.push(mensaje),
        error: (mensaje) => logs.push(mensaje),
      },
    );

    expect(resultado, 'No hay envío ni fallo de red').toEqual({ enviados: 0, fallos: 0 });
    expect(llamadas, 'sendNotification no se llama').toEqual([]);
    expect(vapid, 'Ni siquiera se preparan las claves').toBe(0);
    expect(logs.join('\n'), 'La fila queda registrada').toContain('no permitido');
    expect(logs.join('\n'), 'El registro no lleva el endpoint entero').not.toContain(local);
  });
});
