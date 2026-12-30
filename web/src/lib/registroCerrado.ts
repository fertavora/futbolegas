/** Solo el valor exacto `true` cierra el registro. Ausente u otro valor = abierto. */
export function registroCerrado(): boolean {
  return process.env.NEXT_PUBLIC_REGISTRO_CERRADO === 'true';
}
