import { esErrorRegistroCerrado } from '@/lib/registroCerrado';

const MENSAJE_GENERICO = 'No se pudo iniciar sesión. Inténtalo de nuevo.';
const MENSAJE_CREDENCIALES = 'Correo o contraseña incorrectos.';
const MENSAJE_CONFIRMAR = 'Debes confirmar tu correo antes de iniciar sesión.';
const MENSAJE_LIMITE = 'Demasiados intentos. Espera un momento e inténtalo de nuevo.';
const MENSAJE_BLOQUEADA = 'Esta cuenta está bloqueada.';
const MENSAJE_REGISTRO = 'El registro de cuentas nuevas está desactivado.';
const MENSAJE_RED = 'No se pudo conectar. Comprueba la red e inténtalo de nuevo.';
const MENSAJE_YA_REGISTRADO = 'Ese correo ya tiene una cuenta. Inicia sesión.';
const MENSAJE_PASSWORD = 'La contraseña tiene que tener al menos 6 caracteres.';
const MENSAJE_EMAIL = 'El correo no es válido.';

const YA_TRADUCIDOS = new Set([
  MENSAJE_GENERICO,
  MENSAJE_CREDENCIALES,
  MENSAJE_CONFIRMAR,
  MENSAJE_LIMITE,
  MENSAJE_BLOQUEADA,
  MENSAJE_REGISTRO,
  MENSAJE_RED,
  MENSAJE_YA_REGISTRADO,
  MENSAJE_PASSWORD,
  MENSAJE_EMAIL,
  'Credenciales no válidas',
  'No se pudo entrar',
]);

function textoDe(error: unknown): string {
  if (!error) return '';
  if (typeof error === 'string') return error;
  if (typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    return error.message;
  }
  return '';
}

/** Traduce el error de GoTrue/Supabase Auth a un mensaje en español. */
export function mensajeErrorAuth(error: unknown): string {
  if (esErrorRegistroCerrado(error)) return MENSAJE_REGISTRO;

  const texto = textoDe(error).trim();
  if (!texto) return MENSAJE_GENERICO;
  if (YA_TRADUCIDOS.has(texto)) {
    if (texto === 'Credenciales no válidas') return MENSAJE_CREDENCIALES;
    if (texto === 'No se pudo entrar') return MENSAJE_GENERICO;
    return texto;
  }
  const lower = texto.toLocaleLowerCase('en-US');

  if (
    lower.includes('invalid login credentials')
    || lower.includes('invalid credentials')
    || lower.includes('invalid_credentials')
    || lower.includes('user not found')
  ) {
    return MENSAJE_CREDENCIALES;
  }

  if (lower.includes('email not confirmed') || lower.includes('email_not_confirmed')) {
    return MENSAJE_CONFIRMAR;
  }

  if (
    lower.includes('too many requests')
    || lower.includes('rate limit')
    || lower.includes('over_request_rate_limit')
    || lower.includes('over_email_send_rate_limit')
    || lower.includes('429')
  ) {
    return MENSAJE_LIMITE;
  }

  if (lower.includes('user is banned') || lower.includes('user_banned')) {
    return MENSAJE_BLOQUEADA;
  }

  if (
    lower.includes('already registered')
    || lower.includes('user already registered')
    || lower.includes('email_exists')
  ) {
    return MENSAJE_YA_REGISTRADO;
  }

  if (lower.includes('password') && (lower.includes('least') || lower.includes('short') || lower.includes('weak'))) {
    return MENSAJE_PASSWORD;
  }

  if (lower.includes('invalid email') || lower.includes('unable to validate email')) {
    return MENSAJE_EMAIL;
  }

  if (lower.includes('network') || lower.includes('fetch')) {
    return MENSAJE_RED;
  }

  return MENSAJE_GENERICO;
}
