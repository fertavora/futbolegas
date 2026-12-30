import { createHash, randomBytes } from 'crypto';
import { expect, test } from '@playwright/test';
import { adminRest } from './helpers/adminRest';
import { RegistroPage } from './pageobjects/RegistroPage';
import { TEXTOS_REGISTRO_CERRADO, URL_DEMO_PUBLICA } from '@/lib/registroCerrado';

function tokenNuevo() {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  return { token, tokenHash };
}

test('con el registro abierto /registro redirige al acceso de jugadores', async ({ page }) => {
  await test.step('el alta ya no es un formulario de correo', async () => {
    await page.goto('/registro');
    await expect(page, 'El registro abierto vuelve al acceso').toHaveURL(/\/acceso-jugadores/);
    await expect(page.getByTestId('registroForm'), 'No hay formulario de alta').toHaveCount(0);
    await expect(page.getByTestId('botonContinuarGoogle'), 'El acceso abierto ofrece Google').toBeVisible();
  });
});

test('con el registro abierto el acceso ofrece Google y el texto de primera vez', async ({ page }) => {
  await test.step('no queda el enlace de invitación ni el alta por correo', async () => {
    await page.goto('/acceso-jugadores');
    await expect(page.getByTestId('tituloAccesoJugadores'), 'El acceso de jugadores carga').toBeVisible();
    await expect(page.getByTestId('botonContinuarGoogle'), 'El botón principal es Google').toHaveText('Entrar con Google');
    await expect(page.getByTestId('notaPrimeraVez'), 'El texto de primera vez invita a crear el grupo').toContainText('crea tu grupo');
    await expect(page.getByTestId('linkRegistro'), 'Ya no hay enlace a /registro').toHaveCount(0);
    await expect(page.getByTestId('linkAccesoAdmin'), 'No hay enlace visible a /login').toHaveCount(0);
    await expect(page.getByTestId('notaInvitacion'), 'No queda la nota de invitación').toHaveCount(0);
  });
});

test('con el registro cerrado el acceso muestra la tarjeta y no Google', async ({ page }) => {
  await test.step('la home cerrada reutiliza el aviso y deja las cuentas de prueba', async () => {
    await page.goto('/acceso-jugadores?cerrado=1');
    await expect(page.getByTestId('avisoRegistroCerrado'), 'Aparece la tarjeta de registro cerrado').toBeVisible();
    await expect(page.getByTestId('tituloRegistroCerrado'), 'El título es el de la tarjeta').toHaveText(TEXTOS_REGISTRO_CERRADO.titulo);
    await expect(page.getByTestId('botonProbarDemo'), 'La tarjeta lleva a la demo').toHaveAttribute('href', URL_DEMO_PUBLICA);
    await expect(page.getByTestId('botonContinuarGoogle'), 'Con el registro cerrado no hay botón de Google').toHaveCount(0);
    await expect(page.getByTestId('accesoPruebaForm'), 'En local y QA siguen las cuentas de prueba').toBeVisible();
    await expect(page.getByTestId('linkAccesoAdmin'), 'No hay enlace visible a /login').toHaveCount(0);
    await expect(page.getByTestId('barraInferior'), 'Sin sesión no hay barra inferior').toHaveCount(0);
    await expect(page.getByTestId('linkEntrar'), 'En la home cerrada no hace falta Entrar').toHaveCount(0);
  });
});

test('el callback de OAuth con signups deshabilitados abre la tarjeta de registro cerrado', async ({ page, request, baseURL }) => {
  await test.step('el callback redirige a /registro cerrado', async () => {
    expect(baseURL, 'BASE_URL define el origen local').toBeTruthy();
    const response = await request.get(
      '/auth/callback?error=signup_disabled&error_description=Signups%20not%20allowed%20for%20this%20instance',
      { maxRedirects: 0 },
    );
    expect(response.status(), 'El callback responde con redirección').toBe(307);
    const destino = new URL(response.headers()['location'] ?? '', baseURL);
    expect(destino.pathname, 'Un usuario nuevo acaba en /registro').toBe('/registro');
    expect(destino.searchParams.get('cerrado'), 'La redirección marca el registro cerrado').toBe('1');
  });

  await test.step('la tarjeta informativa sustituye al formulario', async () => {
    const registro = new RegistroPage(page);
    await registro.goto('/registro?cerrado=1');
    await expect(registro.avisoRegistroCerrado, 'Aparece el aviso de registro cerrado').toBeVisible();
    await expect(page.getByTestId('registroForm'), 'No se muestra el formulario de alta').toHaveCount(0);
    await expect(page.getByTestId('buttonRegistrarse'), 'No hay botón de alta').toHaveCount(0);
    await expect(registro.tituloRegistroCerrado, 'El título es el de la tarjeta').toHaveText(TEXTOS_REGISTRO_CERRADO.titulo);
    await expect(registro.textoRegistroCerrado, 'El cuerpo explica que no hay altas').toHaveText(TEXTOS_REGISTRO_CERRADO.cuerpo);
    await expect(registro.botonProbarDemo, 'El botón principal lleva a la demo').toHaveAttribute('href', URL_DEMO_PUBLICA);
    await expect(registro.linkIniciarSesionRegistroCerrado, 'El enlace secundario lleva al login').toHaveAttribute('href', '/acceso-jugadores');
    await expect(registro.iconoRegistroCerrado, 'Hay un icono informativo').toBeVisible();
    await expect(page.getByTestId('registroError'), 'No se enseña el error crudo de Supabase').toHaveCount(0);
  });
});

test('el callback de OAuth con invitación vuelve a /unirme cerrado', async ({ request, baseURL }) => {
  const token = 'b'.repeat(43);

  await test.step('si venía de una invitación, el destino es /unirme', async () => {
    expect(baseURL, 'BASE_URL define el origen local').toBeTruthy();
    const response = await request.get(
      `/auth/callback?error=access_denied&error_description=Signups%20not%20allowed%20for%20this%20instance&next=${encodeURIComponent(`/unirme/${token}`)}`,
      { maxRedirects: 0 },
    );
    expect(response.status(), 'El callback responde con redirección').toBe(307);
    const destino = new URL(response.headers()['location'] ?? '', baseURL);
    expect(destino.pathname, 'La invitación se conserva').toBe(`/unirme/${token}`);
    expect(destino.searchParams.get('cerrado'), 'La invitación muestra el alta cerrada').toBe('1');
  });
});

test('en /unirme el alta cerrada conserva la tarjeta y el login', async ({ page }) => {
  const { token, tokenHash } = tokenNuevo();
  const alta = await adminRest('/rest/v1/invitaciones', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({
      token_hash: tokenHash,
      expires_at: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
    }),
  });
  expect(alta.ok, 'Se guarda una invitación de prueba').toBeTruthy();

  try {
    await test.step('sin sesión se ve el grupo, el aviso y el login, no Google', async () => {
      await page.goto(`/unirme/${token}?cerrado=1`);
      await expect(page.getByTestId('escudoUnirme'), 'La tarjeta sigue mostrando el escudo').toBeVisible();
      await expect(page.getByTestId('tituloUnirme'), 'La tarjeta sigue mostrando el nombre del grupo').toBeVisible();
      await expect(page.getByTestId('tituloUnirme'), 'El nombre del grupo no está vacío').not.toHaveText('');
      await expect(page.getByTestId('avisoRegistroCerradoUnirme'), 'Aparece el aviso de invitación con registro cerrado').toBeVisible();
      await expect(page.getByTestId('nombreGrupoInvitacionCerrado'), 'El aviso nombra al grupo de esta invitación').not.toHaveText('');
      await expect(page.getByTestId('botonRegistroUnirme'), 'No se ofrece crear cuenta ni Google').toHaveCount(0);
      await expect(page.getByTestId('botonContinuarGoogle'), 'En /unirme cerrado no hay botón de Google').toHaveCount(0);
      await expect(page.getByTestId('botonLoginUnirme'), 'Quien ya tiene cuenta puede iniciar sesión').toBeVisible();
      await expect(page.getByTestId('botonLoginUnirme'), 'El login conserva el redirect a la invitación').toHaveAttribute(
        'href',
        `/acceso-jugadores?next=${encodeURIComponent(`/unirme/${token}`)}`,
      );
      await expect(page.getByTestId('linkDemoUnirme'), 'Se ofrece probar la demo').toHaveAttribute('href', URL_DEMO_PUBLICA);
      await expect(page.getByTestId('accesoPruebaForm'), 'En local y QA el acceso de prueba sigue disponible').toBeVisible();
    });
  } finally {
    await adminRest(`/rest/v1/invitaciones?token_hash=eq.${tokenHash}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    });
  }
});
