import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Nivel, Posicion } from '../../src/lib/playerOptions.ts';
import {
  ETIQUETA_ALGO_DESIGUALES,
  ETIQUETA_MUY_PAREJOS,
  UMBRAL_MUY_PAREJOS,
  avisosDePlantilla,
  equilibrarEquipos,
  etiquetaEquilibrio,
  historialDeAlineaciones,
  notasDeEquipos,
  puedeGenerarAutomaticamente,
  recuentoPuestos,
  resumirCompaneros,
  textoNivelMedio,
  textoOtraPropuesta,
  textoContadorPropuesta,
  flechasPropuesta,
  textoPuestos,
  valorNivel,
  ABREVIATURAS_PUESTO,
  type JugadorEquilibrio,
  type PartidoHistorial,
} from '../../src/lib/equilibrarEquipos.ts';

const PUESTOS_14: Posicion[] = [
  'defensa', 'defensa', 'defensa', 'defensa', 'defensa', 'defensa',
  'mediocampista', 'mediocampista', 'mediocampista', 'mediocampista',
  'delantero', 'delantero', 'delantero', 'delantero',
];

function plantilla(niveles?: (Nivel | null)[], nombres?: string[]): JugadorEquilibrio[] {
  return PUESTOS_14.map((posicion, indice) => ({
    id: indice + 1,
    nombre: nombres?.[indice] ?? `Jugador ${indice + 1}`,
    posicion,
    nivel: niveles ? niveles[indice] ?? 'federado' : 'federado',
  }));
}

function suma(ids: number[], jugadores: JugadorEquilibrio[]): number {
  return ids.reduce((total, id) => total + valorNivel(jugadores.find((jugador) => jugador.id === id)?.nivel), 0);
}

function convocatoria(total: 14 | 16, leyendas: number): JugadorEquilibrio[] {
  const ciclo: Posicion[] = ['defensa', 'mediocampista', 'delantero'];
  return Array.from({ length: total }, (_, indice) => ({
    id: indice + 1,
    nombre: `Jugador ${indice + 1}`,
    posicion: ciclo[indice % ciclo.length],
    nivel: indice < leyendas ? 'leyenda' : indice % 2 === 0 ? 'federado' : 'paquete',
  }));
}

function assertSumaMinima(jugadores: JugadorEquilibrio[]) {
  const resultado = equilibrarEquipos(jugadores, [], 0);
  assert.equal(resultado.ok, true);
  if (!resultado.ok) return;
  const diferencia = Math.abs(suma(resultado.primero, jugadores) - suma(resultado.segundo, jugadores));
  assert.equal(diferencia, diferenciaMinima(jugadores));
  const leyendasDe = (ids: number[]) => ids.filter((id) => jugadores.find((jugador) => jugador.id === id)?.nivel === 'leyenda').length;
  const totalLeyendas = leyendasDe([...resultado.primero, ...resultado.segundo]);
  if (totalLeyendas === 0) {
    assert.equal(leyendasDe(resultado.primero), 0);
    assert.equal(leyendasDe(resultado.segundo), 0);
  }
  if (totalLeyendas === 1) {
    assert.notEqual(leyendasDe(resultado.primero), leyendasDe(resultado.segundo));
  }
}

function diferenciaPuestos(rosa: number[], amarillo: number[], jugadores: JugadorEquilibrio[]) {
  const de = (ids: number[]) => recuentoPuestos(ids.map((id) => jugadores.find((jugador) => jugador.id === id)?.posicion));
  const a = de(rosa);
  const b = de(amarillo);
  for (const puesto of ABREVIATURAS_PUESTO) {
    assert.ok(Math.abs(a[puesto] - b[puesto]) <= 1, `${puesto} se desequilibra`);
  }
}

function combinaciones<T>(items: T[], cuantos: number, visitar: (elegidos: T[]) => void) {
  const actual: T[] = [];
  const recorrer = (inicio: number) => {
    if (actual.length === cuantos) {
      visitar([...actual]);
      return;
    }
    for (let indice = inicio; indice < items.length; indice += 1) {
      actual.push(items[indice]);
      recorrer(indice + 1);
      actual.pop();
    }
  };
  recorrer(0);
}

function diferenciaMinima(jugadores: JugadorEquilibrio[]): number {
  const grupos = new Map<string, JugadorEquilibrio[]>();
  for (const jugador of jugadores) {
    const clave = jugador.posicion ?? 'flex';
    const lista = grupos.get(clave) ?? [];
    lista.push(jugador);
    grupos.set(clave, lista);
  }
  const listas = [...grupos.values()];
  let mejor = Infinity;
  const recorrer = (indice: number, sumaRosa: number, sumaAmarillo: number) => {
    if (indice === listas.length) {
      mejor = Math.min(mejor, Math.abs(sumaRosa - sumaAmarillo));
      return;
    }
    const grupo = listas[indice];
    const opciones = grupo.length % 2 === 0
      ? [grupo.length / 2]
      : [Math.floor(grupo.length / 2), Math.ceil(grupo.length / 2)];
    for (const cuantos of opciones) {
      combinaciones(grupo, cuantos, (elegidos) => {
        const enRosa = new Set(elegidos.map((jugador) => jugador.id));
        let rosa = sumaRosa;
        let amarillo = sumaAmarillo;
        for (const jugador of grupo) {
          const valor = valorNivel(jugador.nivel);
          if (enRosa.has(jugador.id)) rosa += valor;
          else amarillo += valor;
        }
        recorrer(indice + 1, rosa, amarillo);
      });
    }
  };
  recorrer(0, 0, 0);
  return mejor;
}

describe('escala de nivel y textos', () => {
  it('Paquete vale 1, Federado 2, Leyenda 3 y el hueco cuenta como Federado', () => {
    assert.equal(valorNivel('paquete'), 1);
    assert.equal(valorNivel('federado'), 2);
    assert.equal(valorNivel('leyenda'), 3);
    assert.equal(valorNivel(null), 2);
    assert.equal(valorNivel(undefined), 2);
  });

  it('formatea el nivel medio con una coma decimal', () => {
    assert.equal(textoNivelMedio(2), '2,0');
    assert.equal(textoNivelMedio(2.1), '2,1');
    assert.equal(textoNivelMedio(7 / 3), '2,3');
    assert.equal(textoNivelMedio(1.5), '1,5');
  });

  it('el pill depende de la diferencia de medias y el umbral es 0,25', () => {
    assert.equal(UMBRAL_MUY_PAREJOS, 0.25);
    assert.equal(etiquetaEquilibrio(2, 2.25), ETIQUETA_MUY_PAREJOS);
    assert.equal(etiquetaEquilibrio(2, 2.26), ETIQUETA_ALGO_DESIGUALES);
    assert.equal(etiquetaEquilibrio(2, 2), ETIQUETA_MUY_PAREJOS);
  });

  it('resume los puestos con las abreviaturas DEF MED DEL', () => {
    const texto = textoPuestos(recuentoPuestos(['defensa', 'defensa', null, 'delantero']));
    assert.equal(texto, 'DEF 2 · MED 0 · DEL 1');
  });

  it('avisa de quienes no tienen nivel o posición, con el singular', () => {
    assert.deepEqual(
      avisosDePlantilla([
        { nivel: null, posicion: 'defensa' },
        { nivel: null, posicion: null },
      ]),
      [
        '2 jugadores sin nivel: se cuentan como Federado',
        '1 jugador sin posición: no entra en el reparto por puesto',
      ],
    );
    assert.deepEqual(
      avisosDePlantilla([{ nivel: null, posicion: 'defensa' }]),
      ['1 jugador sin nivel: se cuenta como Federado'],
    );
  });
});

describe('equilibrarEquipos', () => {
  it('rechaza tamaños que no sean 14 o 16', () => {
    assert.equal(puedeGenerarAutomaticamente(14), true);
    assert.equal(puedeGenerarAutomaticamente(16), true);
    assert.equal(puedeGenerarAutomaticamente(13), false);
    assert.equal(equilibrarEquipos(plantilla().slice(0, 13), [], 0).ok, false);
    assert.equal(equilibrarEquipos([], null, 0).ok, false);
  });

  it('parte 14 en 7 y 7, y 16 en 8 y 8, sin repetir ni dejar a nadie fuera', () => {
    const catorce = equilibrarEquipos(plantilla(), [], 0);
    assert.equal(catorce.ok, true);
    if (!catorce.ok) return;
    assert.equal(catorce.primero.length, 7);
    assert.equal(catorce.segundo.length, 7);
    assert.equal(new Set([...catorce.primero, ...catorce.segundo]).size, 14);

    const dieciseis = plantilla();
    dieciseis.push(
      { id: 15, nombre: 'Jugador 15', posicion: 'mediocampista', nivel: 'federado' },
      { id: 16, nombre: 'Jugador 16', posicion: 'mediocampista', nivel: 'paquete' },
    );
    const resultado = equilibrarEquipos(dieciseis, [], 0);
    assert.equal(resultado.ok, true);
    if (!resultado.ok) return;
    assert.equal(resultado.primero.length, 8);
    assert.equal(resultado.segundo.length, 8);
    diferenciaPuestos(resultado.primero, resultado.segundo, dieciseis);
  });

  it('sin ninguna leyenda minimiza la suma de nivel, en 14 y en 16', () => {
    for (const total of [14, 16] as const) {
      const jugadores = convocatoria(total, 0);
      assert.equal(jugadores.filter((jugador) => jugador.nivel === 'leyenda').length, 0);
      assertSumaMinima(jugadores);
    }
  });

  it('con una sola leyenda no reserva cupo y minimiza la suma, en 14 y en 16', () => {
    for (const total of [14, 16] as const) {
      const jugadores = convocatoria(total, 1);
      assert.equal(jugadores.filter((jugador) => jugador.nivel === 'leyenda').length, 1);
      assertSumaMinima(jugadores);
    }
  });

  it('minimiza la diferencia de nivel dentro del reparto por puesto', () => {
    const niveles: Nivel[] = [
      'federado', 'federado',
      'leyenda', 'federado', 'federado', 'paquete',
      'leyenda', 'paquete', 'federado', 'federado',
      'leyenda', 'paquete', 'federado', 'paquete',
    ];
    const jugadores = plantilla(niveles);
    const resultado = equilibrarEquipos(jugadores, [], 0);
    assert.equal(resultado.ok, true);
    if (!resultado.ok) return;
    const diferencia = Math.abs(suma(resultado.primero, jugadores) - suma(resultado.segundo, jugadores));
    assert.equal(diferencia, diferenciaMinima(jugadores));
    diferenciaPuestos(resultado.primero, resultado.segundo, jugadores);
  });

  it('trata el nivel vacío como Federado a la hora de repartir', () => {
    const conHueco = plantilla();
    conHueco[4] = { ...conHueco[4], nivel: null };
    const conFederado = plantilla();
    const hueco = equilibrarEquipos(conHueco, [], 0);
    const federado = equilibrarEquipos(conFederado, [], 0);
    assert.equal(hueco.ok, true);
    assert.equal(federado.ok, true);
    if (!hueco.ok || !federado.ok) return;
    assert.deepEqual(hueco.primero, federado.primero);
    assert.deepEqual(hueco.avisos, ['1 jugador sin nivel: se cuenta como Federado']);
  });

  it('separa a quienes llevan tres partidos seguidos juntos y lo explica', () => {
    const nombres = PUESTOS_14.map((_, indice) => `Jugador ${indice + 1}`);
    nombres[2] = 'Juan';
    nombres[3] = 'Pedro';
    const jugadores = plantilla(undefined, nombres);
    const historial: PartidoHistorial[] = [
      { equipos: [[3, 4], [1]] },
      { equipos: [[3, 4], [2]] },
      { equipos: [[4, 3], [7]] },
    ];
    const resultado = equilibrarEquipos(jugadores, historial, 0);
    assert.equal(resultado.ok, true);
    if (!resultado.ok) return;
    const rosa = new Set(resultado.primero);
    assert.notEqual(rosa.has(3), rosa.has(4));
    assert.ok(
      resultado.notas.includes('Juan y Pedro, rivales: jugaron juntos los últimos 3 partidos'),
      resultado.notas.join(' | '),
    );
    assert.ok(resultado.notas.length <= 3);
  });

  it('no pasa de tres notas aunque haya más parejas separadas', () => {
    const jugadores = plantilla();
    const historial: PartidoHistorial[] = [0, 1, 2].map(() => ({
      equipos: [
        [3, 4],
        [5, 6],
        [7, 8],
        [9, 10],
      ],
    }));
    const resultado = equilibrarEquipos(jugadores, historial, 0);
    assert.equal(resultado.ok, true);
    if (!resultado.ok) return;
    assert.equal(resultado.notas.length, 3);
    for (const nota of resultado.notas) {
      assert.match(nota, /rivales: jugaron juntos los últimos 3 partidos/);
    }
  });

  it('la misma semilla es determinista y otra semilla puede cambiar el reparto', () => {
    const jugadores = plantilla();
    assert.deepEqual(equilibrarEquipos(jugadores, [], 0), equilibrarEquipos(jugadores, null, 0));
    const primera = equilibrarEquipos(jugadores, [], 0);
    const segunda = equilibrarEquipos(jugadores, [], 1);
    assert.equal(primera.ok, true);
    assert.equal(segunda.ok, true);
    if (!primera.ok || !segunda.ok) return;
    assert.equal(primera.indice, 1);
    assert.equal(segunda.indice, 2);
    assert.ok(primera.total >= 2);
    assert.equal(primera.total, segunda.total);
    assert.notDeepEqual(primera.primero, segunda.primero);
    assert.equal(Math.abs(suma(segunda.primero, jugadores) - suma(segunda.segundo, jugadores)), 0);
  });

  it('ofrece como máximo tres propuestas distintas y no vuelve a la primera', () => {
    const jugadores = plantilla();
    const propuestas = [0, 1, 2].map((semilla) => equilibrarEquipos(jugadores, [], semilla));
    const rosas: string[] = [];
    for (const [indice, propuesta] of propuestas.entries()) {
      assert.equal(propuesta.ok, true, `semilla ${indice}`);
      if (!propuesta.ok) return;
      assert.equal(propuesta.total, 3);
      assert.equal(propuesta.indice, indice + 1);
      rosas.push(propuesta.primero.join(','));
    }
    assert.equal(new Set(rosas).size, 3);
    const cuarta = equilibrarEquipos(jugadores, [], 3);
    assert.equal(cuarta.ok, false);
    if (!cuarta.ok) {
      assert.equal(cuarta.motivo, 'semilla');
      assert.equal(cuarta.total, 3);
    }
    assert.equal(textoContadorPropuesta(2, 3), 'Propuesta 2 de 3');
    assert.equal(textoOtraPropuesta(3, 3), 'Ya has visto las 3 propuestas');
    assert.equal(textoOtraPropuesta(2, 2), 'Ya has visto las 2 propuestas');
    assert.deepEqual(flechasPropuesta(0, 1), { anterior: false, siguiente: false });
    assert.deepEqual(flechasPropuesta(0, 2), { anterior: false, siguiente: true });
    assert.deepEqual(flechasPropuesta(1, 2), { anterior: true, siguiente: false });
    assert.deepEqual(flechasPropuesta(1, 3), { anterior: true, siguiente: true });
  });

  it('con un único reparto viable no hay segunda propuesta', () => {
    const jugadores: JugadorEquilibrio[] = Array.from({ length: 14 }, (_, indice) => ({
      id: indice + 1,
      nombre: `Jugador ${indice + 1}`,
      posicion: 'defensa',
      nivel: 'federado',
    }));
    const historial: PartidoHistorial[] = [];
    for (const otro of [2, 3, 4, 5, 6, 7, 8]) {
      for (let vez = 0; vez < 3; vez += 1) historial.push({ equipos: [[1, otro]] });
    }
    const unica = equilibrarEquipos(jugadores, historial, 0);
    assert.equal(unica.ok, true);
    if (!unica.ok) return;
    assert.equal(unica.total, 1);
    assert.equal(unica.indice, 1);
    assert.deepEqual(unica.primero, [1, 9, 10, 11, 12, 13, 14]);
    const segunda = equilibrarEquipos(jugadores, historial, 1);
    assert.equal(segunda.ok, false);
    if (!segunda.ok) {
      assert.equal(segunda.motivo, 'semilla');
      assert.equal(segunda.total, 1);
    }
    assert.equal(textoOtraPropuesta(1, 1), 'No hay otra propuesta igual de equilibrada');
  });

  it('recalcula las notas si el admin cambia un lado', () => {
    const jugadores = plantilla(undefined, PUESTOS_14.map((_, indice) => (indice === 2 ? 'Juan' : indice === 3 ? 'Pedro' : `J${indice + 1}`)));
    const companeros = resumirCompaneros([
      { equipos: [[3, 4]] },
      { equipos: [[3, 4]] },
      { equipos: [[3, 4]] },
    ], jugadores.map((jugador) => jugador.id));
    const juntos = notasDeEquipos(jugadores, [3, 4], [1, 2], companeros);
    const separados = notasDeEquipos(jugadores, [3, 1], [4, 2], companeros);
    assert.equal(juntos.length, 0);
    assert.equal(separados[0], 'Juan y Pedro, rivales: jugaron juntos los últimos 3 partidos');
  });
});

describe('historial de alineaciones', () => {
  it('agrupa por partido en el orden recibido y no mezcla equipos', () => {
    const historial = historialDeAlineaciones([20, 10], [
      { partidoId: 10, jugadorId: 1, equipoId: 3 },
      { partidoId: 10, jugadorId: 2, equipoId: 3 },
      { partidoId: 10, jugadorId: 3, equipoId: 4 },
      { partidoId: 20, jugadorId: 1, equipoId: 4 },
      { partidoId: 20, jugadorId: 3, equipoId: 4 },
    ]);
    assert.deepEqual(historial, [
      { equipos: [[1, 3]] },
      { equipos: [[1, 2], [3]] },
    ]);
  });

  it('la racha se corta cuando se enfrentan y no cuando falta uno', () => {
    const resumen = resumirCompaneros([
      { equipos: [[1], [2]] },
      { equipos: [[1, 2]] },
      { equipos: [[1, 2]] },
      { equipos: [[1, 2]] },
    ], [1, 2]);
    assert.deepEqual(resumen, [{ a: 1, b: 2, juntos: 3, racha: 0 }]);

    const seguida = resumirCompaneros([
      { equipos: [[1, 2]] },
      { equipos: [[1]] },
      { equipos: [[2, 1]] },
    ], [1, 2]);
    assert.equal(seguida[0]?.racha, 2);
    assert.equal(seguida[0]?.juntos, 2);
  });
});
