/** El alta solo se ofrece al admin, y solo cuando no hay un próximo partido. */
export function mostrarCrearPartido(input: {
  sesionLista: boolean;
  esAdmin: boolean;
  hayPartido: boolean;
}): boolean {
  return input.sesionLista && input.esAdmin && !input.hayPartido;
}
