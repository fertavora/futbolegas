export function resumenHorario(dia: string | null | undefined, hora: string | null | undefined): string {
  const diaLimpio = typeof dia === 'string' ? dia.trim() : '';
  const horaLimpia = typeof hora === 'string' ? hora.trim().slice(0, 5) : '';
  const diaTexto = diaLimpio ? diaLimpio.charAt(0).toUpperCase() + diaLimpio.slice(1) : '';
  if (diaTexto && horaLimpia) return `${diaTexto} · ${horaLimpia}`;
  return diaTexto || horaLimpia || 'Sin indicar';
}

export function resumenCampo(nombre: string | null | undefined): string {
  const limpio = typeof nombre === 'string' ? nombre.trim() : '';
  return limpio || 'Sin campo habitual';
}

export function resumenPuntos(victoria: number, empate: number, derrota: number): string {
  return `${victoria} · ${empate} · ${derrota}`;
}

export function resumenAdministradores(cantidad: number): string {
  return cantidad === 1 ? '1 administrador' : `${cantidad} administradores`;
}

export function resumenObjeciones(cantidad: number): string {
  if (cantidad <= 0) return 'Ninguna pendiente';
  return cantidad === 1 ? '1 pendiente' : `${cantidad} pendientes`;
}

export function resumenInvitaciones(cantidad: number): string {
  if (cantidad <= 0) return 'Ninguna pendiente';
  return cantidad === 1 ? '1 pendiente' : `${cantidad} pendientes`;
}

export function resumenTemporada(nombre: string | null | undefined): string {
  const limpio = typeof nombre === 'string' ? nombre.trim() : '';
  return limpio || 'Sin temporada activa';
}

export function resumenJugadores(cantidad: number): string {
  return cantidad === 1 ? '1 jugador' : `${cantidad} jugadores`;
}

export function resumenPartido(fechaTexto: string | null | undefined): string {
  const limpio = typeof fechaTexto === 'string' ? fechaTexto.trim() : '';
  return limpio || 'Sin partido programado';
}
