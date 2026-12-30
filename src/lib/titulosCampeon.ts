export type TituloCampeon = {
  temporadaId: number;
  nombre: string;
};

export type TituloOrdenable = TituloCampeon & {
  fechaInicio: string;
  fechaFin: string;
};

type TemporadaTitulo = {
  nombre: string;
  fecha_inicio: string;
  fecha_fin: string | null;
};

export type FilaTituloCampeon = {
  temporada_id: number;
  temporadas: TemporadaTitulo | TemporadaTitulo[] | null;
};

export type PillCampeon = {
  texto: string;
  ariaLabel: string;
};

export function ordenarTitulos<T extends TituloOrdenable>(titulos: readonly T[]): T[] {
  return [...titulos].sort((a, b) => {
    const porFin = b.fechaFin.localeCompare(a.fechaFin);
    if (porFin !== 0) return porFin;
    const porInicio = b.fechaInicio.localeCompare(a.fechaInicio);
    if (porInicio !== 0) return porInicio;
    return b.temporadaId - a.temporadaId;
  });
}

export function titulosDesdeFilas(filas: readonly FilaTituloCampeon[] | null | undefined): TituloCampeon[] {
  const planos: TituloOrdenable[] = [];
  for (const fila of filas ?? []) {
    const temporada = Array.isArray(fila.temporadas) ? fila.temporadas[0] : fila.temporadas;
    if (!temporada?.nombre || fila.temporada_id == null) continue;
    planos.push({
      temporadaId: fila.temporada_id,
      nombre: temporada.nombre,
      fechaInicio: temporada.fecha_inicio,
      fechaFin: temporada.fecha_fin ?? temporada.fecha_inicio,
    });
  }
  return ordenarTitulos(planos).map(({ temporadaId, nombre }) => ({ temporadaId, nombre }));
}

/** Estrellas sobre el avatar. Hasta 5, una por título. A partir de 6, una y la cuenta. */
export function estrellasSobreAvatar(total: number): {
  estrellas: number;
  marca: string | null;
  etiqueta: string;
} {
  if (total <= 0) return { estrellas: 0, marca: null, etiqueta: '' };
  const etiqueta = total === 1 ? '1 título de campeón' : `${total} títulos de campeón`;
  if (total > 5) return { estrellas: 1, marca: `×${total}`, etiqueta };
  return { estrellas: total, marca: null, etiqueta };
}

/** Una pill por temporada. A partir de 3, un solo resumen con las temporadas en el aria-label. */
export function pillsCampeon(titulos: readonly Pick<TituloCampeon, 'nombre'>[]): PillCampeon[] {
  if (titulos.length === 0) return [];
  if (titulos.length >= 3) {
    return [{
      texto: `Campeón ×${titulos.length}`,
      ariaLabel: `Campeón ${titulos.map((titulo) => titulo.nombre).join(', ')}`,
    }];
  }
  return titulos.map((titulo) => ({
    texto: `Campeón ${titulo.nombre}`,
    ariaLabel: `Campeón ${titulo.nombre}`,
  }));
}
