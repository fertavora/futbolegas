export type FilaEncuesta = {
  id: string;
  created_at: string;
  frecuencia: string;
  rol: string;
  tamano: string;
  organizacion: string[] | null;
  organizacion_otra: string | null;
  util: string[] | null;
  precio_barato: string | null;
  precio_caro: string | null;
  precio_demasiado_caro: string | null;
  crearia_grupo: string | null;
  crearia_grupo_porque: string | null;
  organizador_pagaria: string | null;
  organizador_pagaria_porque: string | null;
  mejoras: string | null;
  email: string | null;
  consentimiento: boolean;
  consentimiento_at: string | null;
};

export type ConteoOpcion = { id: string; etiqueta: string; n: number; pct: number };
export type PreguntaConteo = { n: number; opciones: ConteoOpcion[] };

export const ETIQUETAS_ENCUESTA: Record<string, string> = {
  cada_semana: 'Cada semana',
  cada_dos_semanas: 'Cada dos semanas',
  una_vez_al_mes: 'Una vez al mes',
  de_vez_en_cuando: 'De vez en cuando',
  organizo: 'Organizo',
  juego: 'Juego',
  ambas: 'Las dos cosas',
  menos_10: 'Menos de 10',
  entre_10_15: 'Entre 10 y 15',
  entre_16_20: 'Entre 16 y 20',
  mas_20: 'Más de 20',
  whatsapp: 'Grupo de WhatsApp',
  excel: 'Excel o Google Sheets',
  otra: 'Otra app',
  nada: 'Nada en concreto',
  apuntarse: 'Apuntarse a cada partido',
  cola: 'Titulares y suplentes en cola',
  equipos: 'Equipos nuevos y equilibrados en cada partido',
  clasificacion: 'Clasificación individual y temporadas con campeón',
  campos: 'Campos en el mapa',
  avisos: 'Avisos push',
  menos_15: 'Menos de 15 €',
  '15_24': '15–24 €',
  '25_34': '25–34 €',
  '35_49': '35–49 €',
  '50_mas': '50 € o más',
  si: 'Sí',
  quiza: 'Quizá',
  no: 'No',
};

function etiqueta(id: string): string {
  return ETIQUETAS_ENCUESTA[id] ?? id;
}

function porcentajes(conteos: { id: string; n: number }[], total: number): ConteoOpcion[] {
  return conteos.map((item) => ({
    id: item.id,
    etiqueta: etiqueta(item.id),
    n: item.n,
    pct: total > 0 ? Math.round((item.n / total) * 1000) / 10 : 0,
  }));
}

function contarCampo(filas: FilaEncuesta[], campo: keyof FilaEncuesta, opciones: string[]): PreguntaConteo {
  const mapa = new Map(opciones.map((id) => [id, 0]));
  let total = 0;
  for (const fila of filas) {
    const valor = fila[campo];
    if (typeof valor !== 'string' || !mapa.has(valor)) continue;
    mapa.set(valor, (mapa.get(valor) ?? 0) + 1);
    total += 1;
  }
  return { n: total, opciones: porcentajes(opciones.map((id) => ({ id, n: mapa.get(id) ?? 0 })), total) };
}

function contarMulti(filas: FilaEncuesta[], campo: 'organizacion' | 'util', opciones: string[]): PreguntaConteo {
  const mapa = new Map(opciones.map((id) => [id, 0]));
  let total = 0;
  for (const fila of filas) {
    const valores = fila[campo];
    if (!Array.isArray(valores) || valores.length === 0) continue;
    total += 1;
    for (const valor of valores) {
      if (mapa.has(valor)) mapa.set(valor, (mapa.get(valor) ?? 0) + 1);
    }
  }
  return { n: total, opciones: porcentajes(opciones.map((id) => ({ id, n: mapa.get(id) ?? 0 })), total) };
}

function textos(filas: FilaEncuesta[], campo: keyof FilaEncuesta): { id: string; texto: string; cuando: string }[] {
  return filas
    .filter((fila) => typeof fila[campo] === 'string' && String(fila[campo]).trim())
    .map((fila) => ({
      id: fila.id,
      texto: String(fila[campo]).trim(),
      cuando: fila.created_at,
    }));
}

export function agregarEncuesta(filas: FilaEncuesta[]) {
  const emails = filas
    .filter((fila) => fila.consentimiento && fila.email)
    .map((fila) => ({
      id: fila.id,
      email: fila.email as string,
      cuando: fila.consentimiento_at ?? fila.created_at,
    }));

  return {
    total: filas.length,
    porRol: contarCampo(filas, 'rol', ['organizo', 'juego', 'ambas']),
    frecuencia: contarCampo(filas, 'frecuencia', ['cada_semana', 'cada_dos_semanas', 'una_vez_al_mes', 'de_vez_en_cuando']),
    tamano: contarCampo(filas, 'tamano', ['menos_10', 'entre_10_15', 'entre_16_20', 'mas_20']),
    organizacion: contarMulti(filas, 'organizacion', ['whatsapp', 'excel', 'otra', 'nada']),
    util: contarMulti(filas, 'util', ['apuntarse', 'cola', 'equipos', 'clasificacion', 'campos', 'avisos']),
    precioBarato: contarCampo(filas, 'precio_barato', ['menos_15', '15_24', '25_34', '35_49', '50_mas']),
    precioCaro: contarCampo(filas, 'precio_caro', ['menos_15', '15_24', '25_34', '35_49', '50_mas']),
    precioDemasiadoCaro: contarCampo(filas, 'precio_demasiado_caro', ['menos_15', '15_24', '25_34', '35_49', '50_mas']),
    creariaGrupo: contarCampo(filas, 'crearia_grupo', ['si', 'quiza', 'no']),
    organizadorPagaria: contarCampo(filas, 'organizador_pagaria', ['si', 'quiza', 'no']),
    organizacionOtra: textos(filas, 'organizacion_otra'),
    creariaPorque: textos(filas, 'crearia_grupo_porque'),
    pagariaPorque: textos(filas, 'organizador_pagaria_porque'),
    mejoras: textos(filas, 'mejoras'),
    emails,
    emailsConConsentimiento: emails.length,
  };
}

function csvCelda(valor: string): string {
  const seguro = /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
  if (/[",\n\r]/.test(seguro)) return `"${seguro.replace(/"/g, '""')}"`;
  return seguro;
}

export function csvEncuesta(filas: FilaEncuesta[]): string {
  const cabecera = [
    'id',
    'created_at',
    'frecuencia',
    'rol',
    'tamano',
    'organizacion',
    'organizacion_otra',
    'util',
    'precio_barato',
    'precio_caro',
    'precio_demasiado_caro',
    'crearia_grupo',
    'crearia_grupo_porque',
    'organizador_pagaria',
    'organizador_pagaria_porque',
    'mejoras',
    'email',
    'consentimiento',
    'consentimiento_at',
  ];
  const lineas = [cabecera.join(',')];
  for (const fila of filas) {
    lineas.push([
      fila.id,
      fila.created_at,
      fila.frecuencia,
      fila.rol,
      fila.tamano,
      (fila.organizacion ?? []).join('|'),
      fila.organizacion_otra ?? '',
      (fila.util ?? []).join('|'),
      fila.precio_barato ?? '',
      fila.precio_caro ?? '',
      fila.precio_demasiado_caro ?? '',
      fila.crearia_grupo ?? '',
      fila.crearia_grupo_porque ?? '',
      fila.organizador_pagaria ?? '',
      fila.organizador_pagaria_porque ?? '',
      fila.mejoras ?? '',
      fila.email ?? '',
      fila.consentimiento ? 'si' : 'no',
      fila.consentimiento_at ?? '',
    ].map((celda) => csvCelda(String(celda))).join(','));
  }
  return `${lineas.join('\n')}\n`;
}
