export type CuentaPrueba = { email: string; password: string };

export function cuentaJugadorPrincipal(): CuentaPrueba {
  return {
    email: process.env.TEST_PLAYER_EMAIL || 'jugador1@litoralbeach.com',
    password: process.env.TEST_PLAYER_PASSWORD || 'password123',
  };
}

export function cuentaJugadorSecundario(): CuentaPrueba {
  return {
    email: process.env.TEST_PLAYER2_EMAIL || 'jugador2@litoralbeach.com',
    password: process.env.TEST_PLAYER2_PASSWORD || 'password123',
  };
}

export function cuentaJugadorSinFicha(): CuentaPrueba {
  return {
    email: process.env.TEST_PLAYER_NUEVO_EMAIL || 'jugador-nuevo@litoralbeach.com',
    password: process.env.TEST_PLAYER_NUEVO_PASSWORD || 'password123',
  };
}

export function nombreCuentaNueva(): string {
  return process.env.TEST_PLAYER_NUEVO_NAME || 'Cuenta de prueba';
}
